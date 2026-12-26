// Who's That: a silhouette round, a guess, a reveal, and a bounded replay.
// Run: node tests/pokequiz.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function el(tag) {
  const attrs = {};
  const classes = new Set();
  let text = "";
  const node = {
    tagName: String(tag || "div").toUpperCase(),
    className: "",
    hidden: false,
    dataset: {},
    children: [],
    style: {},
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    setAttribute(key, value) { attrs[key] = String(value); },
    getAttribute(key) { return attrs[key]; },
    appendChild(child) { this.children.push(child); return child; },
    removeEventListener() {},
    addEventListener() {},
    click() { if (this.tap) this.tap({ stopPropagation() {} }); },
    closest(sel) {
      if (this.tagName === "BUTTON" && /(button|a|input|select|textarea)/.test(sel)) return this;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === ".pokequiz-btn") return this.children;
      return [];
    },
  };
  Object.defineProperty(node, "textContent", {
    get() { return text; },
    set(value) {
      text = String(value);
      node.children = [];
    },
  });
  return node;
}

const ids = {};
[
  "pokequizGame", "pokequizPrompt", "pokequizRound", "pokequizSilhouette",
  "pokequizChoices", "pokequizScoreVal", "pokequizBestVal", "pokequizAgain",
].forEach((id) => { ids[id] = el("div"); });
ids.pokequizGame.classList.add("active");
ids.pokequizAgain.tagName = "BUTTON";

let pending = null;
let celebrations = 0;
const keys = [];
const timers = new Map();
let timerSeq = 1;
const L = {
  games: {},
  pokemon: null,
  onTap(node, fn) { node.tap = fn; },
  onTapOnce(node, fn) { node.tap = fn; },
  afterSpeech(fn) {
    pending = fn;
    return () => { if (pending === fn) pending = null; };
  },
  getHighScore: () => 0,
  cheer: () => "Yay!",
  bumpBadge(id, value) { ids[id].textContent = String(value); },
  bumpHighScore() {},
  celebrateNewHigh() { celebrations += 1; },
  boboCheer() {},
  say() {},
  sayPrompt() {},
  happySound() {},
  buzzSound() {},
};
const documentMock = {
  getElementById: (id) => ids[id],
  createElement: (tag) => el(tag),
  createElementNS: () => el("svg"),
  addEventListener(type, fn) { if (type === "keydown") keys.push(fn); },
  removeEventListener(type, fn) {
    if (type !== "keydown") return;
    const at = keys.indexOf(fn);
    if (at >= 0) keys.splice(at, 1);
  },
  querySelectorAll(sel) {
    if (sel === "#pokequizChoices .pokequiz-btn") return ids.pokequizChoices.children;
    return [];
  },
};

const context = {
  window: { Lawson: L },
  document: documentMock,
  Math: Math,
  setTimeout(fn) {
    const id = timerSeq++;
    timers.set(id, fn);
    return id;
  },
  clearTimeout(id) { timers.delete(id); },
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../lib/pokemon.js"), "utf8"), context);
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../games/pokequiz.js"), "utf8"), context);

function flush() {
  assert.equal(typeof pending, "function");
  const fn = pending;
  pending = null;
  fn();
}
function answerId() {
  return ids.pokequizSilhouette.dataset.answer;
}
function press(id) {
  const btn = ids.pokequizChoices.children.find((child) => child.dataset.id === id);
  assert.ok(btn, "missing choice " + id);
  btn.tap({ stopPropagation() {} });
}

assert.equal(L.pokemon.roster.length, 8);
const first = L.pokemon.makeRound([], () => 0);
assert.equal(first.target.id, "pikachu");
assert.equal(first.choices.length, 3);
assert.ok(first.choices.some((mon) => mon.id === "pikachu"));

L.games.pokequiz.start();
assert.equal(ids.pokequizPrompt.textContent, "Who is this?");
assert.equal(ids.pokequizSilhouette.dataset.revealed, "0");
assert.equal(ids.pokequizSilhouette.children.length > 0, true);
assert.equal(ids.pokequizAgain.hidden, true);
assert.equal(ids.pokequizChoices.children.length, 3);

const wrong = ids.pokequizChoices.children.find((child) => child.dataset.id !== answerId());
press(wrong.dataset.id);
assert.equal(ids.pokequizScoreVal.textContent, "0");
assert.equal(ids.pokequizSilhouette.dataset.revealed, "1");
flush();
assert.equal(ids.pokequizRound.textContent, "2 / 6");
const homeEarly = el("button");
let blocked = 0;
keys[0]({
  key: "1",
  target: homeEarly,
  preventDefault() { blocked += 1; },
});
assert.equal(blocked, 0);
assert.equal(ids.pokequizSilhouette.dataset.revealed, "0");

press(answerId());
assert.equal(ids.pokequizScoreVal.textContent, "1");
flush();

keys[0]({ key: "1", preventDefault() {} });
assert.equal(ids.pokequizSilhouette.dataset.revealed, "1");
flush();

while (ids.pokequizAgain.hidden) {
  press(answerId());
  flush();
}
assert.match(ids.pokequizPrompt.textContent, /^You found [0-6]!$/);
assert.equal(ids.pokequizChoices.children.length, 0);
assert.equal(timers.size, 1, "a new high schedules the celebration");

const home = el("button");
let hijacked = 0;
const scoreBefore = ids.pokequizScoreVal.textContent;
keys[0]({
  key: "Enter",
  target: home,
  preventDefault() { hijacked += 1; },
});
keys[0]({
  key: " ",
  target: home,
  preventDefault() { hijacked += 1; },
});
assert.equal(hijacked, 0, "Enter/Space on a focused button must not restart");
assert.equal(ids.pokequizScoreVal.textContent, scoreBefore);
assert.equal(ids.pokequizAgain.hidden, false);

keys[0]({ key: "Enter", preventDefault() {} });
assert.equal(ids.pokequizScoreVal.textContent, "0");
assert.equal(ids.pokequizRound.textContent, "1 / 6");
assert.equal(ids.pokequizAgain.hidden, true);
assert.equal(keys.length, 1, "replay should not stack key listeners");

press(answerId());
assert.equal(timers.size, 1, "replay can schedule a celebration again");
L.games.pokequiz.stop();
assert.equal(timers.size, 0, "stop cancels the celebration timer");
assert.equal(celebrations, 0, "the celebration must not fire after leaving");
assert.equal(keys.length, 0);

const css = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");
assert.match(css, /#pokequizGame \.pokequiz-btn:active/);
assert.match(css, /#pokequizGame \.pokequiz-choices/);
assert.match(css, /#pokequizGame \.badge/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /#pokequizGame \.pokequiz-prompt \{\n    grid-column: 1 \/ -1;\n    min-height: 44px;/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);
assert.match(fs.readFileSync(path.join(__dirname, "../games/pokequiz.js"), "utf8"), /, correct/);
console.log("PASS: pokequiz — guess, reveal, keyboard, bounded replay, cleanup");
console.log("PASS: pokequiz — press, framed choices, tabular scores, and iPad mini landscape fit");
