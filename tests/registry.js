// Every game file is wired the same way: a script tag after app.js, a
// screen section, a service-worker asset, a smoke entry, and a
// registration with start and stop. A new game that misses one of those
// boots in the browser and disappears from the hub, the offline cache,
// or the screenshot run.
//
// Run: node tests/registry.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const smoke = fs.readFileSync(path.join(root, 'tests/smoke.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

const files = fs.readdirSync(path.join(root, 'games')).filter((name) => name.endsWith('.js')).sort();
assert.ok(files.length > 0, 'games/ has game files');

const smokeGames = [...smoke.matchAll(/\{\s*id:\s*"([^"]+)"\s*,\s*screen:\s*"([^"]+)"\s*,\s*expect:\s*"#([^"]+)"\s*\}/g)];
const smokeById = new Map(smokeGames.map((m) => [m[1], { screen: m[2], expect: m[3] }]));
assert.equal(smokeById.size, smokeGames.length, 'smoke lists each game id once');

const assets = new Set([...sw.matchAll(/"(\.\/games\/[^"]+)"/g)].map((m) => m[1]));
const appAt = html.indexOf('<script src="app.js">');
assert.ok(appAt > 0, 'index.html loads app.js');
assert.match(app, /window\.Lawson\s*=\s*\{/);
assert.match(app, /games:\s*\{\}/);

const bootLibs = ['lib/audio.js', 'lib/storage.js', 'lib/achievements.js', 'lib/tutorial.js', 'lib/playlog.js', 'lib/play-sync.js'];
for (const lib of bootLibs) {
  const at = html.indexOf(`<script src="${lib}">`);
  assert.ok(at > 0 && at < appAt, `${lib} loads before app.js`);
}

const seen = new Set();
for (const file of files) {
  const source = fs.readFileSync(path.join(root, 'games', file), 'utf8');
  const registered = source.match(/L\.games\.(\w+)\s*=\s*\{\s*screen:\s*"([^"]+)"/);
  assert.ok(registered, `${file} registers L.games.<id> with a screen`);
  const id = registered[1];
  const screen = registered[2];
  assert.equal(id, file.replace(/\.js$/, ''), `${file} registers as ${id}`);
  assert.ok(!seen.has(id), `${id} is registered by two files`);
  seen.add(id);
  const tail = source.slice(registered.index);
  assert.match(tail, /\bstart\b/, `${id} registration has start`);
  assert.match(tail, /\bstop\b/, `${id} registration has stop`);

  const script = `<script src="games/${file}">`;
  const scriptAt = html.indexOf(script);
  assert.ok(scriptAt > appAt, `index.html loads games/${file} after app.js`);
  assert.match(html, new RegExp(`id="${screen}"`));
  assert.ok(assets.has(`./games/${file}`), `sw.js precaches games/${file}`);

  const row = smokeById.get(id);
  assert.ok(row, `tests/smoke.js lists ${id}`);
  assert.equal(row.screen, screen, `${id} smoke screen matches the game`);
  assert.match(html, new RegExp(`id="${row.expect}"`), `${id} smoke target #${row.expect} is in index.html`);
}

for (const id of smokeById.keys()) {
  assert.ok(seen.has(id), `tests/smoke.js lists ${id} but games/ has no matching file`);
}

console.log(`PASS: registry — ${files.length} games boot from index.html, the cache, and the smoke list`);
