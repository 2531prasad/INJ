/* Stage the Worker runtime and the separate legacy Pages redirect. */
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const worker = path.join(root, '.hosting', 'cloudflare');
const pages = path.join(root, '.hosting', 'github-pages');

function copy(source, directory, target = source) {
  const output = path.join(directory, target);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.copyFileSync(path.join(root, source), output);
}

for (const directory of [worker, pages]) {
  fs.rmSync(directory, { recursive: true, force: true });
  fs.mkdirSync(directory, { recursive: true });
}

for (const file of ['index.html', 'manifest.webmanifest', 'audio.js', 'inj_avatar.png', 'inj_intro.jpg']) {
  copy(file, worker);
}
const runtimeTypes = { assets: /\.(?:js|png|svg|webp)$/, js: /\.js$/, styles: /\.css$/ };
const retiredArt = new Set(['hollow-courtyard.png', 'r8-sprites-v1.png', 'shivani-sprites-v1.png']);
for (const [directory, pattern] of Object.entries(runtimeTypes)) {
  for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
    if (entry.isFile() && pattern.test(entry.name) && !retiredArt.has(entry.name)) {
      copy(path.join(directory, entry.name), worker);
    }
  }
}

copy('deploy/github-pages.html', pages, 'index.html');
copy('deploy/github-pages.html', pages, '404.html');
copy('js/hosting.js', pages, 'hosting.js');
fs.writeFileSync(path.join(pages, '.nojekyll'), '');
console.log('Staged .hosting/cloudflare and .hosting/github-pages.');
