// Picnic is on the Town path, precached, and the iPad mini polish
// keeps press, tabular scores, and 1133×744 sizing. No browser.
// Run: node tests/picnic.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const game = fs.readFileSync(path.join(root, "games/picnic.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

assert.match(html, /id="picnicGame"/);
assert.match(html, /src="games\/picnic\.js"/);
assert.match(sw, /"\.\/games\/picnic\.js"/);
assert.match(game, /L\.games\.picnic\s*=/);
assert.match(game, /L\.afterSpeech/);
assert.match(game, /Feed the /);
assert.match(css, /#picnicGame \.picnic-btn:active/);
assert.match(css, /#picnicGame \.picnic-choices/);
assert.match(css, /#picnicGame \.badge/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /#picnicGame \.picnic-btn,\n  #zooGame \.zoo-btn \{\n    width: 168px;/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);
for (const name of ["Carrot", "Bone", "Banana", "Cheese", "Honey", "Berry"]) {
  assert.ok(game.includes('said: "' + name + '"'), "names " + name);
}

console.log("PASS: picnic — press, framed choices, tabular scores, and iPad mini landscape fit");
