// Doodle tool pickers expose their selected state, and stamp mode ending
// is spoken. No browser required.
//
// Coloring's swatches already set aria-pressed. Doodle's brushes, sizes
// and Stamp only flipped a CSS class, and the 8-second stamp window
// returned to paint silently — a keyboard / screen-reader pass (and the
// caption) could not tell which tool was on.
//
// Run: node tests/doodle.js              (static scan + playthrough)
//      node tests/doodle.js --self-test  (checks the checker on fixtures)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const DOODLE = process.env.DOODLE_SRC || path.join(__dirname, '../games/doodle.js');

// ---- static scan -------------------------------------------------------
// Reports Doodle source that never marks a picker pressed, or that
// auto-returns from Stamp without saying "Draw!".
function check(src) {
  const problems = [];
  const pressed = src.includes('aria-pressed');
  const marksStamp = /markChoice\s*\(\s*btn\b/.test(src) || /stampBtn[\s\S]{0,80}aria-pressed/.test(src);
  const marksBrush = /doodle-brush[\s\S]{0,400}aria-pressed/.test(src) || /markChoice\s*\(\s*sw\b/.test(src);
  const marksSize = /doodle-size[\s\S]{0,400}aria-pressed/.test(src) || /markChoice\s*\(\s*sw\b/.test(src);
  if (!pressed || !marksBrush || !marksSize || !marksStamp) {
    problems.push('doodle pickers never set aria-pressed (brushes, sizes, Stamp)');
  }
  // The 8 s stamp window must speak Draw! in its own callback — a
  // toggleStamp that only talks on the tap is the leftover.
  const timeout = src.match(/stampTimeout\s*=\s*setTimeout\(\s*\(\)\s*=>\s*\{([\s\S]*?)\}\s*,\s*8000\s*\)/);
  if (!timeout) {
    problems.push('stamp window has no 8s timeout');
  } else if (!/L\.say\(\s*["']Draw!["']\s*\)/.test(timeout[1])) {
    problems.push('stamp timeout returns to paint without saying Draw!');
  }
  return problems;
}

function selfTest() {
  const good = [
    'function markChoice(el, on) { el.setAttribute("aria-label", "x"); el.setAttribute("aria-pressed", String(on)); }',
    'sw.className = "doodle-brush"; markChoice(sw, true);',
    'sw.className = "doodle-size"; markChoice(sw, true);',
    'markChoice(btn, stamping);',
    'stampTimeout = setTimeout(() => { mode = "paint"; L.say("Draw!"); }, 8000);',
  ].join('\n');
  assert.deepEqual(check(good), [], 'good doodle is quiet');

  const noPressed = 'stampTimeout = setTimeout(() => { L.say("Draw!"); }, 8000);';
  assert.match(check(noPressed)[0], /aria-pressed/);

  const silent = [
    'el.setAttribute("aria-pressed", "true");',
    'markChoice(sw, true); markChoice(btn, false);',
    'stampTimeout = setTimeout(() => { mode = "paint"; btn.classList.remove("active"); }, 8000);',
  ].join('\n');
  assert.match(check(silent).join('\n'), /without saying Draw/);

  const noWindow = 'el.setAttribute("aria-pressed", "true"); markChoice(sw, true); markChoice(btn, false);';
  assert.match(check(noWindow).join('\n'), /no 8s timeout/);
  console.log('PASS: doodle lint self-test');
}

// ---- virtual clock + DOM stub -----------------------------------------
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

function el(tag) {
  const node = {
    tagName: (tag || 'DIV').toUpperCase(),
    id: '',
    className: '',
    style: {},
    children: [],
    attrs: {},
    dataset: {},
    textContent: '',
    disabled: false,
    handlers: [],
    listeners: {},
    _classes: new Set(),
    classList: {
      add: c => node._classes.add(c),
      remove: c => node._classes.delete(c),
      toggle: (c, on) => { if (on === undefined) { node._classes.has(c) ? node._classes.delete(c) : node._classes.add(c); } else if (on) node._classes.add(c); else node._classes.delete(c); },
      contains: c => node._classes.has(c),
    },
    set innerHTML(_) { node.children = []; node.textContent = _; },
    appendChild: c => { node.children.push(c); return c; },
    setAttribute: (k, v) => { node.attrs[k] = String(v); },
    getAttribute: k => (k in node.attrs ? node.attrs[k] : null),
    querySelectorAll: sel => {
      const cls = (sel.startsWith('.') ? sel.slice(1) : sel);
      return node.children.filter(c =>
        c.className === cls || (c.className && c.className.split(/\s+/).includes(cls)) ||
        (sel === 'button' && c.tagName === 'BUTTON')
      );
    },
    addEventListener: (type, fn) => { (node.listeners[type] || (node.listeners[type] = [])).push(fn); },
    removeEventListener: (type, fn) => {
      const list = node.listeners[type];
      if (!list) return;
      node.listeners[type] = list.filter(f => f !== fn);
    },
    rectReads: 0,
    getBoundingClientRect: () => { node.rectReads += 1; return { left: 0, top: 0, width: 300, height: 300 }; },
    getContext: () => ({
      scale() {}, drawImage() {}, clearRect() {}, getImageData: () => ({}), putImageData() {},
      beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() { node.strokeCount = (node.strokeCount || 0) + 1; }, save() {}, restore() {},
      fillText() {}, createLinearGradient: () => ({ addColorStop() {} }),
      lineCap: '', lineJoin: '', fillStyle: '', strokeStyle: '', lineWidth: 0, font: '',
      textAlign: '', textBaseline: '', globalCompositeOperation: 'source-over',
    }),
    width: 300,
    height: 300,
  };
  return node;
}

function loadDoodle(src, opts) {
  clock.now = 0;
  clock.timers.clear();
  clock.nextId = 0;
  const spoken = [];
  const frames = [];
  const canvas = el('canvas');
  canvas.id = 'doodleCanvas';
  const brushes = el('div');
  brushes.id = 'doodleBrushes';
  const sizes = el('div');
  sizes.id = 'doodleSizes';
  const stamp = el('button');
  stamp.id = 'doodleStamp';
  stamp.textContent = 'Stamp';
  const undo = el('button');
  undo.id = 'doodleUndo';
  const save = el('button');
  save.id = 'doodleSave';
  const clear = el('button');
  clear.id = 'doodleClear';
  const ids = {
    doodleCanvas: canvas,
    doodleBrushes: brushes,
    doodleSizes: sizes,
    doodleStamp: stamp,
    doodleUndo: undo,
    doodleSave: save,
    doodleClear: clear,
    doodleHint: el('p'),
  };
  const L = {
    games: {},
    say: (text) => { spoken.push(String(text)); },
    onTap: (node, fn) => { if (node) node.handlers.push(fn); },
    onTapOnce: (node, fn) => { if (node && !node.__lawsonTap) { node.__lawsonTap = true; node.handlers.push(fn); } },
    beep() {}, happySound() {},
    earnSticker() {},
  };
  const winListeners = {};
  const win = {
    Lawson: L,
    devicePixelRatio: (opts && opts.dpr) || 1,
    addEventListener(type, fn) { (winListeners[type] || (winListeners[type] = [])).push(fn); },
    removeEventListener(type, fn) {
      const list = winListeners[type];
      if (!list) return;
      winListeners[type] = list.filter((f) => f !== fn);
    },
  };
  vm.runInNewContext(src, {
    window: win, document: {
      getElementById: id => ids[id] || null,
      createElement: tag => el(tag),
    },
    Math, Date: { now: () => clock.now },
    setTimeout: vSetTimeout, clearTimeout: vClearTimeout,
    requestAnimationFrame(fn) { frames.push(fn); return frames.length; },
    cancelAnimationFrame() {},
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
  });
  return { L, spoken, ids, frames, winListeners, tap: (node) => node.handlers.forEach(fn => fn({ stopPropagation() {} })) };
}

function pressedOf(row) {
  return row.children.map(c => [c.getAttribute('aria-label') || c.dataset.name, c.getAttribute('aria-pressed'), c.classList.contains('active')]);
}

async function playthrough() {
  const src = fs.readFileSync(DOODLE, 'utf8');
  const { L, spoken, ids, frames, winListeners, tap } = loadDoodle(src);
  L.games.doodle.start();

  assert.equal(ids.doodleClear.getAttribute('aria-label'), 'Clear doodle');
  assert.equal(ids.doodleUndo.getAttribute('aria-label'), 'Undo');
  assert.equal(ids.doodleSave.getAttribute('aria-label'), 'Save doodle');

  const brushes = pressedOf(ids.doodleBrushes);
  assert.ok(brushes.length >= 3, 'brushes rendered');
  assert.deepEqual(brushes.find(b => b[0] === 'Rainbow'), ['Rainbow', 'true', true], 'Rainbow starts pressed');
  assert.ok(brushes.filter(b => b[1] === 'true').length === 1, 'exactly one brush pressed');
  assert.ok(brushes.every(b => b[1] === 'true' || b[1] === 'false'), 'every brush has aria-pressed');

  const sizes = pressedOf(ids.doodleSizes);
  assert.deepEqual(sizes.find(s => s[0] === 'Medium'), ['Medium', 'true', true], 'Medium starts pressed');
  assert.ok(sizes.filter(s => s[1] === 'true').length === 1, 'exactly one size pressed');

  assert.equal(ids.doodleStamp.getAttribute('aria-pressed'), 'false', 'Stamp starts unpressed');
  assert.equal(ids.doodleStamp.getAttribute('aria-label'), 'Stamp', 'Stamp starts named for its next action');
  assert.equal(ids.doodleBrushes.getAttribute('aria-label'), 'Brush');
  assert.equal(ids.doodleSizes.getAttribute('aria-label'), 'Brush size');

  const blue = ids.doodleBrushes.children.find(c => c.dataset.name === 'Blue' || c.getAttribute('aria-label') === 'Blue');
  tap(blue);
  assert.equal(blue.getAttribute('aria-pressed'), 'true');
  assert.equal(ids.doodleBrushes.children.find(c => c.getAttribute('aria-label') === 'Rainbow').getAttribute('aria-pressed'), 'false');
  assert.equal(spoken.at(-1), 'Blue');

  const small = ids.doodleSizes.children.find(c => c.getAttribute('aria-label') === 'Small');
  tap(small);
  assert.equal(small.getAttribute('aria-pressed'), 'true');
  assert.equal(ids.doodleSizes.children.find(c => c.getAttribute('aria-label') === 'Medium').getAttribute('aria-pressed'), 'false');
  assert.equal(spoken.at(-1), 'Small');

  tap(ids.doodleStamp);
  assert.equal(ids.doodleStamp.getAttribute('aria-pressed'), 'true', 'Stamp tap presses it');
  assert.equal(ids.doodleStamp.getAttribute('aria-label'), 'Stop stamp', 'Stamp tap names the stop action');
  assert.ok(ids.doodleStamp.classList.contains('active'));
  assert.equal(spoken.at(-1), 'Stamp!');

  await runUntil(7999);
  assert.equal(spoken.at(-1), 'Stamp!', 'stamp window still on before 8s');
  assert.equal(ids.doodleStamp.getAttribute('aria-pressed'), 'true');

  await runUntil(8000);
  assert.equal(spoken.at(-1), 'Draw!', 'stamp timeout says Draw!');
  assert.equal(ids.doodleStamp.getAttribute('aria-pressed'), 'false', 'stamp timeout unpresses');
  assert.equal(ids.doodleStamp.getAttribute('aria-label'), 'Stamp', 'stamp timeout restores the Stamp name');
  assert.ok(!ids.doodleStamp.classList.contains('active'));

  tap(ids.doodleStamp);
  assert.equal(spoken.at(-1), 'Stamp!');
  tap(ids.doodleStamp);
  assert.equal(ids.doodleStamp.getAttribute('aria-pressed'), 'false', 'second tap unpresses Stamp');
  assert.equal(ids.doodleStamp.getAttribute('aria-label'), 'Stamp', 'second tap restores the Stamp name');
  assert.equal(spoken.at(-1), 'Draw!');
  tap(ids.doodleStamp);
  L.games.doodle.stop();
  const afterStop = spoken.length;
  await runUntil(clock.now + 8000);
  assert.equal(spoken.length, afterStop, 'stop() cancels a pending Draw!');

  const canvas = ids.doodleCanvas;
  L.games.doodle.start();
  assert.equal(ids.doodleHint.hidden, false, 'the drawing hint shows when the page opens');
  L.games.doodle.start();
  assert.equal(canvas.listeners.pointerdown.length, 1, 'a second start does not stack strokes');
  assert.equal(ids.doodleHint.hidden, false, 'starting again shows the hint');
  const down = canvas.listeners.pointerdown[0];
  const move = canvas.listeners.pointermove[0];
  const cancel = canvas.listeners.pointercancel[0];
  const ptr = (x) => ({ button: 0, pointerId: 1, clientX: x, clientY: 20, preventDefault() {} });
  down(ptr(10));
  assert.equal(ids.doodleHint.hidden, true, 'the first stroke hides the hint');
  move(ptr(40));
  assert.equal(frames.length, 1, 'a drag draws once per frame');
  frames.pop()();
  const drawn = canvas.strokeCount;
  assert.ok(drawn > 0, 'the frame paints the drag');
  cancel();
  move(ptr(80));
  assert.equal(canvas.strokeCount, drawn, 'pointercancel ends the stroke');

  canvas.rectReads = 0;
  const points = [12, 30, 48, 66].map((x) => ptr(x));
  down(points[0]);
  const afterDown = canvas.rectReads;
  const drag = ptr(66);
  drag.getCoalescedEvents = () => points.slice(1);
  move(drag);
  assert.equal(frames.length, 1, 'coalesced points still wait for one frame');
  frames.pop()();
  assert.equal(canvas.rectReads - afterDown, 1, 'one layout read paints every coalesced point');
  assert.ok(canvas.strokeCount > drawn, 'coalesced points are painted');

  const kept = canvas.width;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
  assert.equal(winListeners.resize.length, 1, 'a rotation is watched');
  winListeners.resize[0]();
  assert.equal(canvas.width, kept, 'a 0-size rotation does not wipe the drawing');
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 180 });
  winListeners.resize[0]();
  assert.equal(canvas.width, 200, 'a real rotation still resizes the canvas');
  assert.equal(canvas.height, 180);

  const big = loadDoodle(src, { dpr: 5 });
  big.L.games.doodle.start();
  const bigCanvas = big.ids.doodleCanvas;
  assert.ok(bigCanvas.width * bigCanvas.height > 1500000, 'the iPad-sized canvas is the large case');
  const bigDown = bigCanvas.listeners.pointerdown[0];
  for (let i = 0; i < 4; i++) bigDown(ptr(10 + i));
  const undos = () => big.spoken.filter(t => t === 'Undo!').length;
  big.tap(big.ids.doodleUndo);
  big.tap(big.ids.doodleUndo);
  big.tap(big.ids.doodleUndo);
  assert.equal(undos(), 2, 'a retina canvas keeps two undos, not five');

  console.log('PASS: doodle — pickers expose aria-pressed, stamp timeout says Draw!, stop() cancels');
}

if (require.main === module) {
  if (process.argv.includes('--self-test')) { selfTest(); process.exit(0); }
  const src = fs.readFileSync(DOODLE, 'utf8');
  const problems = check(src);
  if (problems.length) {
    console.error('FAIL: doodle lint:\n' + problems.join('\n'));
    process.exit(1);
  }
  const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
  assert.match(css, /#doodleGame \.doodle-tool:active/);
  assert.match(css, /#doodleGame \.doodle-brush:active/);
  assert.match(css, /#doodleGame \.doodle-tools/);
  assert.match(css, /#doodleGame \.doodle-brushes/);
  assert.match(css, /scale\(0\.96\)/);
  assert.match(css, /#doodleGame \.doodle-brushes \{\n    top: 92px;/);
  assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);
  playthrough().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
module.exports = { check };
