// Cupcakes: one right frosting, a miss can be tried again, leaving cancels the prompt.
// Run: node tests/cupcakes.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const clock = { now: 0, timers: new Map(), nextId: 0 };
function vSetTimeout(fn, ms) {
  const id = ++clock.nextId;
  clock.timers.set(id, { at: clock.now + (ms || 0), fn });
  return id;
}
function vClearTimeout(id) { clock.timers.delete(id); }
function runUntil(t) {
  for (;;) {
    let next = null;
    for (const [id, tm] of clock.timers) if (tm.at <= t && (!next || tm.at < next.tm.at)) next = { id, tm };
    if (!next) break;
    clock.timers.delete(next.id);
    clock.now = next.tm.at;
    next.tm.fn();
  }
  clock.now = t;
}

function el(tag) {
  const node = {
    tagName: String(tag || "div").toUpperCase(),
    children: [],
    attrs: {},
    className: "",
    style: { setProperty() {} },
    dataset: {},
    handlers: [],
    _classes: new Set(),
    classList: {
      add: (c) => node._classes.add(c),
      remove: (c) => node._classes.delete(c),
      contains: (c) => node._classes.has(c),
    },
    setAttribute(k, v) { node.attrs[k] = String(v); },
    getAttribute(k) { return node.attrs[k]; },
    removeAttribute(k) { delete node.attrs[k]; },
    appendChild(c) { node.children.push(c); return c; },
    set innerHTML(_) { node.children = []; },
  };
  return node;
}

const ids = {
  cupcakesPrompt: el("p"),
  cupcakesSample: el("div"),
  cupcakesChoices: el("div"),
  cupcakesScoreVal: el("span"),
  cupcakesBestVal: el("span"),
};
ids.cupcakesScoreVal.textContent = "0";
ids.cupcakesBestVal.textContent = "0";

const spoken = [];
const L = {
  games: {},
  say: (text) => { spoken.push(String(text)); },
  sayPrompt: (text) => { spoken.push("prompt:" + text); },
  afterSpeech: (fn) => {
    const id = vSetTimeout(fn, 0);
    return () => vClearTimeout(id);
  },
  onTap: (node, fn) => { node.handlers.push(fn); },
  shuffled: (arr) => arr,
  pointOf: () => ({ x: 1, y: 1 }),
  sparkleAt() {},
  happySound() {},
  buzzSound() {},
  cheer: () => "Yay",
  bumpBadge: (id, n) => { if (ids[id]) ids[id].textContent = String(n); },
  bumpHighScore() {},
  getHighScore: () => 0,
  celebrateNewHigh() {},
  nameClue(el, label) {
    if (!el || !label) return;
    el.removeAttribute("aria-hidden");
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", label);
  },
};
const document = {
  getElementById: (id) => ids[id] || null,
  createElement: (tag) => el(tag),
  createElementNS: () => el("svg"),
};

vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../games/cupcakes.js"), "utf8"), {
  window: { Lawson: L },
  document,
  Math: Object.assign(Object.create(Math), { random: () => 0 }),
  setTimeout: vSetTimeout,
  clearTimeout: vClearTimeout,
});

const game = L.games.cupcakes;
function tap(button) { button.handlers[0]({ stopPropagation() {} }); }
function choice(name) {
  return ids.cupcakesChoices.children.find((b) => b.getAttribute("aria-label") === name + " cupcake");
}

game.start();
runUntil(450);
assert.equal(spoken.filter((s) => s.startsWith("prompt:")).length, 1, "the question is asked once");
assert.equal(ids.cupcakesChoices.children.length, 2, "the first find is two cupcakes");
const names = ids.cupcakesChoices.children.map((b) => b.getAttribute("aria-label"));
assert.equal(new Set(names).size, 2, "the two frostings are different");
assert.equal(ids.cupcakesSample.getAttribute("role"), "img", "the sample is an image");
assert.ok(!ids.cupcakesSample.getAttribute("aria-hidden"), "the sample is not hidden from assistive tech");
assert.ok(names.includes(ids.cupcakesSample.getAttribute("aria-label")), "the sample is named like a cupcake");

const right = ids.cupcakesChoices.children[0];
const wrong = ids.cupcakesChoices.children[1];
tap(wrong);
assert.equal(ids.cupcakesScoreVal.textContent, "0", "a miss does not score");
assert.ok(spoken.includes("Try again!"));
tap(right);
assert.equal(ids.cupcakesScoreVal.textContent, "1", "the right frosting scores after a miss");
const score = ids.cupcakesScoreVal.textContent;
tap(right);
assert.equal(ids.cupcakesScoreVal.textContent, score, "a second tap on a scored cupcake does not score again");
runUntil(clock.now + 1);
assert.equal(ids.cupcakesChoices.children.length, 2, "the second find is still two cupcakes");
tap(ids.cupcakesChoices.children[0]);
assert.equal(ids.cupcakesScoreVal.textContent, "2", "the second frosting scores");
runUntil(clock.now + 1);
assert.equal(ids.cupcakesChoices.children.length, 3, "a third cupcake joins after two finds");
const sample = ids.cupcakesSample.getAttribute("aria-label");
const miss = ids.cupcakesChoices.children.find((b) => b.getAttribute("aria-label") !== sample);
tap(miss);
assert.equal(ids.cupcakesScoreVal.textContent, "2", "a later miss keeps the points");

const prompts = spoken.filter((s) => s.startsWith("prompt:")).length;
game.start();
game.stop();
runUntil(clock.now + 2000);
assert.equal(spoken.filter((s) => s.startsWith("prompt:")).length, prompts, "leaving cancels the question");

const css = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");
assert.match(css, /#cupcakesGame \.cupcakes-btn:active/);
assert.match(css, /#cupcakesGame \.cupcakes-choices/);
assert.match(css, /#cupcakesGame \.badge/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /#cupcakesGame \.cupcakes-btn,\n  #picnicGame \.picnic-btn,\n  #zooGame \.zoo-btn \{\n    width: 168px;/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);

console.log("PASS: cupcakes — miss then match, one score, stop cancels the prompt");
require("./picture-clues");
