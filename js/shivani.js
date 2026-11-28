/* Round-six sparring AI. Runtime dependencies: combat.js, core.js, movement.js. */
(function (App) {
  'use strict';
  const SHIVANI_HP = 180;
  const pressure = ['straight', 'roundhouse', 'sweep', 'straight', 'roundhouse'];
  const attacks = {
    straight: { name: 'PALM STRIKE', startup: 0.16, recovery: 0.26, dmg: 11, range: 73 },
    roundhouse: { name: 'SIDE KICK', startup: 0.27, recovery: 0.38, dmg: 16, range: 94, box: [18, -53, 47, 18] },
    sweep: { name: 'LOW SWEEP', startup: 0.22, recovery: 0.36, dmg: 12, range: 79 },
    uppercut: { name: 'RISING FOREARM', startup: 0.15, recovery: 0.36, dmg: 15, range: 68 }
  };

  function chooseAction(f, op, dt) {
    const distance = Math.abs(op.x - f.x);
    f.facing = Math.sign(op.x - f.x) || f.facing;
    f.state = 'idle';
    f.crouching = false;
    const threat = op.atk;
    if (
      distance <= 88 && f.rushStep % 2 === 1 && threat && threat !== f.lastThreat &&
      !threat.def.projectile && threat.t < threat.def.startup
    ) {
      f.lastThreat = threat;
      f.blockT = 0.21;
      f.crouching = threat.def.type === 'low';
      f.state = 'block';
      return;
    }

    const airborne = f.y - op.y > 22 && f.y - op.y < 96;
    const key = airborne ? 'uppercut' : pressure[f.rushStep % pressure.length];
    const { range, ...timing } = attacks[key];
    if (distance > range) {
      App.moveWalking(f, f.facing * Math.min(132 * dt, distance - range + 3));
      return;
    }
    App.startAttack(f, key);
    f.atk.def = { ...f.atk.def, ...timing };
    f.rushStep++;
  }

  function controlShivani(f, op, dt) {
    if (App.game.state === 'fight' && f.state !== 'ko') {
      if (f.state === 'knockdown') {
        f.knockT += dt;
        if (f.grounded && f.knockT >= 0.58) {
          f.state = 'idle';
          f.invuln = 0.18;
          f.restT = 0.24;
        }
      } else if (f.hitstun > 0) {
        f.hitstun = Math.max(0, f.hitstun - dt);
        f.state = 'hurt';
      } else if (f.atk) {
        App.stepAttack(f, dt, op);
        if (!f.atk) f.restT = 0.5 + App.rnd() * 0.25;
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

  Object.assign(App, { SHIVANI_HP, controlShivani });
})(window.INJ);
