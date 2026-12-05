// Music scores each tap. Starting a song, or leaving before it plays, does not.
// Run: node tests/music-score.js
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
      add(...names) { names.forEach((name) => classes.add(name)); },
      remove(...names) { names.forEach((name) => classes.delete(name)); },
      contains(name) { return classes.has(name); },
    },
    set innerHTML(html) {
      this.children = [];
      for (const match of String(html).matchAll(/<\w+\b([^>]*\bid="([^"]+)"[^>]*)>/g)) {
        const node = ids[match[2]] = el();
        for (const attr of match[1].matchAll(/([\w-]+)="([^"]*)"/g)) node.setAttribute(attr[1], attr[2]);
        this.appendChild(node);
      }
    },
    appendChild(child) { this.children.push(child); child.parent = this; return child; },
    setAttribute(key, value) { attrs[key] = String(value); if (key === 'id') ids[value] = this; },
    getAttribute(key) { return attrs[key]; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    remove() {
      if (!this.parent) return;
      this.parent.children = this.parent.children.filter((child) => child !== this);
      this.parent = null;
    },
  };
}

ids.musicStage = el();
ids.musicScoreVal = el();
let pending = null;
const L = {
  games: {},
  onTap(node, fn) { node.tap = fn; },
  onTapOnce(node, fn) { if (node && !node.tap) node.tap = fn; },
  getHighScore: () => 20,
  bumpBadge(id, value) { if (ids[id]) ids[id].textContent = String(value); },
  bumpHighScore() {},
  beep() {}, haptic() {}, say() {}, noteMode() {},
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
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../games/music.js'), 'utf8'), {
  window: { Lawson: L },
  document: {
    getElementById: (id) => ids[id] || null,
    createElement: el,
    querySelector(sel) {
      const match = String(sel).match(/data-xidx="(\d+)"/);
      if (!match || !ids.musicXylo) return null;
      return ids.musicXylo.children.find((node) => node.dataset.xidx === match[1]) || null;
    },
  },
  setTimeout: () => 1,
  clearTimeout() {},
});

const score = () => ids.musicScoreVal.textContent;
const drum = (name) => ids.musicDrums.children.find((node) => node.getAttribute('aria-label') === name);
const bell = () => ids.musicBells.children[0];

L.games.music.start();
assert.equal(score(), '0', 'the studio starts at zero');
ids.musicSong.tap();
assert.equal(score(), '0', 'starting a song does not score before it plays');
L.games.music.stop();
finishSpeech();
assert.equal(score(), '0', 'leaving before the song plays does not score');

L.games.music.start();
drum('Kick').tap();
assert.equal(score(), '1', 'a drum scores one');
drum('Kick').tap();
assert.equal(score(), '2', 'the same drum scores again');
bell().tap();
assert.equal(score(), '3', 'a bell scores one');
ids.musicXylo.children[0].tap();
assert.equal(score(), '4', 'a xylophone bar scores one');

L.games.music.start();
assert.equal(score(), '0', 'starting again clears the score');
drum('Snare').tap();
assert.equal(score(), '1', 'the next tap scores one');

console.log('PASS: music score — a tap scores, a song that never plays does not, restart clears');
