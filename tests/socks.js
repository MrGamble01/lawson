// Socks leftover-opening and iPad mini polish; no browser required.
// A fast wrong tap cancels the 450 ms find-the-sock timer, says
// "Try again!", and asks again once the nag has been heard. stop()
// cancels leftover wrong-class and speech waiters.
//
// Run: node tests/socks.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const game = fs.readFileSync(path.join(root, "games/socks.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

assert.match(html, /id="socksGame"/);
assert.match(html, /src="games\/socks\.js"/);
assert.match(sw, /"\.\/games\/socks\.js"/);
assert.match(game, /L\.games\.socks\s*=/);
assert.match(game, /L\.afterSpeech/);
assert.match(game, /Find the /);
assert.match(game, /clearWrong/);
assert.match(game, /, correct/);
assert.match(css, /#socksGame \.sock-btn:active/);
assert.match(css, /#socksGame \.socks-line/);
assert.match(css, /#socksGame \.badge/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /#socksGame \.sock-btn \{\n    width: 168px;/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);
for (const name of ["red", "blue", "yellow", "green", "purple", "orange"]) {
  assert.ok(game.includes('name: "' + name + '"'), "names " + name);
}

const clock = { now: 0, timers: new Map(), nextId: 0 };
const flush = () => new Promise((r) => setImmediate(r));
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

const ids = {};
function el(tag, id) {
  const node = {
    tagName: (tag || "div").toUpperCase(),
    id: id || "",
    style: { setProperty() {} },
    dataset: {},
    children: [],
    textContent: "",
    attrs: {},
    _classes: new Set(),
    handlers: [],
    classList: {
      add(c) { node._classes.add(c); },
      remove(c) { node._classes.delete(c); },
      contains(c) { return node._classes.has(c); },
    },
    set className(v) { node._classes = new Set(String(v).split(/\s+/).filter(Boolean)); },
    get className() { return [...node._classes].join(" "); },
    setAttribute(k, v) { node.attrs[k] = String(v); },
    getAttribute(k) { return node.attrs[k]; },
    appendChild(c) { node.children.push(c); return c; },
    set innerHTML(_) { node.children = []; },
  };
  if (id) ids[id] = node;
  return node;
}
ids.socksPrompt = el("p", "socksPrompt");
ids.socksSample = el("div", "socksSample");
ids.socksLine = el("div", "socksLine");
ids.socksScoreVal = el("span", "socksScoreVal");
ids.socksBestVal = el("span", "socksBestVal");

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
  happySound() {}, buzzSound() {}, sparkleAt() {},
  cheer: () => "Yay!",
  bumpBadge() {},
  getHighScore: () => 0,
  bumpHighScore() {},
  boboCheer() {},
  celebrateNewHigh() {},
  pointOf: () => ({ x: 0, y: 0 }),
};
vm.runInNewContext(game, {
  window: { Lawson: L },
  document: {
    getElementById: (id) => ids[id] || null,
    createElement: (tag) => el(tag),
    createElementNS: (_ns, tag) => el(tag),
  },
  Math,
  setTimeout: vSetTimeout,
  clearTimeout: vClearTimeout,
  Date: { now: () => clock.now },
});
const socks = L.games.socks;
const lastLine = () => spoken.at(-1);
const finishLine = async (entry) => { entry.resolve(); await flush(); };

function tapWrong() {
  const prompt = ids.socksPrompt.textContent || "";
  const want = prompt.replace(/^Find the /, "").replace(/ sock!$/, "") + " sock";
  const btn = ids.socksLine.children.find((b) => (b.getAttribute("aria-label") || "") !== want);
  assert.ok(btn, "a wrong sock should exist");
  btn.handlers.forEach((fn) => fn({ stopPropagation() {} }));
  return btn;
}

(async () => {
  socks.start();
  assert.equal(ids.socksLine.children.length, 3, "each round has three socks");
  assert.equal(spoken.length, 0, "opening prompt is on a timer, not the same tick as start");

  await runUntil(200);
  const wrong = tapWrong();
  const nag = lastLine();
  assert.equal(nag.text, "Try again!");
  assert.equal(wrong.classList.contains("wrong"), true);
  await runUntil(449);
  assert.equal(lastLine().text, "Try again!", "held past the old same-tick window");
  await runUntil(550);
  assert.equal(lastLine().text, "Try again!", "old 450 ms prompt timer did not cut the nag");
  await finishLine(nag);
  await runUntil(clock.now + 149);
  assert.equal(lastLine().text, "Try again!", "still waiting the beat");
  await runUntil(clock.now + 1);
  assert.match(lastLine().text, /^Find the /, "question asked one beat after the nag ended");
  await finishLine(lastLine());

  socks.stop();
  socks.start();
  await runUntil(200);
  tapWrong();
  assert.equal(lastLine().text, "Try again!");
  socks.stop();
  const spokenAtStop = spoken.length;
  await runUntil(clock.now + 4000);
  assert.equal(spoken.length, spokenAtStop, "stop() cancelled the waiter");

  console.log("PASS: socks — leftover opening cancelled; Try again! held past 450 ms; stop() cancels");
  console.log("PASS: socks — press, framed line, tabular scores, and iPad mini landscape fit");
})().catch((e) => { console.error(e); process.exit(1); });
