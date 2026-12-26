// Coloring's chrome buttons have clear action names. Run: node tests/color.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function el() {
  return {
    attrs: {}, style: {}, dataset: {},
    classList: { add() {} },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    getAttribute(name) { return this.attrs[name] ?? null; },
    appendChild() {},
    querySelectorAll: () => [],
  };
}

const ids = {
  colorStage: el(), colorPalette: el(), colorNext: el(), colorClear: el(),
};
const said = [];
const L = { games: {}, onTap() {}, onTapOnce() {}, say(text) { said.push(text); } };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../games/color.js'), 'utf8'), {
  window: { Lawson: L },
  document: { getElementById: id => ids[id], createElement: el },
});

L.games.color.start();
assert.equal(ids.colorNext.getAttribute('aria-label'), 'Next page');
assert.equal(ids.colorClear.getAttribute('aria-label'), 'Clear coloring');
assert.equal(said[0], 'Tap the apple!');
console.log('PASS: coloring — Next and Clear have clear action names');

// A thin part keeps its drawn shape. The control behind it is a 60px circle.
function node() {
  const kids = [];
  const classes = new Set();
  return {
    attrs: {}, style: {}, dataset: {}, children: kids,
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    getAttribute(name) { return this.attrs[name] ?? null; },
    appendChild(child) { kids.push(child); },
    insertBefore(child) { kids.unshift(child); },
    querySelectorAll() { return []; },
  };
}
const taps = new Map();
const stage = node();
const apple = node();
apple.dataset.name = 'apple';
apple.attrs['data-name'] = 'apple';
apple.attrs.fill = 'white';
apple.getBBox = () => ({ x: 80, y: 90, width: 240, height: 220 });
apple.getBoundingClientRect = () => ({ width: 300, height: 280 });
const stem = node();
stem.dataset.name = 'stem';
stem.attrs['data-name'] = 'stem';
stem.attrs.fill = 'white';
stem.getBBox = () => ({ x: 198, y: 70, width: 8, height: 25 });
stem.getBoundingClientRect = () => ({ width: 12, height: 38 });
const svg = node();
svg.viewBox = { baseVal: { width: 400, height: 400 } };
svg.getBoundingClientRect = () => ({ width: 500, height: 400 });
apple.ownerSVGElement = svg;
stem.ownerSVGElement = svg;
stage.querySelectorAll = (sel) => (sel === '.region' ? [apple, stem] : []);
const hitIds = { colorStage: stage, colorPalette: node(), colorNext: node(), colorClear: node() };
const pads = [];
const hitL = {
  games: {},
  onTap(el, fn) { taps.set(el, fn); },
  onTapOnce(el, fn) { taps.set(el, fn); },
  beep() {}, say() {},
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../games/color.js'), 'utf8'), {
  window: { Lawson: hitL },
  document: {
    getElementById: (id) => hitIds[id],
    createElement: node,
    createElementNS() { const pad = node(); pads.push(pad); return pad; },
  },
});
hitL.games.color.start();
assert.equal(stage.classList.contains('next'), true, 'the picture starts with the ring');
assert.equal(pads.length, 1, 'only the thin stem gets a hit pad');
assert.equal(stem.getAttribute('aria-hidden'), 'true');
assert.equal(stem.style.pointerEvents, 'none');
assert.ok(!taps.has(stem), 'the drawn stem is not its own tiny button');
const pad = pads[0];
const diameter = Number(pad.attrs.r) * 2 * (500 / 400);
assert.ok(diameter >= 60 - 0.01, `hit pad covers a finger (${diameter})`);
assert.equal(pad.attrs['aria-label'], 'stem');
assert.equal(svg.children[0], pad, 'the pad sits behind the drawing');
taps.get(pad)({ stopPropagation() {} });
assert.equal(stage.classList.contains('next'), false, 'painting clears the ring');
assert.equal(stem.attrs.fill, '#ff3b30');
assert.equal(pad.attrs['aria-label'], 'stem, Red');
assert.ok(taps.has(apple), 'a large part stays its own button');
assert.equal(apple.getAttribute('aria-hidden'), null);
console.log('PASS: coloring — a thin part has a finger-sized hit pad');

const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
assert.match(css, /#colorGame \.color-tool:active/);
assert.match(css, /#colorGame \.color-swatch:active/);
assert.match(css, /#colorGame \.color-palette/);
assert.match(css, /#colorGame \.color-swatch\.active/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /#colorGame \.color-palette \{\n    flex-wrap: nowrap;/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);
console.log('PASS: coloring — press, framed palette, selected ring, and iPad mini fit');
