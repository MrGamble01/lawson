// Find It! A picture that is not the goal does not raise the score, the
// named picture scores one, and starting again clears it.
//
// Run: node tests/find-score.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function element(tag) {
  const classes = new Set();
  const children = [];
  return {
    tagName: String(tag || 'div').toUpperCase(),
    style: {}, dataset: {}, children, textContent: '',
    classList: {
      add: (...names) => names.forEach((name) => name && classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name),
      toggle(name, force) {
        const on = force === undefined ? !classes.has(name) : !!force;
        if (on) classes.add(name);
        else classes.delete(name);
      },
    },
    setAttribute() {},
    getAttribute() { return null; },
    appendChild(child) { children.push(child); return child; },
    set innerHTML(_value) { children.length = 0; },
  };
}

function boot() {
  const ids = new Map();
  const badges = {};
  const tabs = ['free', 'letters', 'numbers'].map((mode) => {
    const tab = element('button');
    tab.dataset.mode = mode;
    return tab;
  });
  const context = {
    Math: Object.assign(Object.create(Math), { random: () => 0.5 }),
    Array,
    window: { Lawson: {
      games: {},
      shuffled: (items) => items.slice(),
      onTap(node, fn) { node.tap = fn; },
      onTapOnce(node, fn) { node.tap = fn; },
      getHighScore: () => 20,
      bumpHighScore() {},
      bumpBadge(badgeId, value) { badges[badgeId] = value; },
      celebrateNewHigh() {},
      happySound() {}, buzzSound() {}, beep() {}, sparkleAt() {},
      say() {}, sayPrompt() {}, cheer: () => 'Yay!',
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
      querySelectorAll(sel) {
        if (String(sel).includes('.mode-tab')) return tabs;
        if (String(sel).includes('.find-item')) return ids.get('findStage').children;
        return [];
      },
    },
    setTimeout: () => 1,
    clearTimeout() {},
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../games/find.js'), 'utf8'),
    context,
  );
  const tap = (node) => node.tap({ stopPropagation() {} });
  return { game: context.window.Lawson.games.find, badges, ids, tabs, tap };
}

function itemsOf(play) {
  return play.ids.get('findStage').children;
}

function playMode(mode) {
  const play = boot();
  play.game.start();
  if (mode !== 'free') play.tap(play.tabs.find((tab) => tab.dataset.mode === mode));
  assert.equal(play.badges.findScoreVal, 0, `${mode} starts at 0`);
  const items = itemsOf(play);
  assert.ok(items.length >= 2, `${mode} scatters at least two pictures`);
  // Identity shuffle keeps scene order, and the first picture is the goal.
  play.tap(items[1]);
  assert.equal(play.badges.findScoreVal, 0, `${mode} miss does not score`);
  play.tap(items[0]);
  assert.equal(play.badges.findScoreVal, 1, `${mode} named picture scores one`);
  play.tap(items[0]);
  assert.equal(play.badges.findScoreVal, 1, `${mode} found picture does not score again`);
  play.game.stop();

  const restarted = boot();
  restarted.game.start();
  if (mode !== 'free') restarted.tap(restarted.tabs.find((tab) => tab.dataset.mode === mode));
  assert.equal(restarted.badges.findScoreVal, 0, `${mode} restart clears the score`);
  restarted.game.stop();
}

playMode('free');
playMode('letters');
console.log('PASS: find score — a miss does not win, the named picture scores, restart clears');
