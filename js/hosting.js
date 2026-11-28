/* Move the public Pages URL and carry browser-local game records across origins. */
(function () {
  'use strict';
  const legacy = 'https://2531prasad.github.io';
  const canonical = 'https://inj.lightspeed300m.workers.dev';
  const prefix = '#inj-legacy=';
  const keys = ['inj-progress', 'inj-controls', 'inj-audio'];

  function readRecord(key, value) {
    if (typeof value !== 'string' || value.length > 1024) return null;
    try {
      const record = JSON.parse(value);
      if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
      if (key === 'inj-progress' && ![1, 2].includes(record.version)) return null;
      if (key === 'inj-controls' && (record.version !== 1 || !Number.isFinite(record.scale))) return null;
      if (key === 'inj-audio' && typeof record.muted !== 'boolean' && typeof record.music !== 'boolean')
        return null;
      return record;
    } catch (_) {
      return null;
    }
  }

  function redirect() {
    const target = new URL(canonical);
    target.search = location.search;
    target.hash = location.hash;
    const records = {};
    try {
      for (const key of keys) {
        const value = localStorage.getItem(key);
        if (readRecord(key, value)) records[key] = value;
      }
    } catch (_) {
      // An unavailable store must never prevent navigation.
    }
    if (Object.keys(records).length) {
      target.hash = prefix + encodeURIComponent(JSON.stringify({ records, hash: location.hash }));
    }
    location.replace(target.href);
  }

  function hasFreshProgress(value) {
    const progress = readRecord('inj-progress', value);
    return progress?.checkpointLevel === 1 && progress.highestLevel === 1 &&
      progress.wins === 0 && progress.losses === 0 && progress.bestCombo === 0 &&
      Array.isArray(progress.clearedLevels) && progress.clearedLevels.length === 0 &&
      progress.unlocks?.colossusBurst === false;
  }

  function restore() {
    const clean = new URL(location.href);
    clean.hash = '';
    try {
      if (location.hash.length > 24000) return;
      const payload = JSON.parse(decodeURIComponent(location.hash.slice(prefix.length)));
      if (typeof payload.hash === 'string' && payload.hash.startsWith('#')) clean.hash = payload.hash;
      for (const key of keys) {
        const value = payload.records?.[key];
        if (!readRecord(key, value)) continue;
        const current = localStorage.getItem(key);
        if (current === null || (key === 'inj-progress' && hasFreshProgress(current))) {
          localStorage.setItem(key, value);
        }
      }
    } catch (_) {
      // Invalid handoffs and unavailable storage fall back to normal startup.
    } finally {
      history.replaceState(history.state, '', clean.href);
    }
  }

  if (location.origin === legacy && /^\/INJ(?:\/|$)/i.test(location.pathname)) redirect();
  else if (location.origin === canonical && location.hash.startsWith(prefix)) restore();
})();
