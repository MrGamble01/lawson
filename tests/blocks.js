// Blocks is on the Art/More path, precached, and the iPad mini polish
// keeps press, tabular scores, and 1133×744 sizing. No browser.
// Run: node tests/blocks.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const game = fs.readFileSync(path.join(root, "games/blocks.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

assert.match(html, /id="blocksGame"/);
assert.match(html, /src="games\/blocks\.js"/);
assert.match(sw, /"\.\/games\/blocks\.js"/);
assert.match(game, /L\.games\.blocks\s*=/);
assert.match(game, /L\.afterSpeech/);
assert.match(game, /What shape\?/);
assert.match(css, /#blocksGame \.block-btn:active/);
assert.match(css, /#blocksGame \.blocks-choices/);
assert.match(css, /#blocksGame \.badge/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /#blocksGame \.blocks-sample \{\n    width: 200px;/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\)[\s\S]*#navBack,\n  #settingsBtn\.world-pill \{\n    height: 60px;/);
for (const name of ["Circle", "Square", "Triangle", "Star", "Heart", "Diamond"]) {
  assert.ok(game.includes('said: "' + name + '"'), "names " + name);
}

console.log("PASS: blocks — press, framed choices, tabular scores, and iPad mini landscape fit");
