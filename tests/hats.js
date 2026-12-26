// Hats is on the Town path, precached, and the iPad mini polish
// keeps press, framed choices, tabular scores, and 1133×744 sizing. No browser.
// Run: node tests/hats.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const game = fs.readFileSync(path.join(root, "games/hats.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

assert.match(html, /id="hatsGame"/);
assert.match(html, /src="games\/hats\.js"/);
assert.match(sw, /"\.\/games\/hats\.js"/);
assert.match(game, /L\.games\.hats\s*=/);
assert.match(game, /L\.afterSpeech/);
assert.match(game, /It's sunny!/);
assert.match(game, /clearWrong/);
assert.match(css, /#hatsGame \.hat-btn:active/);
assert.match(css, /#hatsGame \.hats-choices/);
assert.match(css, /#hatsGame \.badge/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /#hatsGame \.hat-btn \{\n    width: 168px;/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);
for (const name of ["Sun hat", "Rain hat", "Warm hat", "Party hat", "Night hat", "Crown"]) {
  assert.ok(game.includes('said: "' + name + '"'), "names " + name);
}

console.log("PASS: hats — press, framed choices, tabular scores, and iPad mini landscape fit");
