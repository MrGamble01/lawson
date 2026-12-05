// Picture quizzes that do not have their own node test: a miss does not
// raise the score, the matching picture scores one, and starting again
// clears it. The miss may keep or clear points; this only checks that a
// wrong picture is not a win.
//
// Run: node tests/quiz-score.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const QUIZZES = ['balloons', 'blocks', 'boats', 'hats', 'kites', 'mail', 'picnic', 'shadows', 'sky', 'socks', 'zoo'];

function element(tag) {
  const children = [];
  const attrs = {};
  const classes = new Set();
  const style = new Proxy({}, {
    get(target, key) {
      if (key === 'setProperty') return (name, value) => { target[name] = value; };
      return target[key];
    },
    set(target, key, value) { target[key] = value; return true; },
  });
  return {
    tagName: String(tag || 'div').toUpperCase(),
    children, attrs, style, dataset: {}, textContent: '',
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    setAttribute(name, value) { attrs[name] = String(value); },
    getAttribute(name) { return attrs[name] ?? null; },
    appendChild(child) { children.push(child); return child; },
    set innerHTML(_value) { children.length = 0; },
    querySelectorAll() { return []; },
    addEventListener() {},
  };
}

function boot(id) {
  const ids = new Map();
  const badges = {};
  const choices = [];
  let seed = 0x12345678;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const shuffled = (items) => {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const context = {
    Math: Object.create(Math),
    window: { Lawson: {
      games: {},
      shuffled,
      onTap(node, fn) { node.tap = fn; if (node.tagName === 'BUTTON') choices.push(node); },
      getHighScore: () => 20,
      bumpHighScore() {},
      bumpBadge(badgeId, value) { badges[badgeId] = value; },
      celebrateNewHigh() {},
      happySound() {}, buzzSound() {}, beep() {}, sparkleAt() {},
      say() {}, sayPrompt() {}, nameClue() {}, cheer: () => 'Yay!',
      pointOf: () => ({ x: 0, y: 0 }),
      afterSpeech: () => () => {},
      whileHere: (fn) => fn,
    } },
    document: {
      getElementById(nodeId) {
        if (!ids.has(nodeId)) ids.set(nodeId, element('div'));
        return ids.get(nodeId);
      },
      createElement: (tag) => element(tag),
      createElementNS: () => element('svg'),
      querySelectorAll: () => [],
    },
    setTimeout: () => 1,
    clearTimeout() {},
  };
  context.Math.random = random;
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../games', id + '.js'), 'utf8'),
    context,
  );
  return { game: context.window.Lawson.games[id], badges, choices };
}

function play(id) {
  const first = boot(id);
  first.game.start();
  assert.equal(first.badges[id + 'ScoreVal'], 0, `${id} starts at 0`);
  assert.ok(first.choices.length >= 2, `${id} deals at least two pictures`);
  const tap = (node) => node.tap({ stopPropagation() {}, detail: 1, clientX: 10, clientY: 10 });
  let hit = -1;
  first.choices.forEach((node, index) => {
    if (hit >= 0) return;
    const before = first.badges[id + 'ScoreVal'];
    tap(node);
    const after = first.badges[id + 'ScoreVal'];
    if (after === before + 1) hit = index;
    else assert.equal(after, before, `${id} picture ${index} is not a win`);
  });
  assert.equal(hit >= 0, true, `${id} has a picture that scores`);
  assert.equal(first.badges[id + 'ScoreVal'], 1, `${id} scores one for the right picture`);

  if (hit === 0) {
    const again = boot(id);
    again.game.start();
    const miss = again.choices.find((_, index) => index !== hit);
    tap(miss);
    assert.ok(again.badges[id + 'ScoreVal'] <= 0, `${id} miss does not raise the score`);
    tap(again.choices[hit]);
    assert.equal(again.badges[id + 'ScoreVal'], 1, `${id} still scores after a miss`);
  }

  first.game.stop();
  const restarted = boot(id);
  restarted.game.start();
  assert.equal(restarted.badges[id + 'ScoreVal'], 0, `${id} restart clears the score`);
  restarted.game.stop();
}

for (const id of QUIZZES) play(id);
console.log('PASS: quiz score — ' + QUIZZES.length + ' picture games miss, score, and restart');
