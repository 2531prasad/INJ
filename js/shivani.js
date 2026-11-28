/* Midnight Dispatch AI and grapple timeline. Uses shared combat, actors, input and round flow. */
(function (App) {
  'use strict';
  const SHIVANI_HP = 180;
  const SHIVANI_RULES = { time: 180, canLose: false, guardCycle: 10 };
  const SHIVANI_GRABS = {
    pin: {
      name: 'MANDATORY MEETING', tell: 'YOU’RE ON HOLD', shivaniGrab: 'pin',
      startup: 0.62, range: 54, duration: 2.35, dmg: 8, kb: 52, recovery: 2.8
    },
    air: {
      name: 'ESCALATION', tell: 'LET’S TAKE THIS UPSTAIRS', shivaniGrab: 'air',
      startup: 0.74, range: 53, duration: 4.7, dmg: 18, kb: 56, recovery: 3.1,
      lift: 0.57, summit: 2.07, release: 3.48, height: 365,
      heavy: true, knockdown: true
    }
  };
  const moves = {
    straight: { name: 'PALM STRIKE', startup: 0.22, recovery: 0.29, dmg: 7, range: 80 },
    sweep: { name: 'LOW SWEEP', startup: 0.26, recovery: 0.39, dmg: 8, range: 82 },
    uppercut: { name: 'RISING FOREARM', startup: 0.2, recovery: 0.36, dmg: 10, range: 69 }
  };
  const pressure = ['pin', 'straight', 'air', 'sweep'];
  const screen = document.getElementById('screen');
  const shivaniLocked = (f) => App.isShivani(f) && !SHIVANI_RULES.canLose;

  function shivaniGuard(f, attacker, move) {
    if (
      !f.grounded || f.restT > 0 || f.hitstun > 0 || f.burstStun > 0 || f.atk ||
      (attacker.x - f.x) * f.facing < 0
    ) return false;
    f.guardCount = (f.guardCount + 1) % SHIVANI_RULES.guardCycle;
    if (f.guardCount === 0) return false;
    f.state = 'block';
    f.blockT = 0.23;
    f.crouching = move.type === 'low';
    return true;
  }

  function chooseAction(f, op, dt) {
    const distance = Math.abs(op.x - f.x);
    f.facing = Math.sign(op.x - f.x) || f.facing;
    f.state = 'idle';
    f.crouching = false;
    if (op.burst || op.invuln > 0 || op.state === 'knockdown') return;

    const airborne = f.y - op.y > 22 && f.y - op.y < 96;
    const key = airborne ? 'uppercut' : pressure[f.rushStep % pressure.length];
    const grab = SHIVANI_GRABS[key];
    const range = (grab || moves[key]).range;
    if (distance > range - 5) {
      App.moveWalking(f, f.facing * Math.min(112 * dt, distance - range + 9));
      return;
    }
    if (f.aiT > 0) {
      f.aiT = Math.max(0, f.aiT - dt);
      return;
    }
    if (!airborne) f.rushStep++;
    f.aiT = grab ? 3.2 : 2.6;
    if (grab) {
      f.atk = { key, def: grab, t: 0, hasHit: false };
      f.state = 'attack';
      App.Sfx.play('ui');
      return;
    }
    App.startAttack(f, key);
    f.atk.def = { ...f.atk.def, ...moves[key] };
  }

  function controlShivani(f, op, dt) {
    if (App.game.state === 'fight' && f.state !== 'ko') {
      if (f.state === 'knockdown') {
        f.knockT += dt;
        if (f.grounded && f.knockT >= 0.58) {
          f.state = 'idle';
          f.invuln = 0.18;
          f.restT = Math.max(f.restT, 0.42);
        }
      } else if (f.hitstun > 0) {
        f.hitstun = Math.max(0, f.hitstun - dt);
        f.state = 'hurt';
      } else if (f.atk) {
        const grab = f.atk.def.shivaniGrab;
        App.stepAttack(f, dt, op);
        if (!f.atk && !grab) f.restT = 1.5 + App.rnd() * 0.35;
      } else if (!f.grounded) {
        f.state = 'jump';
      } else if (f.restT > 0) {
        f.restT = Math.max(0, f.restT - dt);
        f.state = 'idle';
        f.crouching = false;
      } else if (f.blockT > 0) {
        f.blockT = Math.max(0, f.blockT - dt);
        f.state = 'block';
      } else {
        chooseAction(f, op, dt);
      }
    }
    App.physics(f, dt);
  }

  function stepShivaniGrab(f, dt, p) {
    const a = f.atk, def = a.def;
    a.t += dt;
    if (a.t + 1e-9 < def.startup) return;
    f.atk = null;
    const front = (p.x - f.x) * f.facing;
    if (
      !p.grounded || p.teleport || p.burst || p.invuln > 0 ||
      p.state === 'knockdown' || p.state === 'ko' || front < 0 || front > def.range
    ) {
      f.state = 'idle';
      f.restT = 2.1;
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
    Object.assign(f, { y: App.GROUND, state: 'idle', grounded: true, restT: def.recovery });
    App.applyHit(p, f, def, p.x, App.GROUND - 4);
    if (def.knockdown) {
      if (p.state === 'knockdown' || p.state === 'ko') p.vy = Math.max(p.vy, -72);
      App.dust(p.x, App.GROUND);
    }
  }

  Object.assign(App, {
    SHIVANI_HP, SHIVANI_RULES, shivaniLocked, shivaniGuard, controlShivani,
    stepShivaniGrab, shivaniAirMotion, clearShivaniHold, stepShivaniHold
  });
})(window.INJ);
