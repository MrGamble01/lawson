// Garden sun easter-egg pacing; no browser required.
// The fifth tap used to say "Sunshine!" and "Sunshine power!" in the
// same tick, so the second line cut the first off. Now the power line
// (and the bonus grows) wait on afterSpeech — floor 400 ms, beat 150 ms,
// ceiling 3 s — and stop() cancels the waiter.
//
// Run: node tests/garden.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../games/garden.js'), 'utf8');

// ---- virtual clock ----
const clock = { now: 0, timers: new Map(), nextId: 0, intervals: new Map() };
const flush = () => new Promise(r => setImmediate(r));
function vSetTimeout(fn, ms) {
  const id = ++clock.nextId;
  clock.timers.set(id, { at: clock.now + (ms || 0), fn });
  return id;
}
function vClearTimeout(id) { clock.timers.delete(id); }
function vSetInterval(fn, ms) {
  const id = ++clock.nextId;
  const step = () => { clock.intervals.set(id, vSetTimeout(() => { step(); fn(); }, ms)); };
  step();
  return id;
}
function vClearInterval(id) {
  const nested = clock.intervals.get(id);
  if (nested) vClearTimeout(nested);
  clock.intervals.delete(id);
}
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
function queryAll(root, sel) {
  const out = [];
  const walk = (n) => {
    if (!n || !n.children) return;
    for (const c of n.children) {
      if (sel.startsWith('.') && c._classes.has(sel.slice(1))) out.push(c);
      else if (sel.startsWith('#') && c.id === sel.slice(1)) out.push(c);
      else if (c.tagName && c.tagName.toLowerCase() === sel) out.push(c);
      walk(c);
    }
  };
  walk(root);
  return out;
}
function el(tag, id, cls) {
  const node = {
    tagName: (tag || 'div').toUpperCase(),
    id: id || '',
    style: { setProperty() {} },
    dataset: {},
    children: [],
    parent: null,
    _classes: new Set(String(cls || '').split(/\s+/).filter(Boolean)),
    textContent: '',
    offsetWidth: 80,
    offsetHeight: 80,
    handlers: [],
    listeners: {},
    attrs: {},
    classList: {
      add(c) { node._classes.add(c); },
      remove(c) { node._classes.delete(c); },
      toggle(c, on) {
        if (on === false || (on === undefined && node._classes.has(c))) node._classes.delete(c);
        else node._classes.add(c);
      },
      contains(c) { return node._classes.has(c); },
    },
    get className() { return [...node._classes].join(' '); },
    set className(v) { node._classes = new Set(String(v).split(/\s+/).filter(Boolean)); },
    setAttribute(n, v) {
      node.attrs[n] = v;
      if (n === 'id') { node.id = v; ids[v] = node; }
    },
    getAttribute(n) { return node.attrs[n]; },
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 80, height: 80, right: 90, bottom: 90 }),
    appendChild(c) { node.children.push(c); c.parent = node; return c; },
    querySelector(sel) { return queryAll(node, sel)[0] || null; },
    querySelectorAll(sel) { return queryAll(node, sel); },
    addEventListener(type, fn) { node.listeners[type] = fn; },
    setPointerCapture() {},
    remove() {
      if (!node.parent) return;
      node.parent.children = node.parent.children.filter((c) => c !== node);
    },
    set innerHTML(html) {
      node.children = [];
      if (!html) return;
      for (const m of html.matchAll(/<(\w+)([^>]*)>/g)) {
        const a = m[2];
        const childId = (a.match(/\bid="([^"]+)"/) || [])[1];
        const childCls = (a.match(/\bclass="([^"]+)"/) || [])[1] || '';
        const child = el(m[1], childId, childCls);
        if (childId) ids[childId] = child;
        const label = a.match(/aria-label="([^"]+)"/);
        if (label) child.setAttribute('aria-label', label[1]);
        if (/aria-hidden="true"/.test(a)) child.setAttribute('aria-hidden', 'true');
        node.appendChild(child);
      }
    },
    get innerHTML() { return ''; },
  };
  if (id) ids[id] = node;
  return node;
}

ids.gardenStage = el('div', 'gardenStage', 'garden-stage');
ids.gardenScoreVal = el('span', 'gardenScoreVal');
ids.gardenBestVal = el('span', 'gardenBestVal');
const body = el('body');
const document = {
  body,
  getElementById: (id) => ids[id] || null,
  createElement: (tag) => el(tag),
  querySelectorAll: (sel) => {
    const all = el('root');
    all.children = Object.values(ids);
    return queryAll(all, sel);
  },
};

// ---- Lawson stub ----
const spoken = [];
let inFlight = null;
let lastSaid = Promise.resolve();
const L = {
  games: {},
  say: (text) => (lastSaid = new Promise((resolve) => {
    if (inFlight) inFlight.resolve();
    const entry = { text, done: false, resolve: () => { entry.done = true; resolve(); } };
    inFlight = entry;
    spoken.push(entry);
  })),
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
  tapToUse() {},
  beep() {}, haptic() {}, happySound() {}, sparkleAt() {},
  cheer: () => 'Yay!',
  bumpBadge() {},
  getHighScore: () => 0,
  bumpHighScore() {},
  earnSticker() {},
  celebrateNewHigh() {},
  pointOf: () => ({ x: 0, y: 0 }),
};
const window = { Lawson: L };
vm.runInNewContext(source, {
  window, document, Math,
  setTimeout: vSetTimeout, clearTimeout: vClearTimeout,
  setInterval: vSetInterval, clearInterval: vClearInterval,
  Date: { now: () => clock.now },
});
const garden = L.games.garden;
const lastLine = () => spoken.at(-1);
const texts = () => spoken.map((s) => s.text);
const finishLine = async (entry) => { entry.resolve(); await flush(); };
const tapSun = () => {
  const sun = ids.gardenSun;
  assert.ok(sun && sun.handlers.length, 'sun should have a tap handler after start');
  sun.handlers.forEach((fn) => fn({}));
};

(async () => {
  garden.start();
  assert.equal(ids.gardenSun.getAttribute('aria-label'), 'Sunshine');
  const can = ids.gardenWaterCan;
  const pointer = { pointerId: 1, preventDefault() {} };
  for (const end of ['pointerup', 'pointercancel']) {
    can.listeners.pointerdown(pointer);
    assert.equal(can.getAttribute('aria-label'), 'Watering can, held');
    assert.equal(can.classList.contains('held'), false, 'drag must not pick up the can via held');
    can.listeners[end](pointer);
    assert.equal(can.getAttribute('aria-label'), 'Watering can', `${end} restores the can name`);
    assert.equal(can.classList.contains('held'), false);
  }

  // A drag preserves an existing tap-to-use pickup without duplicating its suffix.
  can.classList.add('held');
  can.setAttribute('aria-label', 'Watering can, held');
  can.setAttribute('aria-pressed', 'true');
  can.listeners.pointerdown(pointer);
  assert.equal(can.getAttribute('aria-label'), 'Watering can, held');
  can.listeners.pointerup(pointer);
  assert.equal(can.getAttribute('aria-label'), 'Watering can, held');
  assert.equal(can.classList.contains('held'), true);
  assert.equal(can.getAttribute('aria-pressed'), 'true');
  can.classList.remove('held');
  can.setAttribute('aria-label', 'Watering can');
  can.setAttribute('aria-pressed', 'false');

  const welcome = lastLine();
  assert.equal(welcome.text, 'Welcome to the garden! Tap a pot to plant a seed.');
  await finishLine(welcome);

  // Four taps: just "Sunshine!", no easter egg.
  for (let n = 1; n <= 4; n++) {
    tapSun();
    assert.equal(lastLine().text, 'Sunshine!', `tap ${n} should say Sunshine!`);
    await finishLine(lastLine());
  }
  assert.ok(!texts().includes('Sunshine power!'), 'power line stays off until the fifth tap');

  // Fifth tap: Sunshine! stays in flight past the old same-tick cut-off
  // and past the 400 ms floor; power starts one beat after it ends.
  tapSun();
  const fifth = lastLine();
  assert.equal(fifth.text, 'Sunshine!');
  assert.ok(!texts().includes('Sunshine power!'), 'power must not start in the same tick');
  await runUntil(clock.now + 550);
  assert.equal(fifth.done, false);
  assert.ok(!texts().includes('Sunshine power!'), 'power must not start while Sunshine is still held');
  const releasedAt = clock.now;
  await finishLine(fifth);
  await runUntil(releasedAt + 149);
  assert.ok(!texts().includes('Sunshine power!'), 'power waits the 150 ms beat');
  await runUntil(releasedAt + 150);
  assert.equal(lastLine().text, 'Sunshine power!', 'power starts one beat after Sunshine ends');

  // A sixth tap while power is pending cancels it and says Sunshine! again.
  garden.stop();
  spoken.length = 0;
  inFlight = null;
  lastSaid = Promise.resolve();
  garden.start();
  await finishLine(lastLine());
  for (let n = 0; n < 5; n++) {
    tapSun();
    if (n < 4) await finishLine(lastLine());
  }
  assert.equal(lastLine().text, 'Sunshine!');
  tapSun();
  assert.equal(lastLine().text, 'Sunshine!', 'sixth tap cuts in with Sunshine!');
  await runUntil(clock.now + 3000);
  assert.ok(!texts().includes('Sunshine power!'), 'cancelled waiter must not speak power');

  // stop() cancels a pending waiter.
  garden.stop();
  spoken.length = 0;
  inFlight = null;
  lastSaid = Promise.resolve();
  garden.start();
  await finishLine(lastLine());
  for (let n = 0; n < 5; n++) tapSun();
  assert.equal(lastLine().text, 'Sunshine!');
  garden.stop();
  const held = lastLine();
  await finishLine(held);
  await runUntil(clock.now + 3000);
  assert.ok(!texts().includes('Sunshine power!'), 'stop() cancels the pending power line');

  garden.start();
  const firstPot = queryAll(ids.gardenPots, '.garden-pot-wrap')[0];
  assert.ok(firstPot.classList.contains('next'), 'the first empty pot wears the ring');
  firstPot.handlers[0]({});
  assert.equal(firstPot.classList.contains('next'), false, 'planting clears the ring');
  const canNow = ids.gardenWaterCan;
  const pour = { pointerId: 1, clientX: 40, clientY: 40, preventDefault() {} };
  canNow.listeners.pointerdown(pour);
  canNow.listeners.pointermove(pour);
  const drops = () => body.children.filter((c) => c._classes.has('garden-water-drop'));
  assert.ok(drops().length > 0, 'watering leaves drops on the page');
  garden.stop();
  assert.equal(drops().length, 0, 'stop() takes the drops off the page');

  const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
  assert.match(css, /#gardenGame \.garden-tool:active/);
  assert.match(css, /#gardenGame \.garden-sun:active/);
  assert.match(css, /#gardenGame \.garden-tools/);
  assert.match(css, /#gardenGame \.badge/);
  assert.match(css, /font-variant-numeric: tabular-nums/);
  assert.match(css, /scale\(0\.96\)/);
  assert.match(css, /#gardenGame \.garden-sun \{\n    top: 88px;\n    right: 168px;/);
  assert.match(css, /\.garden-butterfly \{ top: 32%; \}/);
  assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);

  console.log('PASS: garden sun — Sunshine! is heard before Sunshine power!; a later tap or stop() cancels the waiter');
})().catch((e) => { console.error(e); process.exit(1); });
