/* Midnight Dispatch AI and grapple timeline. Uses shared combat, actors, input and round flow. */
(function (App) {
  'use strict';
  const SHIVANI_HP = 180;
  const SHIVANI_RULES = { time: 180 };
  const SHIVANI_CLOUD = { duration: 3.3, radius: 68, height: 52, interval: 0.72 };
  const cloudHit = { dmg: 5, kb: 28, type: 'low' };
  const SHIVANI_GRABS = {
    pin: {
      name: 'MANDATORY MEETING', tell: 'STAY WHERE I PUT YOU.', command: 'YOU MOVE WHEN I SAY SO.',
      shivaniGrab: 'pin', startup: 0.41, range: 58, duration: 2.35, dmg: 8, kb: 52, recovery: 1.05
    },
    air: {
      name: 'ESCALATION', tell: 'YOUR TIME BELONGS TO ME.', command: 'I DECIDE WHEN YOU COME DOWN.',
      shivaniGrab: 'air', startup: 0.53, range: 58, duration: 4.7, dmg: 18, kb: 56, recovery: 2.05,
      lift: 0.57, summit: 2.07, release: 3.48, height: 365,
      heavy: true, knockdown: true
    }
  };
  const moves = {
    jab: { name: 'QUICK PALM', startup: 0.065, recovery: 0.17, dmg: 9, range: 74 },
    straight: {
      name: 'WRITTEN WARNING', tell: 'I OWN YOUR TIME.', shivaniStagger: true,
      startup: 0.105, recovery: 0.135, dmg: 13, range: 78, kb: 58,
      box: [15, -49, 34, 26], heavy: true, hitstun: 0.55
    },
    roundhouse: {
      name: 'STEP-IN KICK', startup: 0.16, recovery: 0.3, dmg: 14, range: 105,
      drive: 155, box: [16, -53, 45, 19]
    },
    sweep: { name: 'LOW SWEEP', startup: 0.11, recovery: 0.27, dmg: 10, range: 82 },
    cloud: {
      name: 'AIR QUALITY REVIEW', tell: 'BREATHE WHEN I SAY SO.', shivaniCloud: true,
      startup: 0.2, active: 0.11, recovery: 0.3, dmg: 12, range: 95, kb: 108,
      box: [13, -20, 48, 20], heavy: true, knockdown: true
    },
    uppercut: {
      name: 'RISING FOREARM', startup: 0.085, active: 0.14, recovery: 0.3, dmg: 13,
      range: 86, box: [9, -87, 45, 54], duckStartup: true
    },
    jkick: { name: 'HOP KICK', startup: 0.075, recovery: 0.18, dmg: 10, range: 75, drive: 155 }
  };
  const pressure = ['pin', 'cloud', 'air', 'straight', 'pin', 'sweep', 'air', 'roundhouse', 'straight'];
  const BACKSTEP_TIME = 0.17;
  const screen = document.getElementById('screen');
  const isOvertime = (f) => f.hp / f.maxHp < 0.38;

  function prepareShivaniCounter(f) {
    f.blockT = Math.min(f.blockT, 0.038);
    f.counterMove = 'jab';
  }

  function observeAttack(f, op, dt) {
    const attack = op.atk;
    if (attack && attack !== f.lastThreat) {
      f.lastThreat = attack;
      const family = attack.def.projectile ? 'ranged' : !op.grounded ? 'air'
        : attack.def.type === 'low' ? 'low' : attack.def.heavy ? 'heavy' : 'quick';
      f.repeatCount = family === f.repeatedMove ? Math.min(4, f.repeatCount + 1) : 1;
      f.repeatedMove = family;
      f.reactionT = f.repeatCount >= 2 ? 0.012 : 0.038;
    }
    f.reactionT = Math.max(0, f.reactionT - dt);
  }

  function raiseGuard(f, low, advance = false) {
    f.state = 'block';
    f.crouching = low;
    f.blockT = 0.19;
    f.guardAdvance = advance;
  }

  function backstep(f, direction) {
    const margin = App.fighterMargin(f);
    const back = App.clamp(f.x - direction * 49, margin, App.fightWidth() - margin);
    if (f.dodgeCooldown > 0 || Math.abs(back - f.x) < 24) return false;
    f.facing = direction;
    f.state = 'dodge';
    f.dodgeT = BACKSTEP_TIME;
    f.dodgeFrom = f.x;
    f.dodgeTo = back;
    f.dodgeCooldown = 0.7;
    f.vx = 0;
    return true;
  }

  function defend(f, op, direction) {
    const missile = App.projectiles.find((p) => {
      const gap = f.x - p.x;
      if (p.owner !== op || p === f.lastMissile || gap * p.vx <= 0 || Math.sign(gap) !== f.facing * -1)
        return false;
      const arrival = gap / p.vx;
      const y = p.y + (p.vy || 0) * arrival;
      const body = App.hurtbox(f);
      return arrival < 0.46 && y > body.y && y < body.y + body.h;
    });
    if (missile) {
      const arrival = (f.x - missile.x) / missile.vx;
      if (arrival > 0.35 && f.repeatCount < 2 && !f.dodgeCooldown && Math.abs(missile.vy || 0) < 50) {
        f.lastMissile = missile;
        f.grounded = false;
        f.state = 'jump';
        f.vy = -465;
        f.vx = 0;
        f.dodgeCooldown = 0.82;
        App.Sfx.play('jump');
        return true;
      }
      if (arrival < 0.22) {
        f.lastMissile = missile;
        raiseGuard(f, false, true);
        return true;
      }
    }

    const a = op.atk;
    if (!a || a.def.projectile || a.hasHit || a.t >= a.def.startup + a.def.active)
      return false;
    const box = App.attackBox(op, a.def), body = App.hurtbox(f);
    const advance = Math.min(0.10, a.def.active) * (a.def.drive || 0);
    const padding = 10;
    const left = box.x - padding - (op.facing < 0 ? advance : 0);
    const right = box.x + box.w + padding + (op.facing > 0 ? advance : 0);
    if (left >= body.x + body.w || right <= body.x || box.y >= body.y + body.h || box.y + box.h <= body.y)
      return false;
    if (f.reactionT > 0) return true;

    if (a.def.heavy && f.repeatCount >= 2 && backstep(f, direction)) return true;
    raiseGuard(f, a.def.type === 'low');
    return true;
  }

  function startMove(f, key, counter, { staggerSetup = false, guardBreak = false } = {}) {
    const grab = SHIVANI_GRABS[key];
    f.counterMove = null;
    if (grab) {
      const def = staggerSetup ? { ...grab, startup: 0.27 } : grab;
      f.atk = { key, def, t: 0, hasHit: false, counter };
      f.state = 'attack';
      f.grabSetupT = 0;
      f.grabCooldown = 2.35;
      f.nextGrab = key === 'pin' ? 'air' : 'pin';
      App.Sfx.play('ui');
    } else {
      App.startAttack(f, key === 'cloud' ? 'sweep' : key);
      f.atk.def = { ...f.atk.def, ...moves[key] };
      f.atk.counter = counter;
      if (guardBreak) {
        f.atk.def.guardBreak = true;
        f.atk.def.startup = 0.19;
        f.guardRead = 0;
      }
      if (key === 'cloud') f.cloudCooldown = 4.2;
    }
  }

  function chooseAction(f, op, dt) {
    const distance = Math.abs(op.x - f.x);
    const direction = Math.sign(op.x - f.x) || f.facing;
    f.facing = direction;
    f.state = 'idle';
    f.crouching = false;
    const a = op.atk;
    const whiff = a && a.t >= a.def.startup + a.def.active && !a.hasHit;
    const antiAir = !op.grounded && f.y - op.y > 5 && distance <= moves.uppercut.range - 4;
    const closeGuard = op.grounded && op.state === 'block' && distance < SHIVANI_GRABS[f.nextGrab].range - 4;
    const recovering = a && a.t >= a.def.startup + a.def.active;
    const punish = !!(recovering || f.counterMove);
    if (!antiAir && defend(f, op, direction)) return;

    if (op.burst || op.invuln > 0 || op.state === 'knockdown') {
      App.moveWalking(f, direction * Math.max(0, Math.min(125 * dt, distance - 75)));
      return;
    }
    if (f.aiT > 0) return;
    const scheduled = pressure[f.rushStep % pressure.length];
    const throwOnRecovery = whiff && op.grounded && a.def.recovery >= 0.32 && distance < 52;
    const confirmedGrab = f.grabCooldown <= 0 && f.grabSetupT > 0 && op.grounded && op.hitstun > 0.035;
    const guardBreak = !antiAir && !confirmedGrab && f.grabCooldown <= 0 &&
      closeGuard && f.guardRead >= 0.32;
    const grappling = f.grabCooldown <= 0 && (closeGuard || throwOnRecovery || (!punish && SHIVANI_GRABS[scheduled]));
    const lowTarget = op.grounded && App.hurtbox(op).h <= 42 * App.FIGHTER_SCALE;
    const useCloud = f.cloudCooldown <= 0 && !App.game.shivaniCloud &&
      (scheduled === 'cloud' || (lowTarget && f.repeatedMove === 'low' && f.repeatCount >= 2));
    const key = antiAir ? 'uppercut' : guardBreak ? 'straight' : (confirmedGrab || grappling) ? f.nextGrab
      : useCloud ? 'cloud'
      : lowTarget ? 'sweep'
      : punish ? (distance < moves.jab.range - 3 ? 'jab' : 'roundhouse')
      : (scheduled !== 'cloud' && moves[scheduled] ? scheduled : 'roundhouse');
    const range = (SHIVANI_GRABS[key] || moves[key]).range;
    if (distance > range - 4) {
      const speed = (punish || confirmedGrab ? 190 : 160) + (isOvertime(f) ? 26 : 0);
      App.moveWalking(f, direction * Math.min(speed * dt, distance - range + 8));
      if (distance > range + 16) f.counterMove = null;
      return;
    }
    if (!antiAir && !punish) f.rushStep++;
    startMove(f, key, punish || antiAir || confirmedGrab || guardBreak, { staggerSetup: confirmedGrab, guardBreak });
  }

  function controlShivani(f, op, dt) {
    if (App.game.state === 'fight' && f.state !== 'ko') {
      for (const timer of ['dodgeCooldown', 'grabCooldown', 'grabSetupT', 'cloudCooldown', 'aiT', 'restT'])
        f[timer] = Math.max(0, f[timer] - dt);
      const guarded = op.state === 'block' && Math.abs(op.x - f.x) <= 90;
      f.guardRead = App.clamp(f.guardRead + (guarded ? dt : -dt * 1.6), 0, 0.75);
      observeAttack(f, op, dt);
      if (f.state === 'knockdown') {
        f.knockT += dt;
        if (f.grounded && f.knockT >= 0.58) {
          f.state = 'idle';
          f.invuln = 0.18;
          if (!f.restT) {
            const direction = Math.sign(op.x - f.x) || f.facing;
            const repeatedPressure = op.atk && f.repeatCount >= 2 && Math.abs(op.x - f.x) < 95;
            if (!repeatedPressure || !backstep(f, direction)) chooseAction(f, op, 0);
          }
        }
      } else if (f.hitstun > 0) {
        f.hitstun = Math.max(0, f.hitstun - dt);
        f.counterMove = null;
        f.state = 'hurt';
      } else if (f.atk) {
        const grab = f.atk.def.shivaniGrab;
        App.stepAttack(f, dt, op);
        if (!f.atk && !grab) {
          if (f.grabSetupT > 0 && op.hitstun > 0 && f.grabCooldown <= 0) f.aiT = 0.015;
          else if (f.burstLeft > 0) {
            f.burstLeft--;
            f.aiT = 0.035;
          } else {
            f.burstLeft = isOvertime(f) ? 3 : 2;
            f.restT = (isOvertime(f) ? 0.24 : 0.38) + App.rnd() * 0.22;
          }
        }
      } else if (f.dodgeT > 0) {
        f.dodgeT = Math.max(0, f.dodgeT - dt);
        f.x = App.lerp(f.dodgeFrom, f.dodgeTo, App.smooth(1 - f.dodgeT / BACKSTEP_TIME));
        if (!f.dodgeT) {
          f.state = 'idle';
          f.counterMove = 'jab';
          f.aiT = 0.05;
        }
      } else if (!f.grounded) {
        f.state = 'jump';
        if (f.vy > -120) {
          const gap = (op.x - f.x) * f.facing;
          if (!op.invuln && gap > 18 && gap < moves.jkick.range) startMove(f, 'jkick', true);
          else if (gap >= moves.jkick.range) f.x += f.facing * 138 * dt;
        }
      } else if (f.restT > 0) {
        f.state = 'idle';
        f.crouching = false;
      } else if (f.blockT > 0) {
        if (f.guardAdvance) f.x += f.facing * Math.max(0, Math.min(105 * dt, (op.x - f.x) * f.facing - 52));
        f.blockT = Math.max(0, f.blockT - dt);
        if (!f.blockT) {
          f.state = 'idle';
          f.crouching = false;
        }
      } else {
        chooseAction(f, op, dt);
      }
    }
    App.physics(f, dt);
  }

  function stepShivaniGrab(f, dt, p) {
    const a = f.atk, def = a.def;
    const approach = Math.max(0, Math.min(a.t + dt, 0.24) - Math.max(a.t, 0.075));
    if (approach && !p.teleport) {
      const gap = (p.x - f.x) * f.facing;
      f.x += f.facing * Math.max(0, Math.min(approach * 160, gap - 26));
    }
    a.t += dt;
    const front = (p.x - f.x) * f.facing;
    if (f.grabEscapes > 0 && !p.teleport && !p.burst && !p.invuln && !p.grounded &&
      a.t >= 0.095 && a.t < def.startup * 0.76 && front > 12 && front < moves.uppercut.range + 5 &&
      p.y < f.y - 11 && p.vy < 110) {
      f.atk = null;
      f.grabEscapes--;
      f.grabCooldown = 0.9;
      startMove(f, 'uppercut', true);
      return;
    }
    if (a.t + 1e-9 < def.startup) return;
    f.atk = null;
    if (
      !p.grounded || p.teleport || p.burst || p.invuln > 0 ||
      p.state === 'knockdown' || p.state === 'ko' || front < 0 || front > def.range
    ) {
      f.state = 'idle';
      f.restT = isOvertime(f) ? 0.52 : 0.72;
      f.grabCooldown = Math.max(f.grabCooldown, 2.2);
      if (p.teleport || !p.grounded) f.grabEscapes = Math.min(2, f.grabEscapes + 1);
      return;
    }
    App.game.shivaniHold = { def, t: 0 };
    for (const actor of [f, p]) {
      Object.assign(actor, { atk: null, vx: 0, vy: 0, blockT: 0, hitstun: 0, crouching: false });
    }
    f.state = 'grabbing';
    p.state = 'held';
    App.game.shake = App.game.shakeX = App.game.shakeY = 0;
    App.resetInput();
    App.resetCombo();
    App.projectiles.length = App.afterimages.length = App.particles.length = 0;
    screen.classList.add('is-shivani-held');
    App.Sfx.play('block');
  }

  function shivaniAirMotion(hold) {
    const { def, t } = hold;
    if (def.shivaniGrab !== 'air') return { lift: 0, inj: 0, boss: 0, fall: 0 };
    const lift = App.smooth((t - def.lift) / (def.summit - def.lift));
    const fall = App.clamp((t - def.release) / (def.duration - def.release), 0, 1);
    return {
      lift,
      fall,
      inj: def.height * (lift - fall ** 2.7),
      boss: def.height * (lift - fall ** 4.5)
    };
  }

  function clearShivaniHold() {
    if (!App.game.shivaniHold) return;
    App.game.shivaniHold = null;
    screen.classList.remove('is-shivani-held');
  }

  function stepShivaniHold(dt) {
    const hold = App.game.shivaniHold, { def } = hold;
    const previous = hold.t;
    hold.t = Math.min(def.duration, hold.t + dt);
    const { player: p, dummy: f } = App;
    const center = App.clamp((p.x + f.x) / 2, 72, App.fightWidth() - 72);
    const motion = shivaniAirMotion(hold);
    const separation = 20 + 25 * App.smooth(motion.fall * 2.2);
    f.x = center - f.facing * separation;
    p.x = center + f.facing * separation;
    p.y = App.GROUND - motion.inj;
    f.y = App.GROUND - motion.boss;
    p.grounded = p.y >= App.GROUND;
    f.grounded = f.y >= App.GROUND;
    if (previous <= def.lift && hold.t > def.lift) App.Sfx.play('jump');
    if (previous < def.release && hold.t >= def.release) App.Sfx.play('swing');
    if (hold.t + 1e-9 < def.duration) return;

    clearShivaniHold();
    App.resetInput();
    Object.assign(p, { y: App.GROUND, state: 'idle', grounded: true });
    Object.assign(f, { y: App.GROUND, state: 'idle', grounded: true, restT: def.recovery, burstLeft: 2 });
    App.applyHit(p, f, def, p.x, App.GROUND - 4);
    if (def.knockdown) {
      if (p.state === 'knockdown' || p.state === 'ko') p.vy = Math.max(p.vy, -72);
      App.dust(p.x, App.GROUND);
    }
  }

  function onShivaniHit(f, p, move) {
    if (move.shivaniStagger && p.state === 'hurt') f.grabSetupT = 0.7;
    if (move.shivaniCloud && p.state === 'knockdown') {
      App.game.shivaniCloud = { x: p.x, pending: true, t: 0, nextPulse: 0.55 };
    }
  }

  function stepShivaniCloud(dt) {
    const cloud = App.game.shivaniCloud;
    if (!cloud) return;
    const { player: p, dummy: f } = App;
    if (cloud.pending) {
      if (p.state !== 'knockdown') App.game.shivaniCloud = null;
      else if (p.grounded) {
        cloud.pending = false;
        cloud.x = p.x;
        App.Sfx.play('stink');
      }
      return;
    }
    cloud.t += dt;
    if (cloud.t >= SHIVANI_CLOUD.duration) {
      App.game.shivaniCloud = null;
      return;
    }
    if (cloud.t < cloud.nextPulse) return;
    cloud.nextPulse += SHIVANI_CLOUD.interval;
    if (Math.abs(p.x - cloud.x) > SHIVANI_CLOUD.radius || p.y < App.GROUND - SHIVANI_CLOUD.height)
      return;
    // A ground hazard hits outside the directional guard and credits the actual caster.
    const source = { ...f, x: p.x, facing: Math.sign(p.x - cloud.x) || f.facing, sourceActor: f };
    App.applyHit(p, source, cloudHit, p.x, p.y - 27);
  }

  Object.assign(App, {
    SHIVANI_HP, SHIVANI_RULES, SHIVANI_CLOUD, prepareShivaniCounter, controlShivani,
    stepShivaniGrab, shivaniAirMotion, clearShivaniHold, stepShivaniHold, onShivaniHit,
    stepShivaniCloud
  });
})(window.INJ);
