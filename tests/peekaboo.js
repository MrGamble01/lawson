// Peekaboo is on the Town path, precached, and the iPad mini polish
// keeps press, framed blankets, tabular scores, and 1133×744 sizing.
// stop() cancels leftover hide and speech waiters.
//
// Run: node tests/peekaboo.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const game = fs.readFileSync(path.join(root, "games/peekaboo.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

assert.match(html, /id="peekabooGame"/);
assert.match(html, /src="games\/peekaboo\.js"/);
assert.match(sw, /"\.\/games\/peekaboo\.js"/);
assert.match(game, /L\.games\.peekaboo\s*=/);
assert.match(game, /L\.afterSpeech/);
assert.match(game, /Where is the /);
assert.match(game, /clearHideTimers/);
assert.match(css, /#peekabooGame \.peek-blanket:active/);
assert.match(css, /#peekabooGame \.peek-blankets/);
assert.match(css, /#peekabooGame \.badge/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /#peekabooGame \.peek-blanket \{\n    width: 200px;/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);
for (const name of ["bunny", "bear", "owl", "duck", "kitten", "frog"]) {
  assert.ok(game.includes('n: "' + name + '"'), "names " + name);
}

function el(tag) {
  const attrs = {};
  const classes = new Set();
  const node = {
    tagName: String(tag || "div").toUpperCase(),
    children: [],
    textContent: "",
    className: "",
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return attrs[k]; },
    appendChild(c) { node.children.push(c); return c; },
    append(...nodes) { nodes.forEach((c) => node.children.push(c)); },
    set innerHTML(_) { node.children = []; },
  };
  return node;
}
const ids = {
  peekabooPrompt: el("p"),
  peekabooBlankets: el("div"),
  peekabooScoreVal: el("span"),
  peekabooBestVal: el("span"),
};
let pending = null;
const L = {
  games: {},
  onTap(node, fn) { node.tap = fn; },
  afterSpeech(fn) {
    pending = fn;
    return () => { if (pending === fn) pending = null; };
  },
  getHighScore: () => 0,
  cheer: () => "Yay!",
  bumpBadge() {}, bumpHighScore() {},
  say() {}, sayPrompt() {},
  happySound() {}, buzzSound() {}, sparkleAt() {},
  pointOf: () => ({ x: 0, y: 0 }),
  noteRound() {},
  boboCheer() {},
  celebrateNewHigh() {},
};
vm.runInNewContext(game, {
  window: { Lawson: L },
  document: { getElementById: (id) => ids[id] || null, createElement: el },
  Math,
  setTimeout: () => 1,
  clearTimeout() {},
});
L.games.peekaboo.start();
assert.equal(ids.peekabooBlankets.children.length, 2, "the first find is two blankets");
ids.peekabooBlankets.children.forEach((btn) => {
  assert.equal(btn.tagName, "BUTTON");
  assert.ok(btn.getAttribute("aria-label"), "each blanket is named");
});
L.games.peekaboo.stop();
assert.equal(pending, null, "stop() cancels a pending waiter");

console.log("PASS: peekaboo — press, framed blankets, tabular scores, and iPad mini landscape fit");
