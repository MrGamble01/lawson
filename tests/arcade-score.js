// Pop the Balloons and Whack-a-Mole. A pop or a whack scores, the same
// one does not score twice, a miss does not raise the score, and starting
// again clears it. Free play may award the bonus (a rainbow or a gold
// critter), so a hit is one or three points.
//
// Run: node tests/arcade-score.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function boot(id) {
  const ids = new Map();
  const badges = {};
  const pending = [];
  let seq = 1;
  const tabs = ['free', 'letters', 'numbers'].map((mode) => {
    const button = element('button');
    button.dataset.mode = mode;
    return button;
  });
  let seed = 0x12345678;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const schedule = (kind, fn) => {
    const timerId = seq++;
    pending.push({ timerId, kind, fn });
    return timerId;
  };
  const cancel = (timerId) => {
    const index = pending.findIndex((timer) => timer.timerId === timerId);
    if (index >= 0) pending.splice(index, 1);
  };
  const context = {
    Math: Object.create(Math),
    Array,
    parseFloat,
    window: {
      innerWidth: 800,
      Lawson: {
        games: {},
        onTap(node, fn) { node.tap = fn; },
        onTapOnce(node, fn) { node.tap = fn; },
        getHighScore: () => 20,
        bumpHighScore() {},
        bumpBadge(badgeId, value) { badges[badgeId] = value; },
        celebrateNewHigh() {},
        happySound() {}, buzzSound() {}, beep() {}, sparkleAt() {},
        say() {}, sayPrompt() {}, cheer: () => 'Yay!',
        pointOf: () => ({ x: 10, y: 10 }),
        prefersReducedMotion: () => true,
        paceScale: () => 1,
        pageHidden: () => false,
        afterSpeech: () => () => {},
        whileHere: (fn) => fn,
      },
    },
    document: {
      getElementById(nodeId) {
        if (!ids.has(nodeId)) ids.set(nodeId, element('div'));
        return ids.get(nodeId);
      },
      createElement: (tag) => element(tag),
      querySelectorAll(sel) {
        return String(sel).includes('.mode-tab') ? tabs : [];
      },
    },
    setTimeout: (fn) => schedule('timeout', fn),
    clearTimeout: cancel,
    setInterval: (fn) => schedule('interval', fn),
    clearInterval: cancel,
  };
  context.Math.random = random;
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../games', id + '.js'), 'utf8'),
    context,
  );
  const tap = (node) => node.tap({ stopPropagation() {}, detail: 1, clientX: 10, clientY: 10 });
  const runNext = (kind) => {
    const timer = pending.find((item) => item.kind === kind);
    if (!timer) return false;
    pending.splice(pending.indexOf(timer), 1);
    timer.fn();
    return true;
  };
  return {
    game: context.window.Lawson.games[id],
    badges,
    ids,
    tabs,
    tap,
    runNext,
  };
}

function element(tag) {
  const children = [];
  const classes = new Set();
  const node = {
    tagName: String(tag || 'div').toUpperCase(),
    children,
    dataset: {},
    style: {},
    textContent: '',
    parentNode: null,
    clientWidth: 400,
    classList: {
      add: (...names) => names.forEach((name) => name && classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      toggle(name, force) {
        const on = force === undefined ? !classes.has(name) : !!force;
        if (on) classes.add(name);
        else classes.delete(name);
        return on;
      },
      contains: (name) => classes.has(name),
    },
    set className(value) {
      classes.clear();
      String(value).split(/\s+/).forEach((name) => name && classes.add(name));
    },
    get className() { return [...classes].join(' '); },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    getAttribute(name) { return this.attrs[name] ?? null; },
    attrs: {},
    appendChild(child) {
      child.parentNode = this;
      children.push(child);
      return child;
    },
    set innerHTML(value) {
      children.length = 0;
      const html = String(value);
      const found = html.matchAll(/class="([^"]+)"/g);
      for (const match of found) {
        const child = element('div');
        child.className = match[1];
        child.parentNode = this;
        children.push(child);
      }
    },
    querySelector(sel) {
      const name = String(sel).replace(/^\./, '');
      return children.find((child) => child.classList.contains(name)) || null;
    },
    querySelectorAll(sel) {
      const glyph = /data-glyph="([^"]*)"/.exec(sel);
      return children.filter((child) => {
        if (!child.classList.contains('balloon') && !child.classList.contains('whack-critter')) return false;
        if (String(sel).includes('balloon') && !child.classList.contains('balloon')) return false;
        if (glyph && child.dataset.glyph !== glyph[1]) return false;
        return true;
      });
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 80, height: 80, right: 80, bottom: 80 }),
    remove() {
      if (!this.parentNode) return;
      const index = this.parentNode.children.indexOf(this);
      if (index >= 0) this.parentNode.children.splice(index, 1);
      this.parentNode = null;
    },
  };
  return node;
}

function scoreOf(play, id) {
  return play.badges[id + 'ScoreVal'];
}

function playPop() {
  const play = boot('pop');
  play.game.start();
  assert.equal(scoreOf(play, 'pop'), 0, 'pop starts at 0');
  const area = play.ids.get('popArea');
  const balloons = () => area.children.filter((child) => child.classList.contains('balloon'));
  assert.equal(balloons().length, 3, 'free play starts with three balloons');
  const balloon = balloons()[0];
  play.tap(balloon);
  const scored = scoreOf(play, 'pop');
  assert.ok(scored === 1 || scored === 3, 'a balloon scores one, or three when it is a rainbow');
  play.tap(balloon);
  assert.equal(scoreOf(play, 'pop'), scored, 'the same balloon does not score twice');
  play.game.stop();
  play.game.start();
  assert.equal(scoreOf(play, 'pop'), 0, 'pop restart clears the score');

  const letters = boot('pop');
  letters.game.start();
  letters.tap(letters.tabs.find((tab) => tab.dataset.mode === 'letters'));
  assert.equal(scoreOf(letters, 'pop'), 0, 'letters mode starts at 0');
  const letterArea = letters.ids.get('popArea');
  const letterBalloons = () => letterArea.children.filter((child) => child.classList.contains('balloon'));
  let decoy = null;
  for (let i = 0; i < 12 && !decoy; i++) {
    decoy = letterBalloons().find((balloon) => !balloon.getAttribute('aria-label').includes(', next'));
    if (!decoy) assert.equal(letters.runNext('interval'), true, 'another balloon can float in');
  }
  assert.ok(decoy, 'a letter that is not the goal floats in');
  letters.tap(decoy);
  assert.equal(scoreOf(letters, 'pop'), 0, 'the wrong letter does not score');
  const goal = letterBalloons().find((balloon) => balloon.getAttribute('aria-label').includes(', next'));
  letters.tap(goal);
  assert.equal(scoreOf(letters, 'pop'), 1, 'the named letter scores one');
  letters.game.stop();
}

function playWhack() {
  const play = boot('whack');
  play.game.start();
  assert.equal(scoreOf(play, 'whack'), 0, 'whack starts at 0');
  const grid = play.ids.get('whackGrid');
  const holes = () => grid.children.slice();
  assert.equal(holes().length, 6, 'whack has six holes');
  holes().forEach((hole) => play.tap(hole));
  assert.equal(scoreOf(play, 'whack'), 0, 'an empty hole does not score');
  assert.equal(play.runNext('timeout'), true, 'the first critter comes up');
  const up = holes().find((hole) => !hole.getAttribute('aria-label').endsWith('empty'));
  assert.ok(up, 'a critter is up');
  play.tap(up);
  const scored = scoreOf(play, 'whack');
  assert.ok(scored === 1 || scored === 3, 'a critter scores one, or three when it is gold');
  play.tap(up);
  assert.equal(scoreOf(play, 'whack'), scored, 'the same critter does not score twice');
  play.game.stop();
  play.game.start();
  assert.equal(scoreOf(play, 'whack'), 0, 'whack restart clears the score');

  const letters = boot('whack');
  letters.game.start();
  letters.tap(letters.tabs.find((tab) => tab.dataset.mode === 'letters'));
  assert.equal(scoreOf(letters, 'whack'), 0, 'letters mode starts at 0');
  const letterGrid = letters.ids.get('whackGrid');
  const letterHoles = () => letterGrid.children.slice();
  let decoy = null;
  for (let i = 0; i < 12 && !decoy; i++) {
    decoy = letterHoles().find((hole) => {
      const label = hole.getAttribute('aria-label');
      return !label.endsWith('empty') && !label.includes(', next');
    });
    if (!decoy) assert.equal(letters.runNext('timeout'), true, 'another critter can pop up');
  }
  assert.ok(decoy, 'a letter that is not the goal pops up');
  letters.tap(decoy);
  assert.equal(scoreOf(letters, 'whack'), 0, 'the wrong letter does not score');
  const goal = letterHoles().find((hole) => hole.getAttribute('aria-label').includes(', next'));
  letters.tap(goal);
  assert.equal(scoreOf(letters, 'whack'), 1, 'the named letter scores one');
  letters.game.stop();
}

playPop();
playWhack();
console.log('PASS: arcade score — pop and whack miss, score, and restart');
