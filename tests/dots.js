// Dots is on the Brain path, precached, and the iPad mini polish
// keeps press, framed board, tabular scores, and 1133×744 sizing. No browser.
// Run: node tests/dots.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const game = fs.readFileSync(path.join(root, "games/dots.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

assert.match(html, /id="dotsGame"/);
assert.match(html, /src="games\/dots\.js"/);
assert.match(sw, /"\.\/games\/dots\.js"/);
assert.match(game, /L\.games\.dots\s*=/);
assert.match(game, /L\.afterSpeech/);
assert.match(game, /Connect the dots! Start with 1\./);
assert.match(game, /clearHint/);
assert.match(game, /clearSparkles/);
assert.match(css, /#dotsGame \.dots-svg \.dot:active/);
assert.match(css, /#dotsGame \.dots-svg \.dot:active \{\n  scale: 0\.96;/);
assert.doesNotMatch(css, /#dotsGame \[role="button"\]/);
assert.match(css, /#dotsGame \.dots-stage/);
assert.match(css, /#dotsGame \.badge/);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /#dotsGame \.dots-svg \{\n    width: min\(560px, calc\(100vh - 208px\)\);/);
assert.match(css, /min-width: 1101px\) and \(max-width: 1200px\) and \(max-height: 800px\)/);
for (const name of ["tent", "house", "fish", "star", "heart", "moon", "snake", "balloon", "kite"]) {
  assert.ok(game.includes('name: "' + name + '"'), "names " + name);
}

console.log("PASS: dots — press, framed board, tabular scores, and iPad mini landscape fit");
