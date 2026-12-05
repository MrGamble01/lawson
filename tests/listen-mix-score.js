// Listen & Find and Color Mix. A miss does not raise the score, the
// right choice scores one, and starting again clears it. A miss may keep
// or clear points; this only checks that a wrong tap is not a win.
//
// Run: node tests/listen-mix-score.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RECIPES = {
  Orange: ['Red', 'Yellow'],
  Green: ['Yellow', 'Blue'],
  Purple: ['Red', 'Blue'],
  Pink: ['White', 'Red'],
  Gray: ['Black', 'White'],
};

function element(tag) {
  const children = [];
  const attrs = {};
  const classes = new Set();
  return {
    tagName: String(tag || 'div').toUpperCase(),
    children, attrs, dataset: {}, style: {}, textContent: '',
    classList: {
      add: (...names) => names.forEach((name) => name && classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    set className(value) {
      classes.clear();
      String(value).split(/\s+/).forEach((name) => name && classes.add(name));
    },
    get className() { return [...classes].join(' '); },
    setAttribute(name, value) { attrs[name] = String(value); },
    getAttribute(name) { return attrs[name] ?? null; },
    appendChild(child) { children.push(child); return child; },
    set innerHTML(_value) { children.length = 0; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 }),
  };
}

function boot(id) {
  const ids = new Map();
  const badges = {};
  let pending = null;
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
    Object,
    Set,
    parseInt,
    window: { Lawson: {
      games: {},
      shuffled,
      onTap(node, fn) { node.tap = fn; },
      onTapOnce(node, fn) { node.tap = fn; },
      getHighScore: () => 20,
      bumpHighScore() {},
      bumpBadge(badgeId, value) { badges[badgeId] = value; },
      celebrateNewHigh() {},
      happySound() {}, buzzSound() {}, beep() {}, sparkleAt() {},
      say() {}, sayPrompt() {}, cheer: () => 'Yay!',
      pointOf: () => ({ x: 0, y: 0 }),
      afterSpeech(fn) {
        pending = fn;
        return () => { if (pending === fn) pending = null; };
      },
      whileHere: (fn) => fn,
    } },
    document: {
      getElementById(nodeId) {
        if (!ids.has(nodeId)) ids.set(nodeId, element('div'));
        return ids.get(nodeId);
      },
      createElement: (tag) => element(tag),
    },
    setTimeout: () => 1,
    clearTimeout() {},
  };
  context.Math.random = random;
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../games', id + '.js'), 'utf8'),
    context,
  );
  const tap = (node) => node.tap({ stopPropagation() {}, detail: 1, clientX: 10, clientY: 10 });
  const finishSpeech = () => {
    assert.equal(typeof pending, 'function');
    const fn = pending;
    pending = null;
    fn();
  };
  return { game: context.window.Lawson.games[id], badges, ids, tap, finishSpeech };
}

function playListen() {
  const first = boot('listen');
  first.game.start();
  assert.equal(first.badges.listenScoreVal, 0, 'listen starts at 0');
  const choices = () => first.ids.get('listenChoices').children.filter((node) => node.tap);
  assert.ok(choices().length >= 2, 'listen deals at least two pictures');
  const tap = first.tap;
  let hit = -1;
  choices().forEach((node, index) => {
    if (hit >= 0) return;
    const before = first.badges.listenScoreVal;
    tap(node);
    const after = first.badges.listenScoreVal;
    if (after === before + 1) hit = index;
    else assert.ok(after <= before, 'a wrong picture does not raise the listen score');
  });
  assert.equal(hit >= 0, true, 'listen has a picture that scores');
  assert.equal(first.badges.listenScoreVal, 1, 'the right picture scores one');

  if (hit === 0) {
    const again = boot('listen');
    again.game.start();
    const miss = again.ids.get('listenChoices').children.find((_, index) => index !== hit);
    again.tap(miss);
    assert.ok(again.badges.listenScoreVal <= 0, 'a miss does not raise the listen score');
    again.tap(again.ids.get('listenChoices').children[hit]);
    assert.equal(again.badges.listenScoreVal, 1, 'listen still scores after a miss');
  }

  first.game.stop();
  const restarted = boot('listen');
  restarted.game.start();
  assert.equal(restarted.badges.listenScoreVal, 0, 'listen restart clears the score');
  restarted.game.stop();
}

function targetOf(play) {
  return play.ids.get('mixTargetName').textContent.replace(/^Make /, '').replace(/!$/, '');
}

function playMix() {
  const play = boot('mix');
  play.game.start();
  assert.equal(play.badges.mixScoreVal, 0, 'mix starts at 0');
  const drops = () => play.ids.get('mixPalette').children;
  const drop = (name) => drops().find((node) => node.dataset.name === name);
  const wrongs = ['Red', 'Yellow', 'Blue', 'White', 'Black'].filter((name) => !RECIPES[targetOf(play)].includes(name));
  play.tap(drop(wrongs[0]));
  play.tap(drop(wrongs[1]));
  play.finishSpeech();
  assert.equal(play.badges.mixScoreVal, 0, 'a wrong mix does not score');
  play.finishSpeech();

  const recipe = RECIPES[targetOf(play)];
  assert.ok(recipe, 'the next mix is a known color');
  play.tap(drop(recipe[0]));
  play.tap(drop(recipe[1]));
  play.finishSpeech();
  assert.equal(play.badges.mixScoreVal, 1, 'the right mix scores one');
  const used = drop(recipe[0]);
  play.tap(used);
  assert.equal(play.badges.mixScoreVal, 1, 'a used drop does not score again');

  play.game.stop();
  const restarted = boot('mix');
  restarted.game.start();
  assert.equal(restarted.badges.mixScoreVal, 0, 'mix restart clears the score');
  restarted.game.stop();
}

playListen();
playMix();
console.log('PASS: listen and mix score — a miss does not win, a match scores, restart clears');
