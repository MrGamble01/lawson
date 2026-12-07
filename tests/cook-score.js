// Cook scores a plated pancake, not a pour, a flip, or leaving mid-plate.
// Run: node tests/cook-score.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ids = {};
const clock = { now: 0, timers: [] };
let nextId = 1;
function setTimer(fn, ms) {
  const id = nextId++;
  clock.timers.push({ id, at: clock.now + (ms || 0), fn });
  return id;
}
function clearTimer(id) {
  clock.timers = clock.timers.filter((timer) => timer.id !== id);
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
  const listeners = {};
  const classes = new Set();
  const node = {
    style: { setProperty() {} }, dataset: {}, children: [], handlers: [],
    textContent: '', disabled: false,
    classList: {
      add(...names) { names.forEach((name) => classes.add(name)); },
      remove(...names) { names.forEach((name) => classes.delete(name)); },
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    set className(value) {
      classes.clear();
      String(value || '').split(/\s+/).filter(Boolean).forEach((name) => classes.add(name));
    },
    get className() { return [...classes].join(' '); },
    set innerHTML(html) {
      node.children = [];
      for (const match of String(html).matchAll(/<(\w+)\b([^>]*)>/g)) {
        const attrsText = match[2];
        const childId = (attrsText.match(/\bid="([^"]+)"/) || [])[1];
        const child = el();
        if (childId) ids[childId] = child;
        for (const attr of attrsText.matchAll(/([\w-]+)="([^"]*)"/g)) child.setAttribute(attr[1], attr[2]);
        if (/\bdisabled\b/.test(attrsText)) child.disabled = true;
        const childCls = (attrsText.match(/\bclass="([^"]+)"/) || [])[1];
        if (childCls) child.className = childCls;
        node.appendChild(child);
      }
    },
    appendChild(child) { node.children.push(child); child.parent = node; return child; },
    setAttribute(key, value) { attrs[key] = String(value); },
    getAttribute(key) { return attrs[key]; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    remove() {
      if (!node.parent) return;
      node.parent.children = node.parent.children.filter((child) => child !== node);
      node.parent = null;
    },
    get firstElementChild() { return node.children[0] || null; },
  };
  return node;
}

ids.cookStage = el();
ids.cookScoreVal = el();
const body = el();
const L = {
  games: {},
  onTap(node, fn) { if (node) node.handlers.push(fn); },
  say() {}, beep() {}, haptic() {}, happySound() {},
  cheer: () => 'Yay',
  getHighScore: () => 20,
  bumpBadge(id, value) { if (ids[id]) ids[id].textContent = String(value); },
  bumpHighScore() {},
  celebrateNewHigh() {},
  afterSpeech(fn) {
    return () => { fn; };
  },
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../games/cook.js'), 'utf8'), {
  window: { Lawson: L },
  document: { body, getElementById: (id) => ids[id] || null, createElement: el },
  Math,
  setTimeout: setTimer,
  clearTimeout: clearTimer,
});

const score = () => ids.cookScoreVal.textContent;
const state = () => body.dataset.cookState;
const tap = (node) => node.handlers.forEach((fn) => fn());

function cookOne() {
  tap(ids.cookBatter);
  runUntil(clock.now + 4000);
  assert.equal(state(), 'flippable');
  assert.equal(score(), '0', 'a pour does not score');
  tap(ids.cookSpatula);
  runUntil(clock.now + 800);
  assert.equal(state(), 'cooked');
  assert.equal(score(), '0', 'a flip does not score');
  tap(ids.cookPancake);
  assert.equal(score(), '0', 'plating has not landed yet');
  runUntil(clock.now + 520);
}

L.games.cook.start();
assert.equal(score(), '0', 'the kitchen starts at zero');
tap(ids.cookSpatula);
tap(ids.cookPancake);
assert.equal(score(), '0', 'the spatula and an empty pan do not score');
cookOne();
assert.equal(score(), '1', 'a plated pancake scores one');
tap(ids.cookPancake);
assert.equal(score(), '1', 'tapping an empty pan does not score again');

L.games.cook.start();
assert.equal(score(), '0', 'starting again clears the score');
tap(ids.cookBatter);
runUntil(clock.now + 4000);
tap(ids.cookSpatula);
runUntil(clock.now + 800);
tap(ids.cookPancake);
L.games.cook.stop();
runUntil(clock.now + 2000);
assert.equal(score(), '0', 'leaving before the pancake lands does not score');

console.log('PASS: cook score — a pour and a flip do not win, plating scores, leaving clears the wait');
