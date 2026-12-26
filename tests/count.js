// Counting starts with one picture to tap, then two, then three.
// Run: node tests/count.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const ids = {};
function el(id) {
  const node = {
    id: id || '',
    textContent: '',
    children: [],
    handlers: [],
    _classes: new Set(),
    attrs: {},
    style: {},
    classList: {
      add(c) { node._classes.add(c); },
      contains(c) { return node._classes.has(c); },
    },
    setAttribute(k, v) { node.attrs[k] = String(v); },
    getAttribute(k) { return k in node.attrs ? node.attrs[k] : null; },
    appendChild(c) { node.children.push(c); return c; },
    set innerHTML(_) { node.children = []; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
  };
  if (id) ids[id] = node;
  return node;
}
['countStage', 'countPrompt', 'countScoreVal', 'countBestVal'].forEach((id) => el(id));

let next = null;
const spoken = [];
const L = {
  games: {},
  say(text) { spoken.push(String(text)); },
  sayPrompt(text) { spoken.push(String(text)); },
  afterSpeech(fn) { next = fn; return () => { if (next === fn) next = null; }; },
  onTap(node, fn) { node.handlers.push(fn); },
  beep() {}, happySound() {}, sparkleAt() {},
  cheer: () => 'Yay!',
  bumpBadge() {},
  getHighScore: () => 0,
  bumpHighScore() {},
  earnSticker() {},
  celebrateNewHigh() {},
  whileHere: (fn) => fn,
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../games/count.js'), 'utf8'), {
  window: { Lawson: L },
  document: { getElementById: (id) => ids[id] || null, createElement: () => el() },
  setTimeout() {}, clearTimeout() {},
  Math,
});

const items = () => ids.countStage.children;
const tapFirst = () => items()[0].handlers.forEach((fn) => fn({ stopPropagation() {} }));
const advance = () => { const fn = next; next = null; fn(); };

L.games.count.start();
assert.equal(items().length, 1, 'the first picture is a single thing');
assert.match(ids.countPrompt.textContent, /^Tap the /, 'one picture says tap, not count');
assert.equal(items()[0].getAttribute('aria-label'), ids.countPrompt.textContent.replace(/^Tap the /, '').replace(/!$/, ''));

tapFirst();
assert.equal(items()[0].getAttribute('aria-label').endsWith(', counted'), true);
advance(); // the total, once the number has been heard
advance(); // the next picture
assert.ok(items().length >= 1 && items().length <= 2, `the next picture is one or two, got ${items().length}`);

const game = fs.readFileSync(path.join(__dirname, '../games/count.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
assert.match(game, /clearTimeout\(activeTimer\)/);
assert.match(css, /#countGame \.count-item:active/);
assert.match(css, /#countGame \.count-stage/);
assert.match(css, /#countGame \.badge/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /#countGame \.count-item \{\n    width: 168px;/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);

console.log('PASS: count — one picture to tap, leftover prompt cancelled, press and iPad mini fit');
