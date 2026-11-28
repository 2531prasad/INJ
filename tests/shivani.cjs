/* Round-six denial, paired poses, hold timing, impact, pause and retry. */
const path = require('node:path');
module.exports = async function verifyShivani(page, check, root, { artifacts = false } = {}) {
  await page.waitForFunction(() => INJ.shivaniGrappleSheet.naturalWidth && INJ.shivaniSky.naturalWidth);
  const results = await page.evaluate(() => {
    const a = INJ, out = {}, p = a.player, boss = a.dummy;
    const screen = document.getElementById('screen');
    const hit = (move = a.MOVES.jab) => a.applyHit(boss, p, move, boss.x, 150);
    function setup() {
      a.game.round = 5;
      a.resetRound();
      a.game.state = 'fight';
      a.game.paused = false;
      a.game.msg = null;
      p.x = a.world.width / 2 - 21;
      boss.x = a.world.width / 2 + 21;
      boss.restT = 0;
      boss.aiT = 0;
      a.progress.unlocks.colossusBurst = false;
    }
    function windup(which) {
      boss.rushStep = which === 'air' ? 2 : 0;
      a.controlDummy(boss, p, 0.01);
      return boss.atk.def;
    }
    function advanceGrab(def) { a.controlDummy(boss, p, def.startup); }
    function capture(which) {
      const def = windup(which);
      advanceGrab(def);
      return def;
    }

    setup();
    out.corporateArenaAndClock = a.isShivani(boss) && a.game.roundTime === 180 &&
      boss.hp === a.SHIVANI_HP && a.arenaStage().id === 'dispatch';
    boss.aiT = 2.5;
    a.controlDummy(boss, p, 2);
    out.defensiveDwellDelaysHerNextMove = boss.aiT === 0.5 && !boss.atk;
    const damage = [];
    for (let i = 0; i < 10; i++) {
      const hp = boss.hp;
      hit();
      damage.push(hp - boss.hp);
    }
    out.blocksNineOfTenEligibleHits = damage.join(',') === '1,1,1,1,1,1,1,1,1,5';
    setup();
    boss.restT = 1.8;
    out.watchPoseSignalsOpening = a.sampleFighterAnimation(boss).frame === 11;
    hit();
    out.cleanHitsLandInOpenings = boss.hp === boss.maxHp - 5 && boss.hitstun > 0;
    setup();
    p.x = boss.x + 33;
    hit();
    out.rearAttacksBypassGuard = boss.hp === boss.maxHp - 5;
    setup();
    boss.hp = 1;
    const winsBefore = a.progress.wins;
    hit();
    boss.restT = 1;
    hit({ ...a.MOVES.jab, dmg: 500 });
    a.endRound(p);
    out.protectedFloorSurvivesChipDirectDamageAndVictory = boss.hp === 1 &&
      a.game.state === 'fight' && a.progress.wins === winsBefore && !a.game.victory;
    a.game.roundTime = 0.01;
    a.updateFlow(0.02);
    out.expiredClockIsLossEvenAtOneBossHP = a.game.state === 'ko' && a.game.lost &&
      a.progress.wins === winsBefore && a.progress.checkpointLevel === 6;
    a.updateFlow(3.1);
    a.advanceRoast();
    out.lossUsesCorporateDialogue = document.querySelector('#roastConversation').textContent.includes('I hate fighting Shivani');
    a.finishRoast();
    out.lossRetriesRoundSix = a.game.round === 6 && a.game.state === 'intro' &&
      a.game.roundTime === 180 && boss.hp === a.SHIVANI_HP && boss.guardCount === 0;

    setup();
    const tell = windup('air');
    a.controlDummy(boss, p, tell.startup / 2);
    out.visibleWindupBeforeCapture = a.sampleFighterAnimation(boss).frame === 8 && !a.game.shivaniHold;
    p.grounded = false;
    p.y -= 24;
    advanceGrab(tell);
    out.jumpEscapesAndOpensBoss = !a.game.shivaniHold && p.hp === p.maxHp && boss.restT >= 2;
    setup();
    const blinkTell = windup('air');
    out.blinkAvailableDuringTell = a.startTeleport(p);
    advanceGrab(blinkTell);
    out.blinkEscapesTheGrab = !a.game.shivaniHold && p.hp === p.maxHp && boss.restT >= 2;
    setup();
    windup('pin');
    hit();
    out.cleanHitInterruptsReach = !boss.atk && !a.game.shivaniHold && boss.hitstun > 0;

    setup();
    p.state = 'block';
    p.meter = 100;
    const pin = capture('pin');
    a.queueAction('nitro');
    a.stepShivaniHold(2.2);
    out.pinDisablesEvenGuardAndBufferedActions = p.state === 'held' && p.hp === p.maxHp &&
      p.meter === 100 && !p.atk && !a.pressBuf.nitro && screen.classList.contains('is-shivani-held');
    a.stepShivaniHold(pin.duration - 2.2);
    out.pinAppliesDamageOnReleaseAndOpensBoss = p.hp === p.maxHp - 8 && !a.game.shivaniHold &&
      boss.restT === pin.recovery && !screen.classList.contains('is-shivani-held');

    setup();
    const air = capture('air'), clock = a.game.roundTime;
    const hold = a.game.shivaniHold;
    const animationFrame = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
    try {
      a.frame(a.clock.last + 100);
      out.slowFramesPreserveTheHoldClock = Math.abs(hold.t - 0.1) < 1e-8;
    } finally {
      window.requestAnimationFrame = animationFrame;
      a.clock.last = performance.now();
    }
    a.update(1.3);
    out.bothRiseWithoutDamageOrClockLoss = Math.abs(hold.t - 1.4) < 1e-8 && p.y < a.GROUND - 100 &&
      p.y === boss.y && p.hp === p.maxHp && a.game.roundTime === clock;
    a.pauseGame();
    a.update(1);
    out.pauseFreezesTheAerialHold = Math.abs(hold.t - 1.4) < 1e-8 && p.state === 'held' &&
      !document.getElementById('pauseOverlay').hidden;
    a.resumeGame();
    a.update(2.25);
    out.releaseFollowsSummitWithDamageStillDeferred = hold.t > air.release && p.y < a.GROUND &&
      p.hp === p.maxHp && p.y > boss.y && a.shivaniAirMotion(hold).fall > 0;
    a.update(air.duration - hold.t - 0.01);
    out.noDamageBeforeFloorContact = p.y < a.GROUND && p.hp === p.maxHp;
    a.update(0.01);
    out.impactAtFourPointSevenSeconds = Math.abs(hold.t - 4.7) < 1e-8 && !a.game.shivaniHold &&
      p.y === a.GROUND && p.hp === p.maxHp - 18 && p.state === 'knockdown' && boss.restT === air.recovery;
    a.update(0.01);
    out.impactIsAppliedOnce = p.hp === p.maxHp - 18;

    setup();
    a.progress.unlocks.colossusBurst = true;
    p.burstDamage = 12;
    capture('air');
    a.stepShivaniHold(air.duration);
    out.impactCanChargeEarnedShield = p.hp === p.maxHp - 18 && !!p.burst;
    a.stepPassive(0.1);
    out.shieldOpensShivaniAfterImpact = boss.burstStun === 1;
    setup();
    p.hp = 17;
    capture('air');
    a.stepShivaniHold(air.duration);
    out.lethalLandingUsesNormalLoss = p.hp === 0 && a.game.state === 'ko' && a.game.lost && !a.game.shivaniHold;
    setup();
    capture('pin');
    a.restartGame();
    out.restartClearsTheHold = a.game.round === 1 && !a.game.shivaniHold &&
      !screen.classList.contains('is-shivani-held') && p.grounded;
    setup();
    capture('air');
    a.stepShivaniHold(2.5);
    a.game.paused = true;
    return out;
  });
  for (const [name, passed] of Object.entries(results)) check(passed, 'Shivani: ' + name);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  check(await page.evaluate(() => INJ.game.shivaniHold?.t === 2.5 &&
    getComputedStyle(document.getElementById('pad')).display === 'none' &&
    document.getElementById('btnArenaMenu').getBoundingClientRect().width > 0),
  'Shivani: the hold and accessible pause survive resize to a 320px phone');
  await page.reload();
  check(await page.evaluate(() => INJ.game.round === 6 && INJ.game.state === 'intro' &&
    !INJ.game.shivaniHold && INJ.player.hp === INJ.player.maxHp &&
    !document.getElementById('screen').classList.contains('is-shivani-held')),
  'Shivani: reload restarts the saved stage with no suspended actions');

  if (!artifacts) return;
  await page.locator('#btnStartFight').tap();
  await page.waitForFunction(() => INJ.shivaniGrappleSheet.naturalWidth && INJ.shivaniSky.naturalWidth);
  for (const [width, height, view] of [[844, 390, 'landscape'], [390, 844, 'portrait']]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    for (const [stage, when] of [['guard', 0], ['pin', 1.2], ['clouds', 2.7], ['fall', 4.07]]) {
      if (view === 'portrait' && stage !== 'clouds') continue;
      await page.evaluate(({ stage, when }) => {
        const a = INJ;
        a.game.round = 5; a.resetRound(); a.game.state = 'fight';
        a.game.paused = true; a.game.msg = null;
        a.player.x = a.world.width / 2 - 23;
        a.dummy.x = a.world.width / 2 + 23;
        a.dummy.restT = 0;
        a.dummy.aiT = 0;
        if (stage === 'guard') {
          a.dummy.state = 'block';
        } else {
          a.dummy.rushStep = stage === 'pin' ? 0 : 2;
          a.controlDummy(a.dummy, a.player, 0.01);
          a.controlDummy(a.dummy, a.player, a.dummy.atk.def.startup);
          a.stepShivaniHold(when);
        }
        a.render(a.game.elapsed * 1000);
      }, { stage, when });
      const name = stage === 'guard' ? `shivani-${view}.png` : `shivani-${stage}-${view}.png`;
      await page.locator('#screen').screenshot({ path: path.join(root, 'artifacts', name) });
    }
  }
  await page.evaluate(() => INJ.resetRound({ advance: false }));
};
