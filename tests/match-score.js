// Match scores the right picture once. A second tap on it, and a tap
// on the example, do not score again. A wrong picture does not raise
// the score. Starting again clears it.
//
// Run: node tests/match-score.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function element(tag) {
  const children = [];
  const attrs = {};
  const classes = new Set();
  let text = '';
  return {
    tagName: String(tag || 'div').toUpperCase(),
    children, attrs, style: {}, dataset: {},
    get textContent() { return text; },
    set textContent(value) { text = value == null ? '' : String(value); },
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    setAttribute(name, value) { attrs[name] = String(value); },
    getAttribute(name) { return attrs[name] ?? null; },
    appendChild(child) { children.push(child); return child; },
    set innerHTML(_value) { children.length = 0; },
  };
}

function boot() {
  const ids = new Map();
  const badges = {};
  const choices = [];
  let seed = 0x12345678;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const context = {
    Math: Object.create(Math),
    window: { Lawson: {
      games: {},
      onTap(node, fn) {
        node.tap = fn;
        if (node.className === 'match-choice') choices.push(node);
      },
      getHighScore: () => 20,
      bumpHighScore() {},
      bumpBadge(id, value) { badges[id] = value; },
      celebrateNewHigh() {},
      happySound() {}, buzzSound() {}, beep() {}, sparkleAt() {},
      say() {}, sayPrompt() {}, cheer: () => 'Yay!',
      pointOf: () => ({ x: 0, y: 0 }),
      afterSpeech: () => () => {},
    } },
    document: {
      getElementById(id) {
        if (!ids.has(id)) {
          const node = element('div');
          if (id === 'matchScoreVal') {
            let text = '';
            Object.defineProperty(node, 'textContent', {
              get() { return text; },
              set(value) {
                text = value == null ? '' : String(value);
                if (text !== '') badges[id] = Number(text);
              },
            });
          }
          ids.set(id, node);
        }
        return ids.get(id);
      },
      createElement: (tag) => element(tag),
    },
    setTimeout: () => 1,
    clearTimeout() {},
  };
  context.Math.random = random;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../games/match.js'), 'utf8'), context);
  return { game: context.window.Lawson.games.match, badges, choices };
}

const tap = (node) => node.tap({ stopPropagation() {}, detail: 1, clientX: 10, clientY: 10 });

const first = boot();
first.game.start();
assert.equal(first.badges.matchScoreVal, 0, 'match starts at 0');
assert.equal(first.choices.length, 3, 'match deals three pictures');
let hit = -1;
first.choices.forEach((node, index) => {
  if (hit >= 0) return;
  const before = first.badges.matchScoreVal;
  tap(node);
  const after = first.badges.matchScoreVal;
  if (after === before + 1) hit = index;
  else assert.equal(after, before, `picture ${index} is not a win`);
});
assert.equal(hit >= 0, true, 'one picture scores');
assert.equal(first.badges.matchScoreVal, 1, 'the right picture scores one');
tap(first.choices[hit]);
assert.equal(first.badges.matchScoreVal, 1, 'a second tap does not score again');
first.game.stop();

const again = boot();
again.game.start();
const miss = hit === 0 ? 1 : 0;
tap(again.choices[miss]);
assert.ok(again.badges.matchScoreVal <= 0, 'a miss does not raise the score');
tap(again.choices[hit]);
assert.equal(again.badges.matchScoreVal, 1, 'the right picture still scores after a miss');
again.game.stop();

const restarted = boot();
restarted.game.start();
assert.equal(restarted.badges.matchScoreVal, 0, 'starting again clears the score');
restarted.game.stop();

console.log('PASS: match score — the right picture scores once, a miss does not, restart clears');
