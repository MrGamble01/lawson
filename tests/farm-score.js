// Farm scores a collected egg, not a pat on the cow or the horse.
// Run: node tests/farm-score.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../games/farm.js'), 'utf8');

const ids = {};
function queryAll(root, sel) {
  const out = [];
  const walk = (n) => {
    if (!n || !n.children) return;
    for (const c of n.children) {
      if (sel.startsWith('.') && c._classes.has(sel.slice(1))) out.push(c);
      else if (sel.startsWith('#') && c.id === sel.slice(1)) out.push(c);
      else if (c.tagName && c.tagName.toLowerCase() === sel) out.push(c);
      walk(c);
    }
  };
  walk(root);
  return out;
}
function el(tag, id, cls) {
  const node = {
    tagName: (tag || 'div').toUpperCase(),
    id: id || '',
    style: { setProperty() {} },
    dataset: {},
    children: [],
    parent: null,
    _classes: new Set(String(cls || '').split(/\s+/).filter(Boolean)),
    textContent: '',
    offsetWidth: 80,
    offsetHeight: 80,
    handlers: [],
    listeners: {},
    attrs: {},
    classList: {
      add(c) { node._classes.add(c); },
      remove(c) { node._classes.delete(c); },
      toggle(c, on) {
        if (on === false || (on === undefined && node._classes.has(c))) node._classes.delete(c);
        else node._classes.add(c);
      },
      contains(c) { return node._classes.has(c); },
    },
    get className() { return [...node._classes].join(' '); },
    set className(v) { node._classes = new Set(String(v).split(/\s+/).filter(Boolean)); },
    setAttribute(n, v) {
      node.attrs[n] = v;
      if (n === 'id') { node.id = v; ids[v] = node; }
    },
    getAttribute(n) { return node.attrs[n]; },
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 80, height: 80, right: 90, bottom: 90 }),
    appendChild(c) { node.children.push(c); c.parent = node; return c; },
    querySelector(sel) { return queryAll(node, sel)[0] || null; },
    querySelectorAll(sel) { return queryAll(node, sel); },
    addEventListener(type, fn) { node.listeners[type] = fn; },
    setPointerCapture() {},
    remove() {
      if (!node.parent) return;
      node.parent.children = node.parent.children.filter((c) => c !== node);
    },
    set innerHTML(html) {
      node.children = [];
      if (!html) return;
      for (const m of html.matchAll(/<(\w+)([^>]*)>/g)) {
        const a = m[2];
        const childId = (a.match(/\bid="([^"]+)"/) || [])[1];
        const childCls = (a.match(/\bclass="([^"]+)"/) || [])[1] || '';
        const child = el(m[1], childId, childCls);
        if (childId) ids[childId] = child;
        const label = a.match(/aria-label="([^"]+)"/);
        if (label) child.setAttribute('aria-label', label[1]);
        if (/aria-hidden="true"/.test(a)) child.setAttribute('aria-hidden', 'true');
        node.appendChild(child);
      }
    },
    get innerHTML() { return ''; },
  };
  if (id) ids[id] = node;
  return node;
}

ids.farmStage = el('div', 'farmStage');
ids.farmScoreVal = el('span', 'farmScoreVal');
ids.farmBestVal = el('span', 'farmBestVal');
const body = el('body');
const document = {
  body,
  getElementById: (id) => ids[id] || null,
  createElement: (tag) => el(tag),
  querySelectorAll: (sel) => queryAll(ids.farmStage, sel),
};
const L = {
  games: {},
  tapToUse() {},
  onTap(node, fn) { node.handlers.push(fn); },
  getHighScore: () => 20,
  bumpBadge(id, value) { if (ids[id]) ids[id].textContent = String(value); },
  bumpHighScore() {},
  beep() {}, haptic() {}, say() {}, happySound() {}, sparkleAt() {}, earnSticker() {},
  pointOf: () => ({ x: 1, y: 1 }),
};
vm.runInNewContext(source, {
  window: { Lawson: L }, document, Math,
  setTimeout() {}, clearTimeout() {},
  setInterval() {}, clearInterval() {},
});

const score = () => ids.farmScoreVal.textContent;
const tap = (node) => node.handlers.forEach((fn) => fn({}));
const eggs = () => queryAll(ids.farmStage, '.farm-egg');

L.games.farm.start();
assert.equal(score(), '0', 'the farm starts at zero');
tap(ids.farmCow);
assert.equal(score(), '0', 'patting the cow does not score');
tap(ids.farmHorse);
assert.equal(score(), '0', 'patting the horse does not score');
const duck = queryAll(ids.farmStage, '.farm-duck')[0];
tap(duck);
assert.equal(score(), '0', 'a quack does not score');
assert.ok(eggs().length > 0, 'eggs are in the nest');
tap(eggs()[0]);
assert.equal(score(), '1', 'collecting an egg scores one');
assert.equal(eggs()[0].classList.contains('farm-egg-collected'), true);

L.games.farm.start();
assert.equal(score(), '0', 'starting again clears the score');
tap(eggs()[0]);
assert.equal(score(), '1', 'the next egg scores one');

console.log('PASS: farm score — a pat does not win, an egg scores, restart clears');
