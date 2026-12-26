// Pattern wrong-answer pacing; no browser required.
// The opening names the pictures ("red, blue.") and only then asks
// "What comes next?". A fast wrong tap cancels that question, says
// "Try again!", and asks again once the nag has been heard. stop()
// cancels the waiter. The first round is two pictures.
//
// Run: node tests/pattern.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../games/pattern.js'), 'utf8');

// ---- virtual clock ----
const clock = { now: 0, timers: new Map(), nextId: 0 };
const flush = () => new Promise(r => setImmediate(r));
function vSetTimeout(fn, ms) {
  const id = ++clock.nextId;
  clock.timers.set(id, { at: clock.now + (ms || 0), fn });
  return id;
}
function vClearTimeout(id) { clock.timers.delete(id); }
async function runUntil(t) {
  for (;;) {
    let next = null;
    for (const [id, tm] of clock.timers) if (tm.at <= t && (!next || tm.at < next.tm.at)) next = { id, tm };
    if (!next) break;
    clock.timers.delete(next.id);
    clock.now = next.tm.at;
    next.tm.fn();
    await flush();
  }
  clock.now = t;
  await flush();
}

// ---- tiny DOM ----
const ids = {};
function el(tag, id) {
  const node = {
    tagName: (tag || 'div').toUpperCase(),
    id: id || '',
    style: {},
    children: [],
    textContent: '',
    attrs: {},
    _classes: new Set(),
    handlers: [],
    classList: {
      add(c) { node._classes.add(c); },
      remove(c) { node._classes.delete(c); },
      toggle(c, on) {
        const force = on !== undefined ? !!on : !node._classes.has(c);
        if (force) node._classes.add(c); else node._classes.delete(c);
        return force;
      },
      contains(c) { return node._classes.has(c); },
    },
    set className(v) { node._classes = new Set(String(v).split(/\s+/).filter(Boolean)); },
    get className() { return [...node._classes].join(' '); },
    setAttribute(k, v) { node.attrs[k] = String(v); },
    appendChild(c) { node.children.push(c); return c; },
    set innerHTML(_) { node.children = []; },
    get innerHTML() { return ''; },
  };
  if (id) ids[id] = node;
  return node;
}
ids.patternSeq = el('div', 'patternSeq');
ids.patternChoices = el('div', 'patternChoices');
ids.patternScoreVal = el('span', 'patternScoreVal');
ids.patternBestVal = el('span', 'patternBestVal');
const document = {
  getElementById: (id) => ids[id] || null,
  createElement: (tag) => el(tag),
};

// ---- Lawson stub ----
const spoken = [];
let inFlight = null;
let lastSaid = Promise.resolve();
function speak(text) {
  lastSaid = new Promise((resolve) => {
    if (inFlight) inFlight.resolve();
    const entry = { text, done: false, resolve: () => { entry.done = true; resolve(); } };
    inFlight = entry;
    spoken.push(entry);
  });
  return lastSaid;
}
const L = {
  games: {},
  say: (text) => speak(text),
  sayPrompt: (text) => speak(text),
  speechDone: () => lastSaid,
  afterSpeech: (fn, opts) => {
    const { beatMs = 500, minMs = 1200, maxMs = 6000 } = opts || {};
    const started = clock.now;
    let done = false;
    const elapsed = () => clock.now - started;
    const ceiling = () => fire(true);
    let timer = vSetTimeout(ceiling, maxMs);
    function idle() { const line = lastSaid; return line.then(() => (lastSaid === line ? undefined : idle())); }
    function fire(force) {
      if (done) return;
      if (!force && inFlight && !inFlight.done) {
        vClearTimeout(timer);
        timer = vSetTimeout(ceiling, Math.max(0, maxMs - elapsed()));
        idle().then(() => {
          if (done) return;
          vClearTimeout(timer);
          timer = vSetTimeout(fire, Math.min(beatMs, Math.max(0, maxMs - elapsed())));
        });
        return;
      }
      done = true; vClearTimeout(timer); fn();
    }
    idle().then(() => {
      if (done) return;
      vClearTimeout(timer);
      timer = vSetTimeout(fire, Math.max(beatMs, minMs - elapsed()));
    });
    return () => { done = true; vClearTimeout(timer); };
  },
  onTap: (node, fn) => { node.handlers.push(fn); },
  shuffled: (arr) => arr.slice(),
  beep() {}, haptic() {}, happySound() {}, buzzSound() {}, sparkleAt() {},
  cheer: () => 'Yay!',
  bumpBadge() {},
  getHighScore: () => 0,
  bumpHighScore() {},
  earnSticker() {},
  celebrateNewHigh() {},
  pointOf: () => ({ x: 0, y: 0 }),
};
vm.runInNewContext(source, {
  window: { Lawson: L }, document, Math,
  setTimeout: vSetTimeout, clearTimeout: vClearTimeout,
  Date: { now: () => clock.now },
});
const pattern = L.games.pattern;
const lastLine = () => spoken.at(-1);
const texts = () => spoken.map((s) => s.text);
const finishLine = async (entry) => { entry.resolve(); await flush(); };

function patternAnswer() {
  const shown = ids.patternSeq.children.filter((c) => !c._classes.has('pattern-cell--q'));
  const emojis = shown.map((c) => c.textContent);
  return emojis.length % 2 === 0 ? emojis[0] : emojis[1];
}

function tapWrong() {
  const answer = patternAnswer();
  const btn = ids.patternChoices.children.find((b) => b.textContent !== answer);
  assert.ok(btn, 'a wrong choice should exist');
  btn.handlers.forEach((fn) => fn({ stopPropagation() {} }));
}

(async () => {
  pattern.start();
  const shown = ids.patternSeq.children.filter((c) => !c._classes.has('pattern-cell--q'));
  assert.equal(shown.length, 2, 'the first pattern is two pictures');
  assert.equal(lastLine().text, shown.map((c) => c.attrs['aria-label']).join(', ') + '.', 'the pictures are named before the question');
  const mystery = ids.patternSeq.children.find((c) => c.classList.contains('pattern-cell--q'));
  assert.equal(mystery.attrs['aria-label'], 'What comes next?');
  for (const cell of ids.patternSeq.children.filter((c) => c !== mystery)) {
    assert.ok(cell.attrs['aria-label'], 'each shown sequence cell has a name');
    const choice = ids.patternChoices.children.find((b) => b.textContent === cell.textContent);
    if (choice) assert.equal(cell.attrs['aria-label'], choice.attrs['aria-label'], 'sequence and choice names match');
  }

  // Fast wrong tap, before the 380 ms opening prompt.
  await runUntil(200);
  tapWrong();
  const nag = lastLine();
  assert.equal(nag.text, 'Try again!');
  await runUntil(379);
  assert.equal(lastLine().text, 'Try again!', 'held past the old same-tick window');
  await runUntil(500);
  assert.equal(lastLine().text, 'Try again!', 'old 380 ms prompt timer did not cut the nag');
  assert.equal(texts().filter((t) => t === 'What comes next?').length, 0);
  await finishLine(nag);
  // afterSpeech: elapsed 300 ms, wait max(150, 380 − 300) = 150
  await runUntil(clock.now + 149);
  assert.equal(lastLine().text, 'Try again!', 'still waiting the beat');
  await runUntil(clock.now + 1);
  assert.equal(lastLine().text, 'What comes next?', 'question asked one beat after the nag ended');
  await finishLine(lastLine());

  pattern.stop();
  pattern.start();
  await runUntil(200);
  tapWrong();
  assert.equal(lastLine().text, 'Try again!');
  pattern.stop();
  const spokenAtStop = spoken.length;
  await runUntil(clock.now + 4000);
  assert.equal(spoken.length, spokenAtStop, 'stop() cancelled the waiter');

  pattern.start();
  const q = ids.patternSeq.children.find((c) => c.classList.contains('pattern-cell--q'));
  const answer = patternAnswer();
  const correct = ids.patternChoices.children.find((b) => b.textContent === answer);
  correct.handlers.forEach((fn) => fn({ stopPropagation() {} }));
  assert.equal(q.textContent, answer, 'the answer emoji fills the mystery cell');
  assert.ok(q.classList.contains('pattern-cell--found'));
  assert.equal(correct.attrs['aria-label'], `${q.attrs['aria-label']}, correct`, 'winning choice names its correct state during the cheer');
  assert.equal(lastLine().text, `Yay! ${q.attrs['aria-label']}!`, 'the filled cell matches the spoken answer');
  pattern.stop();

  const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
  assert.match(css, /#patternGame \.pattern-choice:active/);
  assert.match(css, /#patternGame \.pattern-choices/);
  assert.match(css, /#patternGame \.badge/);
  assert.match(css, /font-variant-numeric: tabular-nums/);
  assert.match(css, /scale\(0\.96\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /#patternGame \.pattern-choice \{\n    width: 168px;/);
  assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);

  console.log('PASS: pattern sequence names match choices; mystery asks the prompt and names the revealed answer');
  console.log('PASS: pattern pacing — Try again! held past the old 380 ms prompt; question one beat after it ends; stop() cancels');
  console.log('PASS: pattern — press, framed choices, tabular scores, and iPad mini landscape fit');
})().catch((e) => { console.error(e); process.exit(1); });
