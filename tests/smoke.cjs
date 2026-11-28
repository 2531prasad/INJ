/* Untouched HTTP and direct-file startup, local art and all six level resets. */
module.exports = async function verifySmoke(page, check, root, { harness }) {
  for (const [mode, url] of [['HTTP', harness.url], ['file', harness.fileUrl]]) {
    const session = await harness.page({ url });
    try {
      const p = session.page;
      check(await p.evaluate(() => !window.__test && INJ.game.paused && InjAudio.ctx === null), mode + ': production startup without hooks/autoplay');
      await p.locator('#btnStartFight').tap();
      await p.locator('#btnArenaMenu').tap();
      check(await p.locator('#cheatCode').isVisible(), mode + ': production menu exposes cheat input');
      await p.locator('#cheatCode').fill('INJ0');
      check(await p.locator('#cheatLevel').isVisible(), mode + ': production cheat unlock');
      const stages = ['training', 'awakened', 'goldline', 'velvet', 'giants', 'dispatch'];
      for (const [index, stage] of stages.entries()) {
        const level = index + 1;
        await p.locator('#cheatLevel').selectOption(String(level));
        await p.locator('#btnCheatLevel').tap();
        check(await p.evaluate(({level, stage}) => INJ.game.round === level && INJ.player.hp === INJ.player.maxHp &&
          INJ.dummy.hp === INJ.dummy.maxHp && !INJ.game.paused &&
          INJ.arenaStage().id === stage, {level, stage}),
          mode + ': starts level ' + level + ' with fresh health and correct stage');
        await p.locator('#btnArenaMenu').tap();
      }
      check(session.errors.length === 0, mode + ': no production runtime/asset errors: ' + session.errors.join('; '));
    } finally { await session.close(); }
  }
};
