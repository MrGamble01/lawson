// The train scores a station it arrives at. Tapping a station, the
// whistle, or the sun does not. Leaving while it is still rolling
// does not. Starting again clears the score.
//
// Run: node tests/train-score.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ids = {};
const taps = [];
const clock = { now: 0, timers: [], intervals: new Map() };
let nextId = 1;
function setTimer(fn, ms) {
  const id = nextId++;
  clock.timers.push({ id, at: clock.now + (ms || 0), fn });
  return id;
}
function clearTimer(id) {
  clock.timers = clock.timers.filter((timer) => timer.id !== id);
}
function setEvery(fn, ms) {
  const id = nextId++;
  const step = () => {
    clock.intervals.set(id, setTimer(() => { step(); fn(); }, ms));
  };
  step();
  return id;
}
function clearEvery(id) {
  const pending = clock.intervals.get(id);
  if (pending) clearTimer(pending);
  clock.intervals.delete(id);
}
function runUntil(t) {
  for (;;) {
    let next = null;
    for (const timer of clock.timers) {
      if (timer.at <= t && (!next || timer.at < next.at)) next = timer;
    }
    if (!next) break;
    clock.timers = clock.timers.filter((timer) => timer !== next);
    clock.now = next.at;
    next.fn();
  }
  clock.now = t;
}

function el() {
  const attrs = {};
  const classes = new Set();
  const node = {
    style: {}, dataset: {}, children: [], handlers: [], textContent: '', offsetWidth: 1,
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    setAttribute(name, value) { attrs[name] = String(value); },
    getAttribute(name) { return attrs[name]; },
    getBoundingClientRect: () => ({ left: 10, top: 10, right: 90, bottom: 90, width: 80, height: 80 }),
    appendChild(child) { node.children.push(child); child.parent = node; return child; },
    remove() {
      if (!node.parent) return;
      node.parent.children = node.parent.children.filter((child) => child !== node);
    },
    set innerHTML(html) {
      node.children = [];
      for (const match of String(html).matchAll(/<(\w+)\b([^>]*)>/g)) {
        const attrsText = match[2];
        const child = el();
        const childId = (attrsText.match(/\bid="([^"]+)"/) || [])[1];
        if (childId) { child.id = childId; ids[childId] = child; }
        node.appendChild(child);
      }
    },
  };
  return node;
}

ids.trainStage = el();
ids.trainScoreVal = el();
ids.trainBestVal = el();
const L = {
  games: {},
  onTap(node, fn) { node.handlers.push(fn); taps.push(node); },
  say() {}, beep() {}, haptic() {},
  getHighScore: () => 20,
  bumpBadge(id, value) { if (ids[id]) ids[id].textContent = String(value); },
  bumpHighScore() {},
  celebrateNewHigh() {},
  earnSticker() {},
  afterSpeech: () => () => {},
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../games/train.js'), 'utf8'), {
  window: { Lawson: L },
  document: {
    getElementById: (id) => ids[id] || null,
    createElement: el,
    querySelector: () => null,
    querySelectorAll: () => [],
  },
  Math,
  setTimeout: setTimer,
  clearTimeout: clearTimer,
  setInterval: setEvery,
  clearInterval: clearEvery,
});

const score = () => ids.trainScoreVal.textContent;
const tap = (node) => node.handlers.forEach((fn) => fn({}));
const labeled = (label) => taps.filter((node) => node.getAttribute('aria-label') === label);

L.games.train.start();
assert.equal(score(), '0', 'the train starts at zero');
tap(ids.trainSun);
tap(ids.trainWhistle);
labeled('Station 1').forEach(tap);
labeled('Station 2').forEach(tap);
labeled('Station 3').forEach(tap);
assert.equal(score(), '0', 'the sun, the whistle, and a station button do not score');

tap(ids.trainGoStop);
assert.equal(score(), '0', 'starting the train does not score');
runUntil(clock.now + 500);
L.games.train.stop();
runUntil(clock.now + 5000);
assert.equal(score(), '0', 'leaving before the next station does not score');

L.games.train.start();
assert.equal(score(), '0', 'starting again clears the score');
tap(ids.trainGoStop);
runUntil(clock.now + 2200);
assert.equal(score(), '1', 'arriving at the next station scores one');
runUntil(clock.now + 5200);
assert.equal(score(), '2', 'the station after that scores one more');
L.games.train.stop();

console.log('PASS: train score — a station arrival scores, a tap and leaving early do not');
