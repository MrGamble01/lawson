// Kites is on the Town path, precached, and the iPad mini polish
// keeps press, tabular scores, and 1133×744 sizing. No browser.
// Run: node tests/kites.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const game = fs.readFileSync(path.join(root, "games/kites.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

assert.match(html, /id="kitesGame"/);
assert.match(html, /src="games\/kites\.js"/);
assert.match(sw, /"\.\/games\/kites\.js"/);
assert.match(game, /L\.games\.kites\s*=/);
assert.match(game, /L\.afterSpeech/);
assert.match(game, /Which kite\?/);
assert.match(css, /#kitesGame \.kites-btn:active/);
assert.match(css, /#kitesGame \.kites-choices/);
assert.match(css, /#kitesGame \.badge/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /#balloonsGame \.balloons-btn,\n  #boatsGame \.boat-btn,\n  #kitesGame \.kites-btn \{\n    width: 168px;/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);
for (const name of ["Red", "Blue", "Yellow", "Green", "Purple", "Orange"]) {
  assert.ok(game.includes('said: "' + name + '"'), "names " + name);
}

console.log("PASS: kites — press, framed choices, tabular scores, and iPad mini landscape fit");
