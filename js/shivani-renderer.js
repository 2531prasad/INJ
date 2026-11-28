/* Paired pose composition, lightweight night sky and round-six cue display. */
(function (App) {
  'use strict';
  const atlas = window.InjSpriteFrames.shivaniHold;
  const shivaniGrappleSheet = new Image();
  shivaniGrappleSheet.src = 'assets/shivani-grapples-v1.png';
  const shivaniSky = new Image();
  shivaniSky.src = 'assets/stage-dispatch-sky-v1.webp';

  function drawGrapplePose(index, x, y, facing, zoom) {
    const ctx = App.ctx, frame = atlas.frames[index];
    const scale = zoom * App.FIGHTER_HEIGHT / atlas.neutralHeight;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing, 1);
    ctx.drawImage(
      shivaniGrappleSheet, frame.x, frame.y, frame.w, frame.h,
      -frame.anchorX * scale, -frame.anchorY * scale, frame.w * scale, frame.h * scale
    );
    ctx.restore();
  }

  function drawShivaniHold() {
    const { ctx, game, player, dummy } = App;
    const hold = game.shivaniHold, { def, t } = hold;
    const motion = App.shivaniAirMotion(hold);
    const skyMix = App.smooth((motion.inj - 15) / 153);
    const worldCenter = (player.x + dummy.x) / 2;
    const margin = 65 + 44 * skyMix;
    const center = App.clamp(worldCenter, margin, App.world.width - margin);
    const altitude = Math.min(17, motion.inj * 0.06);
    const launch = t < def.summit ? Math.sin(Math.PI * App.clamp(motion.inj / 180, 0, 1)) * 11 : 0;
    const hover = App.reducedMotion ? 0 : Math.sin(t * 3.1) * 1.6 * skyMix;
    const y = App.GROUND - altitude - launch + hover;
    const zoom = 1 - skyMix * 0.16;
    if (skyMix > 0) {
      if (shivaniSky.naturalWidth) {
        const drift = App.reducedMotion ? 0 : 9 * (1 - motion.lift + motion.fall);
        ctx.drawImage(shivaniSky, 0, -drift, App.world.width, App.H + 18);
      } else {
        ctx.fillStyle = '#112239';
        ctx.fillRect(0, 0, App.world.width, App.H);
      }
    }
    if (skyMix < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - skyMix;
      const stageDrop = App.reducedMotion ? 0 : Math.min(72, Math.max(0, motion.inj - 15) * 0.46);
      ctx.drawImage(App.bg, 0, stageDrop, App.world.width, App.H);
      ctx.restore();
    }
    if (!shivaniGrappleSheet.naturalWidth) {
      App.drawFighter({ ...dummy, y, reflection: true });
      App.drawFighter({ ...player, y, reflection: true });
    } else if (def.shivaniGrab === 'pin') {
      drawGrapplePose(t < 0.28 ? 0 : 1, center, y, dummy.facing, zoom);
    } else if (t < def.release) {
      const pose = t < def.lift ? 0 : t < def.summit ? 2 : 3;
      drawGrapplePose(pose, center, y, dummy.facing, zoom);
    } else {
      const bossY = y + (motion.inj - motion.boss) * 0.32;
      const shift = center - worldCenter;
      drawGrapplePose(4, dummy.x + shift, bossY, dummy.facing, zoom);
      drawGrapplePose(5, player.x + shift, y, dummy.facing, zoom);
    }
  }

  function drawShivaniCues() {
    const { ctx, game, dummy, world } = App;
    if (game.state !== 'fight') return;
    const hold = game.shivaniHold;
    const windup = dummy.atk?.def.shivaniGrab && dummy.atk.def;
    const move = hold?.def || windup;
    if (move) {
      const x = world.width / 2;
      const { t } = hold || dummy.atk;
      const air = move.shivaniGrab === 'air';
      const phase = hold
        ? (!air || t < move.lift ? 'HELD' : t < move.summit ? 'ASCENDING'
          : t < move.release ? 'ON HOLD' : 'FALLING')
        : move.tell;
      App.text(move.name, x, 43, 7, '#f5d29c', 'center');
      App.text(phase, x, 54, 5, '#a9dbd8', 'center');
      ctx.fillStyle = '#0c1729db';
      ctx.fillRect(x - 43, 59, 86, 3);
      ctx.fillStyle = hold ? '#85c9c5' : '#f4bb75';
      ctx.fillRect(x - 43, 59, 86 * (t / (hold ? move.duration : move.startup)), 3);
    }
    const locked = App.shivaniLocked(dummy) && dummy.hp <= 1;
    const guarded = dummy.aiT > 0 && !dummy.atk && dummy.grounded &&
      dummy.hitstun <= 0 && dummy.burstStun <= 0 && dummy.state !== 'knockdown';
    if (!move && (locked || dummy.restT > 0 || dummy.state === 'block' || guarded)) {
      const status = locked ? 'PROTECTED' : dummy.restT > 0 ? 'OPEN'
        : dummy.state === 'block' ? 'BLOCKED' : 'GUARDED';
      App.text(status, world.width - 32, 43, 5, locked ? '#f5d29c' : '#a9dbd8', 'right');
    }
  }

  Object.assign(App, { shivaniGrappleSheet, shivaniSky, drawShivaniHold, drawShivaniCues });
})(window.INJ);
