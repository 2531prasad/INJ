/* Run with node tests/hosting.cjs. Exercise the exact redirect script at both origins. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const script = new vm.Script(fs.readFileSync(path.join(__dirname, '../js/hosting.js'), 'utf8'));
const github = 'https://2531prasad.github.io/INJ';
const worker = 'https://inj.lightspeed300m.workers.dev';
const save = {
  version: 2, checkpointLevel: 6, highestLevel: 6, wins: 5, losses: 2, bestCombo: 8,
  clearedLevels: [1, 2, 3, 4, 5], unlocks: { colossusBurst: true }
};
const records = {
  'inj-progress': JSON.stringify(save),
  'inj-controls': '{"version":1,"scale":115}',
  'inj-audio': '{"muted":true,"music":false}'
};

function run(href, values = {}, storageAvailable = true) {
  const local = new Map(Object.entries(values));
  const location = new URL(href);
  let navigated = href;
  location.replace = (url) => { navigated = url; };
  const getItem = (key) => {
    if (!storageAvailable) throw Error('Storage is blocked');
    return local.get(key) ?? null;
  };
  script.runInNewContext({
    URL, location,
    history: { replaceState: (_state, _title, url) => { navigated = url; } },
    localStorage: { getItem, setItem: (key, value) => local.set(key, value) }
  });
  return { navigated, local };
}

for (const oldPath of ['/', '/index.html', '/old/play.html']) {
  const from = `${github}${oldPath}?from=old#profile`;
  const source = run(from, { ...records, unrelated: 'ignore' });
  assert.match(source.navigated, /^https:\/\/inj\.lightspeed300m\.workers\.dev\/\?from=old#inj-legacy=/);
  const restored = run(source.navigated);
  assert.equal(restored.navigated, `${worker}/?from=old#profile`);
  assert.deepEqual(Object.fromEntries(restored.local), records);
  const active = { ...save, checkpointLevel: 2, wins: 9 };
  const played = run(source.navigated, { 'inj-progress': JSON.stringify(active), 'inj-audio': '{"muted":false}' });
  assert.deepEqual(JSON.parse(played.local.get('inj-progress')), active);
  assert.equal(played.local.get('inj-audio'), '{"muted":false}');
  const fresh = { version: 2, checkpointLevel: 1, highestLevel: 1, wins: 0, losses: 0,
    bestCombo: 0, clearedLevels: [], unlocks: { colossusBurst: false } };
  assert.equal(run(source.navigated, { 'inj-progress': JSON.stringify(fresh) }).local.get('inj-progress'), records['inj-progress']);
  assert.equal(run(source.navigated, {}, false).navigated, `${worker}/?from=old#profile`);
  assert.equal(run(from, {}, false).navigated, `${worker}/?from=old#profile`);
}
assert.equal(run('file:///tmp/INJ/index.html').navigated, 'file:///tmp/INJ/index.html');
assert.equal(run('https://2531prasad.github.io/other/').navigated, 'https://2531prasad.github.io/other/');
assert.equal(run(`${worker}/#inj-legacy=malformed`).navigated, `${worker}/`);
const invalid = JSON.stringify({ records: { 'inj-progress': '{"version":99}', unrelated: 'ignore' } });
assert.equal(run(`${worker}/#inj-legacy=${encodeURIComponent(invalid)}`).local.size, 0);
console.log('PASS Pages redirects, three-record handoff, existing saves, blocked storage and local play');
