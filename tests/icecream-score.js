// Ice cream scores a finished sundae, not an empty cone or a bite in the middle.
// Run: node tests/icecream-score.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ids = {};
function el() {
  const attrs = {};
  const listeners = {};
  const classes = new Set();
  return {
    style: { setProperty() {} }, dataset: {}, children: [],
    textContent: '', offsetWidth: 80,
    classList: {
      add(...names) { names.forEach(name => classes.add(name)); },
      remove(...names) { names.forEach(name => classes.delete(name)); },
      contains(name) { return classes.has(name); },
    },
    set innerHTML(html) {
      this.children = [];
      for (const match of html.matchAll(/<\w+\b([^>]*\bid="([^"]+)"[^>]*)>/g)) {
        const node = ids[match[2]] = el();
        for (const attr of match[1].matchAll(/([\w-]+)="([^"]*)"/g)) {
          node.setAttribute(attr[1], attr[2]);
        }
        node.disabled = /\bdisabled\b/.test(match[1]);
      }
    },
    appendChild(child) { this.children.push(child); child.parent = this; },
    setAttribute(key, value) { attrs[key] = String(value); },
    getAttribute(key) { return attrs[key]; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    remove() {
      if (!this.parent) return;
      this.parent.children = this.parent.children.filter(c => c !== this);
      this.parent = null;
    },
    click() { (listeners.click || []).forEach(fn => fn({ detail: 0 })); },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }),
  };
}
ids.icecreamStage = el();
ids.icecreamScoreVal = el();
const body = el();
let pending = null;
const L = {
  games: {},
  onTap(node, fn) { node.tap = fn; },
  getHighScore: () => 20,
  bumpBadge(id, value) { if (ids[id]) ids[id].textContent = String(value); },
  bumpHighScore() {},
  beep() {}, haptic() {}, say() {}, happySound() {},
  cheer: () => 'Yay',
  afterSpeech(fn) {
    pending = fn;
    return () => { if (pending === fn) pending = null; };
  },
};
function finishSpeech() {
  const fn = pending;
  pending = null;
  if (fn) fn();
}
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../games/icecream.js'), 'utf8'), {
  window: { Lawson: L },
  document: { getElementById: id => ids[id], createElement: el, body },
  Math,
  setTimeout: () => 1, clearTimeout() {},
});

const score = () => ids.icecreamScoreVal.textContent;
const scoop = flavor => ids.icecreamTubs.children.find(node => node.dataset.flavor === flavor).click();
const eat = () => ids.icecreamEat.tap();

L.games.icecream.start();
assert.equal(score(), '0', 'a new parlor starts at zero');
eat();
assert.equal(score(), '0', 'an empty cone does not score');

scoop('vanilla');
eat();
assert.equal(score(), '0', 'the first bite is not a finished sundae');
assert.equal(pending !== null, true, 'the next bite waits for the cheer');
eat();
assert.equal(score(), '0', 'tapping again while chewing does not score');
finishSpeech();
assert.equal(score(), '1', 'finishing the sundae scores one');
eat();
assert.equal(score(), '1', 'eating with an empty cone does not score again');

scoop('chocolate');
scoop('vanilla');
eat();
finishSpeech();
assert.equal(score(), '1', 'both bites land before the sundae counts');
finishSpeech();
assert.equal(score(), '2', 'the second finished sundae scores again');

L.games.icecream.start();
assert.equal(score(), '0', 'starting again clears the score');
scoop('strawberry');
eat();
finishSpeech();
assert.equal(score(), '1', 'the next sundae scores one');

scoop('mint');
eat();
L.games.icecream.stop();
finishSpeech();
assert.equal(score(), '1', 'leaving mid-bite does not score');

console.log('PASS: icecream score — an empty cone does not win, a finished sundae scores, restart clears');
