// Picture rounds: balloons, blocks, boats, hats, kites, mail, picnic,
// shadows, sky, socks, and zoo. A wrong picture does not raise the
// score, the right picture scores one, tapping it again does not,
// and starting again clears it.
//
// Run: node tests/picture-score.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PICTURES = [
  'balloons', 'blocks', 'boats', 'hats', 'kites', 'mail',
  'picnic', 'shadows', 'sky', 'socks', 'zoo',
];

function element(tag) {
  const children = [];
  const attrs = {};
  const classes = new Set();
  let text = '';
  return {
    tagName: String(tag || 'div').toUpperCase(),
    children, attrs, style: { setProperty() {} }, dataset: {},
    get textContent() { return text; },
    set textContent(value) { text = value == null ? '' : String(value); },
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    setAttribute(name, value) { attrs[name] = String(value); },
    getAttribute(name) { return attrs[name] ?? null; },
    appendChild(child) { children.push(child); return child; },
    set innerHTML(_value) { children.length = 0; },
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
      nameClue() {},
      onTap(node, fn) {
        node.tap = fn;
        if (node.tagName === 'BUTTON') choices.push(node);
      },
      getHighScore: () => 20,
      bumpHighScore() {},
      bumpBadge(badgeId, value) { badges[badgeId] = value; },
      celebrateNewHigh() {},
      happySound() {}, buzzSound() {}, beep() {}, sparkleAt() {},
      say() {}, sayPrompt() {}, cheer: () => 'Yay!',
      pointOf: () => ({ x: 0, y: 0 }),
      afterSpeech: () => () => {},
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
  };
  context.Math.random = random;
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../games', id + '.js'), 'utf8'),
    context,
  );
  return { game: context.window.Lawson.games[id], badges, choices };
}

function play(id) {
  const badge = id + 'ScoreVal';
  const tap = (node) => node.tap({ stopPropagation() {}, detail: 1, clientX: 10, clientY: 10 });
  const probe = boot(id);
  probe.game.start();
  assert.equal(probe.badges[badge], 0, `${id} starts at 0`);
  assert.ok(probe.choices.length >= 2, `${id} deals at least two pictures`);
  let hit = -1;
  probe.choices.forEach((node, index) => {
    if (hit >= 0) return;
    const before = probe.badges[badge];
    tap(node);
    const after = probe.badges[badge];
    if (after === before + 1) hit = index;
    else assert.ok(after <= before, `${id} picture ${index} is not a win`);
  });
  assert.equal(hit >= 0, true, `${id} has a picture that scores`);
  assert.equal(probe.badges[badge], 1, `${id} scores one for the right picture`);
  tap(probe.choices[hit]);
  assert.equal(probe.badges[badge], 1, `${id} does not score the same picture twice`);
  probe.game.stop();

  const again = boot(id);
  again.game.start();
  const miss = hit === 0 ? 1 : 0;
  tap(again.choices[miss]);
  assert.ok(again.badges[badge] <= 0, `${id} miss does not raise the score`);
  tap(again.choices[hit]);
  assert.equal(again.badges[badge], 1, `${id} still scores after a miss`);
  again.game.stop();

  const restarted = boot(id);
  restarted.game.start();
  assert.equal(restarted.badges[badge], 0, `${id} restart clears the score`);
  restarted.game.stop();
}

for (const id of PICTURES) play(id);
console.log('PASS: picture score — a miss does not win, the right picture scores once, restart clears');
