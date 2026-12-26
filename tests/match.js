// Match's example picture used to set role="img" before onTap(). That
// skips makeTappableAccessible — it will not overwrite an existing role —
// so the one control that re-hears the prompt was tappable but not a
// keyboard button. The example is now a <button> named like the prompt.
//
// Run: node tests/match.js            (static scan of every game + Match playthrough)
//      node tests/match.js --self-test (checks the role=img-then-onTap checker)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// role="img" on a picture is fine. It is a bug only when that same
// element is then passed to onTap(), because onTap will not replace an
// existing role and the picture stays off the keyboard.
const ROLE_IMG = /(\w+)\.setAttribute\(\s*["']role["']\s*,\s*["']img["']\s*\)/;

function check(file, src) {
  const problems = [];
  const lines = src.split('\n');
  lines.forEach((line, i) => {
    const named = line.match(ROLE_IMG);
    if (!named) return;
    const nearby = lines.slice(Math.max(0, i - 6), i + 12).join('\n');
    if (new RegExp('L\\.onTap\\(\\s*' + named[1] + '\\b').test(nearby)) {
      problems.push(`${file}: role=img then onTap skips the button upgrade — use a <button> (or let onTap assign role=button)`);
    }
  });
  return problems;
}

function selfTest() {
  assert.equal(check('fixture.js', 'el.setAttribute("role", "img");\nL.onTap(el, fn);').length, 1);
  assert.match(check('fixture.js', 'el.setAttribute("role", "img");\nL.onTap(el, fn);')[0], /role=img then onTap/);
  assert.equal(check('fixture.js', 'const el = document.createElement("button");\nL.onTap(el, fn);').length, 0);
  assert.equal(check('fixture.js', 'el.setAttribute("role", "img");\n// decorative, never tappable').length, 0);
  assert.equal(check('fixture.js', 'chip.setAttribute("role", "img");\nL.onTap(animal, fn);').length, 0, 'a picture and a different tap target in one file are fine');
  console.log('PASS: match lint self-test');
}

function playthrough() {
  const source = fs.readFileSync(path.join(__dirname, '../games/match.js'), 'utf8');
  const said = [];
  const nodes = {};
  function el(tag, id) {
    const attrs = {};
    const node = {
      tagName: String(tag).toUpperCase(),
      id: id || '',
      className: '',
      textContent: '',
      innerHTML: '',
      children: [],
      type: '',
      attrs,
      classList: { add() {}, remove() {} },
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return attrs[k]; },
      appendChild(c) { node.children.push(c); return c; },
    };
    if (id) nodes[id] = node;
    return node;
  }
  const target = el('div', 'matchTarget');
  const prompt = el('div', 'matchPrompt');
  prompt.textContent = 'Find this!';
  const choices = el('div', 'matchChoices');
  nodes.matchScoreVal = el('span', 'matchScoreVal');
  nodes.matchBestVal = el('span', 'matchBestVal');
  const created = [];
  const context = vm.createContext({
    window: { Lawson: null },
    document: {
      getElementById: (id) => nodes[id] || null,
      createElement: (tag) => {
        const node = el(tag);
        created.push(node);
        return node;
      },
    },
    setTimeout: () => 1,
    clearTimeout() {},
    console,
  });
  context.window.Lawson = {
    games: {},
    getHighScore: () => 0,
    bumpHighScore() {},
    bumpBadge() {},
    cheer: () => 'Yay!',
    happySound() {},
    buzzSound() {},
    sparkleAt() {},
    pointOf: () => ({ x: 0, y: 0 }),
    earnSticker() {},
    boboCheer() {},
    say: (t) => said.push(t),
    sayPrompt: (t) => said.push(t),
    afterSpeech: () => () => {},
    onTap(node, fn) { node._tap = fn; },
    onTapOnce(node, fn) { node._tap = fn; },
  };
  vm.runInContext(source, context);
  const game = context.window.Lawson.games.match;
  assert.ok(game && game.start, 'Match registered');
  game.start();

  const example = target.children[0];
  assert.ok(example, 'example picture was built');
  assert.equal(example.tagName, 'BUTTON', 'example is a real button, not a role=img div');
  assert.equal(example.type, 'button');
  assert.match(example.getAttribute('aria-label') || '', /^Find the \w/, 'example is named like the prompt');
  assert.ok(!example.getAttribute('role') || example.getAttribute('role') === 'button',
    'example does not keep role=img (that skipped the keyboard upgrade)');
  assert.equal(typeof example._tap, 'function', 'example is tappable');

  const opening = said.slice();
  assert.ok(opening.some((t) => /^Find the /.test(t)), 'opening prompt is spoken');
  assert.equal(prompt.textContent, opening.find((t) => /^Find the /.test(t)), 'visible banner matches the opening spoken prompt');
  assert.equal(prompt.textContent, example.getAttribute('aria-label'), 'visible banner and example accessible name match');
  said.length = 0;
  example._tap();
  assert.equal(said.length, 1, 'activating the example re-hears one prompt');
  assert.match(said[0], /^Find the /);
  assert.equal(said[0], example.getAttribute('aria-label'), 'spoken line and accessible name match');

  const choiceBtns = choices.children;
  assert.equal(choiceBtns.length, 3, 'three choices');
  choiceBtns.forEach((c) => {
    assert.equal(c.tagName, 'BUTTON');
    assert.ok(c.getAttribute('aria-label'), 'each choice is named');
  });

  const answerName = example.getAttribute('aria-label').replace(/^Find the /, '');
  const winner = choiceBtns.find(btn => btn.getAttribute('aria-label') === answerName);
  winner._tap({});
  assert.equal(winner.getAttribute('aria-label'), `${answerName}, correct`, 'winning choice names its correct state during the cheer');

  const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
  const gameSrc = fs.readFileSync(path.join(__dirname, '../games/match.js'), 'utf8');
  assert.match(gameSrc, /clearWrong/);
  assert.match(css, /#matchGame \.match-choice:active/);
  assert.match(css, /#matchGame \.match-choices/);
  assert.match(css, /#matchGame \.badge/);
  assert.match(css, /font-variant-numeric: tabular-nums/);
  assert.match(css, /scale\(0\.96\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /#matchGame \.match-choice \{\n    width: 176px;/);
  assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);

  console.log('PASS: match — example is a named button that re-hears the prompt; correct choice is named');
  console.log('PASS: match — leftover wrong timer cleared; press and iPad mini fit');
}

if (require.main === module) {
  if (process.argv.includes('--self-test')) { selfTest(); process.exit(0); }
  const dir = process.env.GAMES_DIR || path.join(__dirname, '../games');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
  const problems = files.flatMap((file) => check(file, fs.readFileSync(path.join(dir, file), 'utf8')));
  if (problems.length) {
    console.error('FAIL: keyboard upgrade:\n' + problems.join('\n'));
    process.exit(1);
  }
  playthrough();
  console.log(`PASS: match lint — no role=img then onTap, in ${files.length} games`);
}
module.exports = { check };
