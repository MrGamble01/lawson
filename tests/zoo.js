// Zoo is on the Town path, precached, and the iPad mini polish
// keeps press, tabular scores, and 1133×744 sizing. No browser.
// Run: node tests/zoo.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const game = fs.readFileSync(path.join(root, "games/zoo.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

assert.match(html, /id="zooGame"/);
assert.match(html, /src="games\/zoo\.js"/);
assert.match(sw, /"\.\/games\/zoo\.js"/);
assert.match(game, /L\.games\.zoo\s*=/);
assert.match(game, /L\.afterSpeech/);
assert.match(game, /Who lives in the pond\?/);
assert.match(css, /#zooGame \.zoo-btn:active/);
assert.match(css, /#zooGame \.zoo-choices/);
assert.match(css, /#zooGame \.badge/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /#picnicGame \.picnic-btn,\n  #zooGame \.zoo-btn \{\n    width: 168px;/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);
for (const name of ["Duck", "Monkey", "Bear", "Penguin", "Lion", "Owl"]) {
  assert.ok(game.includes('said: "' + name + '"'), "names " + name);
}

console.log("PASS: zoo — press, framed choices, tabular scores, and iPad mini landscape fit");
