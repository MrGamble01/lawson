// The first pancake points at the batter, cooks faster, then points at
// the spatula. Later pancakes take the long cook. No browser required.
// Run: node tests/cook.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function element() {
  const classes = new Set();
  const node = {
    style: {}, dataset: {}, disabled: false, textContent: '', children: [],
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (name) => classes.delete(name),
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
      contains: (name) => classes.has(name),
    },
    setAttribute() {},
    appendChild(child) { this.children.push(child); },
    set innerHTML(_value) { this.children = []; },
    get firstElementChild() { return this.children[0] || null; },
    remove() {},
  };
  node.remove = () => {};
  return node;
}

const ids = Object.fromEntries(
  ['cookStage', 'cookBatter', 'cookSpatula', 'cookPancake', 'cookBubbles', 'cookStack', 'cookBestVal']
    .map((id) => [id, element()])
);
const timers = [];
const said = [];
const taps = {};
const body = { dataset: {} };
const L = {
  games: {},
  onTap(node, fn) { node.tap = fn; },
  beep() {}, haptic() {}, happySound() {},
  getHighScore: () => 0,
  bumpHighScore() {},
  bumpBadge(id, value) { taps[id] = value; },
  celebrateNewHigh() {},
  say(line) { said.push(line); },
  cheer: () => 'Yay!',
  afterSpeech(fn) { timers.push({ fn, ms: 'speech' }); return () => {}; },
  confettiRain() {},
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../games/cook.js'), 'utf8'), {
  window: { Lawson: L },
  Math,
  document: {
    body,
    getElementById: (id) => ids[id] || element(),
    createElement: element,
  },
  setTimeout(fn, ms) { const t = { fn, ms }; timers.push(t); return t; },
  clearTimeout(t) { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
});

function run(ms) {
  const timer = timers.find((t) => t.ms === ms);
  assert.ok(timer, 'expected a ' + ms + 'ms timer, saw ' + timers.map((t) => t.ms).join(','));
  timers.splice(timers.indexOf(timer), 1);
  timer.fn();
}

L.games.cook.start();
assert.equal(body.dataset.cookState, 'idle');
assert.ok(ids.cookBatter.classList.contains('next'), 'the empty pan points at the batter');
assert.equal(ids.cookSpatula.disabled, true);
assert.match(said[0], /Tap the batter/);

ids.cookBatter.tap();
assert.equal(body.dataset.cookState, 'pouring');
assert.equal(ids.cookBatter.classList.contains('next'), false);
run(950);
assert.equal(body.dataset.cookState, 'raw');
assert.ok(timers.some((t) => t.ms === 1260), 'the first pancake cooks on the short timer');
assert.equal(timers.some((t) => t.ms === 2800), false);
run(1260);
assert.equal(body.dataset.cookState, 'flippable');
assert.equal(ids.cookSpatula.disabled, false);
assert.ok(ids.cookSpatula.classList.contains('ready'), 'a ready pancake points at the spatula');

ids.cookSpatula.tap();
assert.equal(body.dataset.cookState, 'flipping');
run(780);
assert.equal(body.dataset.cookState, 'cooked');
const yum = timers.find((t) => t.ms === 'speech');
yum.fn();
assert.match(said.at(-1), /Tap the pancake/);
ids.cookPancake.tap();
run(520);
assert.equal(taps.cookScoreVal, 1);
assert.equal(body.dataset.cookState, 'idle');
assert.ok(ids.cookBatter.classList.contains('next'));

ids.cookBatter.tap();
run(950);
assert.ok(timers.some((t) => t.ms === 2800), 'the next pancake takes the long cook');
L.games.cook.stop();
assert.equal(body.dataset.cookState, undefined);
const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
assert.match(css, /#cookGame \.cook-tool:active/);
assert.match(css, /#cookGame \.cook-tools/);
assert.match(css, /#cookGame \.badge/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /#cookGame \.cook-tool \{\n    width: 104px;/);
console.log('PASS: cook — the first pancake is pointed out and cooks faster');
