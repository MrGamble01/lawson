// Garden scores a picked plant, not a seed, a drink of water, or a second tap.
// Run: node tests/garden-score.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ids = {};
const clock = { now: 0 };
function queryAll(root, sel) {
  const out = [];
  const walk = (node) => {
    if (!node || !node.children) return;
    for (const child of node.children) {
      if (sel.startsWith('.') && child.classList.contains(sel.slice(1))) out.push(child);
      walk(child);
    }
  };
  walk(root);
  return out;
}
function el(tag, id, cls) {
  const attrs = {};
  const listeners = {};
  const classes = new Set(String(cls || '').split(/\s+/).filter(Boolean));
  const node = {
    tagName: (tag || 'div').toUpperCase(),
    id: id || '',
    style: { setProperty() {} },
    dataset: {},
    children: [],
    handlers: [],
    textContent: '',
    offsetWidth: 80,
    classList: {
      add(...names) { names.forEach((name) => classes.add(name)); },
      remove(...names) { names.forEach((name) => classes.delete(name)); },
      toggle(name, on) {
        if (on === false || (on === undefined && classes.has(name))) classes.delete(name);
        else classes.add(name);
      },
      contains(name) { return classes.has(name); },
    },
    set className(value) {
      classes.clear();
      String(value || '').split(/\s+/).filter(Boolean).forEach((name) => classes.add(name));
    },
    get className() { return [...classes].join(' '); },
    set innerHTML(html) {
      node.children = [];
      if (!html) return;
      for (const match of String(html).matchAll(/<(\w+)([^>]*)>/g)) {
        const attrsText = match[2];
        const childId = (attrsText.match(/\bid="([^"]+)"/) || [])[1];
        const childCls = (attrsText.match(/\bclass="([^"]+)"/) || [])[1] || '';
        const child = el(match[1], childId, childCls);
        const label = attrsText.match(/aria-label="([^"]+)"/);
        if (label) child.setAttribute('aria-label', label[1]);
        node.appendChild(child);
      }
    },
    appendChild(child) { node.children.push(child); child.parent = node; return child; },
    setAttribute(key, value) {
      attrs[key] = String(value);
      if (key === 'id') { node.id = value; ids[value] = node; }
    },
    getAttribute(key) { return attrs[key]; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    fire(type, ev) { (listeners[type] || []).forEach((fn) => fn(ev)); },
    querySelector(sel) { return queryAll(node, sel)[0] || null; },
    querySelectorAll(sel) { return queryAll(node, sel); },
    getBoundingClientRect: () => ({ left: 400, top: 400, right: 440, bottom: 440, width: 40, height: 40 }),
    remove() {
      if (!node.parent) return;
      node.parent.children = node.parent.children.filter((child) => child !== node);
      node.parent = null;
    },
  };
  if (id) ids[id] = node;
  return node;
}

ids.gardenStage = el('div', 'gardenStage');
ids.gardenScoreVal = el('span', 'gardenScoreVal');
const body = el('body');
const L = {
  games: {},
  onTap(node, fn) { if (node) node.handlers.push(fn); },
  tapToUse() {},
  say() {}, beep() {}, haptic() {}, happySound() {}, sparkleAt() {},
  cheer: () => 'Yay',
  getHighScore: () => 20,
  bumpBadge(id, value) { if (ids[id]) ids[id].textContent = String(value); },
  bumpHighScore() {},
  earnSticker() {},
  celebrateNewHigh() {},
  pointOf: () => ({ x: 10, y: 10 }),
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../games/garden.js'), 'utf8'), {
  window: { Lawson: L },
  document: {
    body,
    getElementById: (id) => ids[id] || null,
    createElement: (tag) => el(tag),
    querySelectorAll: (sel) => queryAll(ids.gardenStage, sel),
  },
  Math,
  Date: { now: () => clock.now },
  setTimeout: () => 1,
  clearTimeout() {},
  setInterval: () => 1,
  clearInterval() {},
});

const score = () => ids.gardenScoreVal.textContent;
const pots = () => ids.gardenPots.children;
const tap = (node) => node.handlers.forEach((fn) => fn({}));
const pour = () => {
  clock.now += 800;
  ids.gardenWaterCan.fire('pointermove', { clientX: 20, clientY: 20 });
};

L.games.garden.start();
assert.equal(score(), '0', 'the garden starts at zero');
const pot = pots()[0];
pot.getBoundingClientRect = () => ({ left: 0, top: 0, right: 80, bottom: 80, width: 80, height: 80 });
ids.gardenWaterCan.fire('pointerdown', { pointerId: 1, preventDefault() {} });
pour();
assert.equal(score(), '0', 'water on an empty pot does not score');
tap(pot);
assert.equal(score(), '0', 'planting a seed does not score');
assert.equal(pot.dataset.state, 'seeded');
tap(pot);
assert.equal(score(), '0', 'tapping a seed does not score');
pour();
pour();
pour();
assert.equal(pot.dataset.state, 'mature', 'three drinks ripen the plant');
assert.equal(score(), '0', 'watering does not score');
pour();
assert.equal(score(), '0', 'another drink on a ripe plant does not score');
tap(pot);
assert.equal(score(), '1', 'picking the plant scores one');
tap(pot);
assert.equal(score(), '1', 'tapping the picked plant does not score again');

L.games.garden.start();
assert.equal(score(), '0', 'starting again clears the score');
const again = pots()[0];
again.getBoundingClientRect = () => ({ left: 0, top: 0, right: 80, bottom: 80, width: 80, height: 80 });
ids.gardenWaterCan.fire('pointerdown', { pointerId: 1, preventDefault() {} });
tap(again);
pour();
pour();
pour();
tap(again);
assert.equal(score(), '1', 'the next plant scores one');

console.log('PASS: garden score — a seed and water do not win, picking scores, restart clears');
