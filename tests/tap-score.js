// Counting and Connect the Dots. Counting scores each new item once.
// Dots scores one when the picture is finished, and a dot out of order
// is not a win. Starting again clears either score.
//
// Run: node tests/tap-score.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function element(tag) {
  const children = [];
  const attrs = {};
  const classes = new Set();
  const node = {
    tagName: String(tag || 'div').toUpperCase(),
    children, attrs, style: {}, dataset: {}, textContent: '',
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    setAttribute(name, value) {
      attrs[name] = String(value);
      if (name === 'class') String(value).split(/\s+/).forEach((cls) => cls && classes.add(cls));
    },
    getAttribute(name) { return attrs[name] ?? null; },
    appendChild(child) { children.push(child); return child; },
    set innerHTML(_value) { children.length = 0; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400 }),
    querySelector() { return null; },
  };
  return node;
}

function boot(id) {
  const ids = new Map();
  const badges = {};
  const taps = [];
  let seed = 0x12345678;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const context = {
    Math: Object.create(Math),
    window: { Lawson: {
      games: {},
      onTap(node, fn) { node.tap = fn; taps.push(node); },
      getHighScore: () => 20,
      bumpHighScore() {},
      bumpBadge(badgeId, value) { badges[badgeId] = value; },
      celebrateNewHigh() {},
      happySound() {}, buzzSound() {}, beep() {}, sparkleAt() {},
      say() {}, sayPrompt() {}, cheer: () => 'Yay!',
      afterSpeech(fn) { fn(); return () => {}; },
      whileHere: (fn) => fn,
    } },
    document: {
      getElementById(nodeId) {
        if (!ids.has(nodeId)) ids.set(nodeId, element('div'));
        return ids.get(nodeId);
      },
      createElement: (tag) => element(tag),
      createElementNS: (_ns, tag) => element(tag),
    },
    setTimeout: () => 1,
    clearTimeout() {},
    requestAnimationFrame(fn) { fn(); },
  };
  context.Math.random = random;
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../games', id + '.js'), 'utf8'),
    context,
  );
  const tap = (node) => node.tap({ stopPropagation() {} });
  return { game: context.window.Lawson.games[id], badges, taps, tap };
}

const count = boot('count');
count.game.start();
assert.equal(count.badges.countScoreVal, 0, 'counting starts at 0');
const tiles = count.taps.slice();
assert.ok(tiles.length >= 1 && tiles.length <= 5, 'a counting round shows 1 to 5 items');
tiles.forEach((tile) => count.tap(tile));
assert.equal(count.badges.countScoreVal, tiles.length, 'each new item scores once');
count.tap(tiles[0]);
assert.equal(count.badges.countScoreVal, tiles.length, 'a counted item does not score again');
count.game.stop();
const countAgain = boot('count');
countAgain.game.start();
assert.equal(countAgain.badges.countScoreVal, 0, 'counting restart clears the score');
countAgain.game.stop();

const dots = boot('dots');
dots.game.start();
assert.equal(dots.badges.dotsScoreVal, 0, 'dots starts at 0');
const picture = dots.taps.slice();
assert.equal(picture.length, 5, 'the first picture is the house');
dots.tap(picture[picture.length - 1]);
assert.equal(dots.badges.dotsScoreVal, 0, 'a dot out of order does not score');
picture.forEach((dot) => dots.tap(dot));
assert.equal(dots.badges.dotsScoreVal, 1, 'finishing the picture scores one');
dots.game.stop();
const dotsAgain = boot('dots');
dotsAgain.game.start();
assert.equal(dotsAgain.badges.dotsScoreVal, 0, 'dots restart clears the score');
dotsAgain.game.stop();

console.log('PASS: tap score — counting and dots miss, score, and restart');
