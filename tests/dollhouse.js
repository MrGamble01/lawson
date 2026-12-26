// Dollhouse is a first-class game: it is on the home screen, precached,
// and its room names are Play Stats modes. No browser.
// Run: node tests/dollhouse.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const game = fs.readFileSync(path.join(root, "games/dollhouse.js"), "utf8");
const stickers = fs.readFileSync(path.join(root, "lib/achievements.js"), "utf8");

assert.match(html, /data-go="dollhouse"/, "home screen opens the dollhouse");
assert.match(html, /class="place-label">Lawson's Dollhouse</, "play stats can title it Lawson's Dollhouse");
assert.match(html, /id="dollhouseGame"/);
assert.match(html, /src="games\/dollhouse\.js"/);
assert.match(sw, /"\.\/games\/dollhouse\.js"/);
assert.match(stickers, /id: "gabbyCat"/);
assert.match(stickers, /Gabby Cat of the Day/);
assert.match(game, /L\.games\.dollhouse\s*=/);
assert.match(game, /L\.noteMode/);
assert.match(game, /earnSticker\("gabbyCat"\)/);
assert.match(game, /function cue/);
assert.match(game, /function glint/);
assert.match(game, /function delight/);
assert.match(game, /function softSay/);
assert.match(game, /is-wiggle/);
assert.match(game, /dh-glint/);
assert.match(game, /played today/);
assert.match(game, /dh-today/);
assert.match(game, /prefersReducedMotion/);
assert.match(game, /motionOff\(\)/);
assert.match(game, /plateCake/);
assert.match(game, /dh-cake-art/);
assert.match(game, /dh-car/);
assert.match(game, /lawson:dollhouse/);
assert.match(game, /function save/);
assert.match(game, /function load/);
assert.match(game, /if \(load\(\)\.seen\) openHub/);
assert.match(game, /dh-primary/);
assert.match(game, /dh-secondary/);
assert.match(game, /dh-row-4/);
assert.match(game, /is-lift/);
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
assert.match(css, /#dollhouseGame \.dh-choice\.is-on/);
assert.match(css, /scale\(0\.96\)/);
assert.match(css, /#dollhouseGame \.dh-cake\.is-lift/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /#dollhouseStage\[data-view="kitchen"\] \.dh-plate \{\n    bottom: 62%;/);
assert.match(css, /#dollhouseStage\[data-view="music"\] \.dh-room \.dh-key/);
assert.match(css, /#dollhouseStage\[data-view="music"\] \.dh-paint \{\n    bottom: 52%;/);
assert.match(css, /#dollhouseStage\[data-view="music"\] \.dh-room \.dh-key,\n  #dollhouseStage\[data-view="music"\] \.dh-room \.dh-back \{\n    min-height: 60px;/);
assert.match(game, /Array\.isArray\(parsed\)/);
assert.match(game, /cancelSpeech/);
assert.match(game, /popped\[index\]/);
const art = fs.readFileSync(path.join(root, "lib/dollhouse-art.js"), "utf8");
assert.match(art, /function plateCake/);
assert.match(art, /plateCake: plateCake/);
for (const id of ["kitchen", "craft", "music", "bathroom", "garden", "playroom", "bedroom"]) {
  assert.ok(game.includes(id + ":"), "room cue for " + id);
}

const MODES = [
  "Hello",
  "Dollhouse",
  "Kitchen",
  "Craft Room",
  "Music Room",
  "Bathroom",
  "Fairy Tail Garden",
  "Playroom",
  "Bedroom",
];
for (const mode of MODES) {
  assert.ok(game.includes('"' + mode + '"'), "dollhouse names the " + mode + " mode");
}

const source = fs.readFileSync(path.join(root, "lib/playlog.js"), "utf8");
const map = new Map();
const context = vm.createContext({
  clock: Date.parse("2026-11-26T15:00:00"),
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
play.enter("dollhouse", "");
MODES.forEach((mode, index) => {
  play.setMode(mode);
  context.clock += 800;
  if (index === MODES.length - 1) return;
});
play.leave();
const found = play.snapshot().ranges.all.games.find((item) => item.id === "dollhouse");
assert.ok(found, "dollhouse is a tracked game");
assert.ok(found.plays >= MODES.length, "each room visit counts");
for (const mode of MODES) {
  const row = found.modes.find((item) => item.id === mode);
  assert.ok(row && row.plays >= 1 && row.ms >= 500, mode + " should be its own visit");
}
assert.equal(JSON.stringify(play.snapshot()).includes("Lawson"), false);

function domNode(tag) {
  const classes = new Set();
  const attrs = {};
  const children = [];
  return {
    tagName: String(tag || "div").toUpperCase(),
    children, attrs, dataset: {}, style: {}, type: "", textContent: "",
    classList: {
      add(...names) { names.join(" ").split(/\s+/).forEach((name) => name && classes.add(name)); },
      remove(...names) { names.forEach((name) => classes.delete(name)); },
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
    querySelector(sel) {
      const found = [];
      const visit = (node) => {
        if (sel.startsWith(".") && node.classList && node.classList.contains(sel.slice(1))) found.push(node);
        (node.children || []).forEach(visit);
      };
      children.forEach(visit);
      return found[0] || null;
    },
    querySelectorAll() { return []; },
  };
}
const stage = domNode("div");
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
  happySound() {}, beep() {}, haptic() {}, noteMode() {},
  afterSpeech: () => () => {},
};
vm.runInNewContext(game, {
  window: { Lawson: lawson },
  document: {
    getElementById: (id) => (id === "dollhouseStage" ? stage : null),
    createElement: domNode,
  },
  localStorage: { getItem: () => null, setItem() {} },
});
const mailbox = () => walk(stage).find((node) => node.classList && node.classList.contains("dh-hero"));
lawson.games.dollhouse.start();
assert.equal(said[0], "Tap the mailbox!");
const box = mailbox();
assert.ok(box.classList.contains("next"), "the mailbox starts with the ring");
box.tap();
assert.equal(box.classList.contains("next"), false, "opening the mailbox clears the ring");
assert.equal(box.dataset.open, "yes", "opening the mailbox lets the cat out");
lawson.games.dollhouse.stop();

function bootSave(raw, setItem) {
  const store = { value: raw };
  const host = domNode("div");
  const spoken = [];
  const api = {
    games: {},
    onTap(node, fn) { node.tap = fn; },
    say(text) { spoken.push(text); },
    happySound() {}, beep() {}, haptic() {}, noteMode() {},
    afterSpeech: () => () => {},
    cancelSpeech() { spoken.push("[cancel]"); },
    earnSticker() { spoken.push("[sticker]"); },
    sparkleAt() {},
  };
  vm.runInNewContext(game, {
    window: { Lawson: api },
    document: {
      getElementById: (id) => (id === "dollhouseStage" ? host : null),
      createElement: domNode,
      body: { appendChild() {} },
    },
    localStorage: {
      getItem: () => store.value,
      setItem: setItem || ((key, value) => { store.value = String(value); }),
    },
  });
  return { api, host, store, spoken };
}

{
  const corrupt = bootSave("{nope");
  corrupt.api.games.dollhouse.start();
  assert.equal(corrupt.host.dataset.view, "mail", "corrupt JSON still opens the hello");
  corrupt.api.games.dollhouse.stop();
}
{
  const empty = bootSave("[]");
  empty.api.games.dollhouse.start();
  assert.equal(empty.host.dataset.view, "mail", "an array save is treated as empty");
  const skip = walk(empty.host).find((node) => node.classList && node.classList.contains("dh-skip"));
  skip.tap();
  const saved = JSON.parse(empty.store.value);
  assert.equal(saved.seen, true, "skipping hello rewrites a corrupt array save");
  empty.api.games.dollhouse.stop();
  empty.api.games.dollhouse.start();
  assert.equal(empty.host.dataset.view, "hub", "the rewritten save restores the hub");
  empty.api.games.dollhouse.stop();
}
{
  const partial = bootSave(JSON.stringify({ seen: true, rooms: "kitchen", extra: 1 }));
  partial.api.games.dollhouse.start();
  assert.equal(partial.host.dataset.view, "hub", "a partial save still opens the hub");
  const cat = walk(partial.host).find((node) => node.dataset && node.dataset.dh === "catrat");
  cat.tap();
  const saved = JSON.parse(partial.store.value);
  assert.equal(saved.extra, 1, "unknown save fields stay put");
  assert.deepEqual(saved.rooms, [], "a non-array rooms field is cleaned");
  partial.api.games.dollhouse.stop();
}
{
  const quota = bootSave(JSON.stringify({ seen: true }), () => {
    throw new Error("QuotaExceededError");
  });
  quota.api.games.dollhouse.start();
  assert.equal(quota.host.dataset.view, "hub");
  const cat = walk(quota.host).find((node) => node.dataset && node.dataset.dh === "catrat");
  assert.doesNotThrow(() => cat.tap());
  quota.api.games.dollhouse.stop();
  assert.ok(quota.spoken.includes("[cancel]"), "leaving the dollhouse cancels leftover speech");
}

console.log("PASS: dollhouse — home entry, the mailbox ring, sticker, save restore, and play-stats room modes");
