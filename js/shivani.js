/* Midnight Dispatch AI and grapple timeline. Uses shared combat, actors, input and round flow. */
(function (App) {
  'use strict';
  const SHIVANI_HP = 180;
  const SHIVANI_RULES = { time: 180 };
  const SHIVANI_GRABS = {
    pin: {
      name: 'MANDATORY MEETING', tell: 'YOU’RE ON HOLD', shivaniGrab: 'pin',
      startup: 0.45, range: 56, duration: 2.35, dmg: 8, kb: 52, recovery: 1.7
    },
    air: {
      name: 'ESCALATION', tell: 'LET’S TAKE THIS UPSTAIRS', shivaniGrab: 'air',
      startup: 0.56, range: 55, duration: 4.7, dmg: 18, kb: 56, recovery: 2.35,
      lift: 0.57, summit: 2.07, release: 3.48, height: 365,
      heavy: true, knockdown: true
    }
  };
  const moves = {
    jab: { name: 'QUICK PALM', startup: 0.065, recovery: 0.17, dmg: 9, range: 74 },
    straight: { name: 'PALM STRIKE', startup: 0.095, recovery: 0.18, dmg: 11, range: 82 },
    roundhouse: {
      name: 'STEP-IN KICK', startup: 0.16, recovery: 0.3, dmg: 14, range: 105,
      drive: 155, box: [16, -53, 45, 19]
    },
    sweep: { name: 'LOW SWEEP', startup: 0.11, recovery: 0.27, dmg: 10, range: 82 },
    uppercut: {
      name: 'RISING FOREARM', startup: 0.085, active: 0.14, recovery: 0.3, dmg: 13,
      range: 86, box: [9, -87, 45, 54], duckStartup: true
    },
    jkick: { name: 'HOP KICK', startup: 0.075, recovery: 0.18, dmg: 10, range: 75, drive: 155 }
  };
  const pressure = ['pin', 'straight', 'air', 'sweep', 'roundhouse', 'straight'];
  const BACKSTEP_TIME = 0.17;
  const screen = document.getElementById('screen');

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

  function startMove(f, key, counter) {
    const grab = SHIVANI_GRABS[key];
    f.counterMove = null;
    if (grab) {
      f.atk = { key, def: grab, t: 0, hasHit: false, counter };
      f.state = 'attack';
      f.grabCooldown = 3.4;
      f.nextGrab = key === 'pin' ? 'air' : 'pin';
      App.Sfx.play('ui');
    } else {
      App.startAttack(f, key);
      f.atk.def = { ...f.atk.def, ...moves[key] };
      f.atk.counter = counter;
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
    const grappling = f.grabCooldown <= 0 && (closeGuard || throwOnRecovery || (!punish && SHIVANI_GRABS[scheduled]));
    const lowTarget = op.grounded && App.hurtbox(op).h <= 42 * App.FIGHTER_SCALE;
    const key = antiAir ? 'uppercut' : grappling ? f.nextGrab
      : lowTarget ? 'sweep'
      : punish ? (distance < moves.jab.range - 3 ? 'jab' : 'roundhouse')
      : (moves[scheduled] ? scheduled : 'roundhouse');
    const range = (SHIVANI_GRABS[key] || moves[key]).range;
    if (distance > range - 4) {
      App.moveWalking(f, direction * Math.min((punish ? 184 : 152) * dt, distance - range + 8));
      if (distance > range + 16) f.counterMove = null;
      return;
    }
    if (!antiAir && !punish) f.rushStep++;
    startMove(f, key, punish || antiAir);
  }

  function controlShivani(f, op, dt) {
    if (App.game.state === 'fight' && f.state !== 'ko') {
      for (const timer of ['dodgeCooldown', 'grabCooldown', 'aiT', 'restT'])
        f[timer] = Math.max(0, f[timer] - dt);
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
          if (f.burstLeft > 0) {
            f.burstLeft--;
            f.aiT = 0.05;
          } else {
            f.burstLeft = 1;
            f.restT = 0.46 + App.rnd() * 0.24;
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
    if (approach && p.grounded && !p.teleport) {
      const gap = (p.x - f.x) * f.facing;
      f.x += f.facing * Math.max(0, Math.min(approach * 160, gap - 26));
    }
    a.t += dt;
    if (a.t + 1e-9 < def.startup) return;
    f.atk = null;
    const front = (p.x - f.x) * f.facing;
    if (
      !p.grounded || p.teleport || p.burst || p.invuln > 0 ||
      p.state === 'knockdown' || p.state === 'ko' || front < 0 || front > def.range
    ) {
      f.state = 'idle';
      f.restT = 0.88;
      f.grabCooldown = Math.max(f.grabCooldown, 5.4);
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
    Object.assign(f, { y: App.GROUND, state: 'idle', grounded: true, restT: def.recovery, burstLeft: 1 });
    App.applyHit(p, f, def, p.x, App.GROUND - 4);
    if (def.knockdown) {
      if (p.state === 'knockdown' || p.state === 'ko') p.vy = Math.max(p.vy, -72);
      App.dust(p.x, App.GROUND);
    }
  }

  Object.assign(App, {
    SHIVANI_HP, SHIVANI_RULES, prepareShivaniCounter, controlShivani,
    stepShivaniGrab, shivaniAirMotion, clearShivaniHold, stepShivaniHold
  });
})(window.INJ);
