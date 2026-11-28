/* Versioned local progression. Runtime dependencies: state.js, rounds.js, encounters.js.
 * Initialized by menus.js after registration; no actor snapshots or per-frame writes. */
(function (App) {
  'use strict';
  const SAVE_KEY = 'inj-progress';
  let loaded = false;
  let writable = true;
  const level = (value, max = App.MAX_LEVEL) =>
    Number.isInteger(value) ? App.clamp(value, 1, max) : 1;
  const count = (value) => Number.isSafeInteger(value) && value >= 0 ? Math.min(value, 1e9) : 0;
  function loadProgress() {
    if (loaded) return;
    loaded = true;
    try {
      const record = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      const currentVersion = App.progress.version;
      if (record && record.version > currentVersion) writable = false;
      else if (record && (record.version === 1 || record.version === currentVersion)) {
        const previous = record.version === 1;
        const maxLevel = previous ? App.COLOSSUS_LEVEL : App.MAX_LEVEL;
        const cleared = Array.isArray(record.clearedLevels)
          ? [...new Set(record.clearedLevels.filter(n => Number.isInteger(n) && n >= 1 && n <= maxLevel))].sort()
          : [];
        const clearedColossus = cleared.includes(App.COLOSSUS_LEVEL);
        let checkpoint = level(record.checkpointLevel, maxLevel);
        // Version 1 capped even a completed Colossus checkpoint at level five.
        if (previous && checkpoint === App.COLOSSUS_LEVEL && clearedColossus)
          checkpoint = App.COLOSSUS_LEVEL + 1;
        Object.assign(App.progress, {
          checkpointLevel: checkpoint,
          highestLevel: Math.max(checkpoint, level(record.highestLevel, maxLevel), ...cleared),
          clearedLevels: cleared,
          wins: count(record.wins),
          losses: count(record.losses),
          bestCombo: count(record.bestCombo),
          unlocks: { colossusBurst: record.unlocks?.colossusBurst === true || clearedColossus }
        });
      }
    } catch (_) {
      // Corrupt data or blocked browser storage must never prevent play.
    }
    App.game.round = App.progress.checkpointLevel - 1;
    App.resetRound();
    syncProgressUI();
  }
  function saveProgress() {
    if (!loaded || !writable) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(App.progress)); } catch (_) {}
  }
  function checkpointProgress() {
    if (!loaded) return;
    App.progress.checkpointLevel = level(App.game.round);
    App.progress.highestLevel = Math.max(App.progress.highestLevel, App.progress.checkpointLevel);
    saveProgress();
    syncProgressUI();
  }
  function recordRoundResult(won) {
    const p = App.progress;
    const completed = level(App.game.round);
    let newUnlock = false;
    if (won) {
      p.wins = count(p.wins + 1);
      if ((!App.isGiant(App.dummy) || App.dummy.hp <= 0) && !p.clearedLevels.includes(completed))
        p.clearedLevels.push(completed);
      p.clearedLevels.sort();
      // Entering a cheat stage or killing an echo cannot earn this reward.
      if (App.isGiant(App.dummy) && App.dummy.hp <= 0 && !p.unlocks.colossusBurst) {
        p.unlocks.colossusBurst = true;
        newUnlock = true;
      }
      p.checkpointLevel = Math.min(completed + 1, App.MAX_LEVEL);
    } else {
      p.losses = count(p.losses + 1);
      p.checkpointLevel = completed;
    }
    p.highestLevel = Math.max(p.highestLevel, p.checkpointLevel);
    p.bestCombo = Math.max(p.bestCombo, count(App.game.bestCombo));
    saveProgress();
    syncProgressUI();
    return newUnlock;
  }
  function syncProgressUI() {
    const node = document.getElementById('passiveStatus');
    if (node) {
      node.hidden = !App.progress.unlocks.colossusBurst;
      node.textContent = 'COLOSSUS SHIELD · 25% HP · PERMANENT';
    }
    App.updatePassiveUI();
  }
  Object.assign(App, { SAVE_KEY, loadProgress, saveProgress, checkpointProgress, recordRoundResult, syncProgressUI });
})(window.INJ);
