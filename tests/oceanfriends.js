// Ocean Friends is on the home screen, precached, and each new friend
// is a Play Stats star. No browser.
// Run: node tests/oceanfriends.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const game = fs.readFileSync(path.join(root, "games/oceanfriends.js"), "utf8");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

assert.match(html, /data-go="oceanfriends"/, "home screen opens Ocean Friends");
assert.match(html, /class="place-label">Ocean Friends</, "play stats can title it Ocean Friends");
assert.match(html, /assets\/art\/card-ocean-friends\.webp/);
assert.match(html, /id="oceanFriendsGame"/);
assert.match(html, /src="games\/oceanfriends\.js"/);
assert.match(sw, /"\.\/games\/oceanfriends\.js"/);
assert.match(sw, /"\.\/assets\/art\/card-ocean-friends\.webp"/);
assert.match(sw, /"\.\/assets\/art\/stage-ocean-friends\.webp"/);
assert.match(sw, /const CACHE = "lawson-static"/);
assert.match(game, /L\.games\.oceanfriends\s*=/);
assert.match(game, /L\.noteMode/);
assert.match(game, /L\.noteRound/);
assert.match(game, /L\.afterSpeech/);
assert.match(game, /L\.sayPrompt/);
assert.match(game, /Free Swim/);
assert.match(game, /Find Friends/);
assert.match(css, /stage-ocean-friends\.webp/);
assert.match(css, /#oceanFriendsGame \.of-friend:active/);
assert.match(css, /#oceanFriendsGame \.of-mode\.active/);
assert.match(css, /#oceanFriendsGame \.of-stars/);
assert.match(app, /miles\.oceanStar/);
assert.match(app, /1 star/);
for (const name of ["Whale", "Sea Turtle", "Octopus", "Starfish", "Clownfish", "Dolphin"]) {
  assert.ok(game.includes('label: "' + name + '"'), "names " + name);
}
for (const line of ["Tap the whale!", "Yay! Sea Turtle!", "Find the Sea Turtle!", "Hi, Whale!", "Let's swim!", "Yay! Ocean friends!"]) {
  assert.ok(game.includes('"' + line + '"'), "says " + line);
}
assert.equal(game.includes("setTimeout"), false, "swims wait with afterSpeech, not a bare timer");

const source = fs.readFileSync(path.join(root, "lib/playlog.js"), "utf8");
const map = new Map();
const context = vm.createContext({
  clock: Date.parse("2026-11-27T15:00:00"),
  localStorage: {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  },
  Date, Math, JSON, Number, Object, String, Array,
});
vm.runInContext(source, context);
vm.runInContext("LawsonPlay._setNow(() => clock)", context);
const play = context.LawsonPlay;

assert.equal(play.milestones().oceanStar, false);
play.noteRound();
play.enter("oceanfriends", "Free Swim");
context.clock += 800;
play.leave();
const visit = play.snapshot().ranges.all.games.find((item) => item.id === "oceanfriends");
assert.ok(visit, "opening Ocean Friends is tracked");
assert.equal(visit.rounds || 0, 0, "a visit without a new friend is not a star");
assert.equal(play.milestones().oceanStar, false);

play.enter("oceanfriends", "Free Swim");
context.clock += 700;
play.noteRound();
play.setMode("Find Friends");
context.clock += 700;
play.noteRound();
play.leave();
const found = play.snapshot().ranges.all.games.find((item) => item.id === "oceanfriends");
assert.equal(found.rounds, 2, "each new friend counts");
assert.ok(found.modes.some((mode) => mode.id === "Free Swim" && mode.plays >= 1));
assert.ok(found.modes.some((mode) => mode.id === "Find Friends" && mode.plays >= 1));
const today = play.snapshot().ranges.today.games.find((item) => item.id === "oceanfriends");
assert.equal(today.rounds, 2, "today keeps the stars");
assert.equal(play.milestones().oceanStar, true);
assert.equal(JSON.stringify(play.snapshot()).includes("Lawson"), false);

function domNode(tag) {
  const classes = new Set();
  const attrs = {};
  const children = [];
  return {
    tagName: String(tag).toUpperCase(),
    children, attrs, dataset: {}, style: {},
    type: "", disabled: false, hidden: false, textContent: "",
    classList: {
      add(...names) { names.join(" ").split(/\s+/).forEach((name) => name && classes.add(name)); },
      remove(name) { classes.delete(name); },
      toggle(name, on) { (on === undefined ? !classes.has(name) : on) ? classes.add(name) : classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    set className(value) {
      classes.clear();
      String(value).split(/\s+/).forEach((name) => name && classes.add(name));
    },
    get className() { return [...classes].join(" "); },
    setAttribute(key, value) { attrs[key] = String(value); },
    getAttribute(key) { return attrs[key]; },
    append(...nodes) { children.push(...nodes); },
    appendChild(child) { children.push(child); return child; },
    replaceChildren(...nodes) { children.length = 0; children.push(...nodes); },
    addEventListener() {},
  };
}
const ids = {
  oceanFriendsStage: domNode("div"),
  oceanFriendsScene: domNode("div"),
  oceanFriendsDock: domNode("div"),
};
const said = [];
const walk = (node, out = []) => {
  out.push(node);
  (node.children || []).forEach((child) => walk(child, out));
  return out;
};
const lawson = {
  games: {},
  onTap(node, fn) { node.tap = fn; },
  say(text) { said.push(text); },
  sayPrompt(text) { said.push(text); },
  noteMode() {}, noteRound() {}, happySound() {}, beep() {},
  afterSpeech: () => () => {},
};
vm.runInNewContext(game, {
  window: { Lawson: lawson },
  document: {
    getElementById: (id) => ids[id] || null,
    createElement: domNode,
    createElementNS: () => domNode("svg"),
    querySelectorAll: () => [],
    querySelector: () => null,
  },
});
const friends = () => walk(ids.oceanFriendsDock).filter((node) => node.classList && node.classList.contains("of-friend"));
lawson.games.oceanfriends.start();
assert.equal(said[0], "Tap the whale!");
const whale = friends().find((node) => node.dataset.friend === "whale");
assert.ok(whale.classList.contains("next"), "the whale starts with the ring");
assert.equal(friends().filter((node) => node.classList.contains("next")).length, 1);
const prompt = walk(ids.oceanFriendsDock).find((node) => node.classList.contains("of-prompt-words"));
assert.equal(prompt.textContent, "Let's swim!");
const swimmers = () => walk(ids.oceanFriendsScene).filter((node) => node.classList && node.classList.contains("of-swimmer"));
assert.equal(swimmers().length, 0, "the reef starts empty");
whale.tap();
assert.equal(friends().some((node) => node.classList.contains("next")), false, "meeting a friend clears the ring");
assert.equal(swimmers().length, 1, "the whale swims into the reef");
assert.ok(swimmers()[0].classList.contains("of-swimmer--whale"), "the swimmer is the whale");
whale.tap();
assert.equal(swimmers().length, 1, "saying hello does not add a second whale");
lawson.games.oceanfriends.stop();

console.log("PASS: ocean friends — home entry, precache, the whale ring, and play-stats stars");
