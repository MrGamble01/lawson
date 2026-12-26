// The browser reporter uses LawsonPlay's clock, so a locked screen is
// not uploaded. No network.
// Run: node tests/play-sync.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const playlog = fs.readFileSync(path.join(__dirname, "../lib/playlog.js"), "utf8");
const sync = fs.readFileSync(path.join(__dirname, "../lib/play-sync.js"), "utf8");

function harness(protocol) {
  const store = new Map();
  const posts = [];
  const context = vm.createContext({
    clock: Date.parse("2026-12-15T12:00:00Z"),
    posts,
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
    location: { protocol: protocol || "https:" },
    screen: { width: 768, height: 1024 },
    navigator: { sendBeacon: () => false },
    crypto: { randomUUID: () => "11111111-1111-4111-8111-111111111111" },
    fetch: (url, options) => {
      posts.push({ url, body: JSON.parse(options.body) });
      return Promise.resolve({ ok: true });
    },
    Blob: function Blob() {},
    window: { matchMedia: () => ({ matches: true }), innerWidth: 768, innerHeight: 1024 },
    Date, Math, JSON, Number, Object, String, Array, Promise, Map,
  });
  vm.runInContext(playlog, context);
  vm.runInContext(sync, context);
  vm.runInContext("LawsonPlay._setNow(() => clock)", context);
  return {
    posts,
    store,
    advance(ms) { context.clock += ms; },
    play: context.LawsonPlay,
    sync: context.LawsonPlaySync,
  };
}

{
  const syncOnly = harness();
  assert.equal(syncOnly.sync.deviceClassOf(390, 844, true), "phone");
  assert.equal(syncOnly.sync.deviceClassOf(768, 1024, true), "tablet");
  assert.equal(syncOnly.sync.deviceClassOf(1024, 768, true), "tablet");
  assert.equal(syncOnly.sync.deviceClassOf(1280, 800, false), "laptop");
  assert.equal(syncOnly.sync.deviceClassOf(1440, 900, false), "desktop");
  assert.equal(syncOnly.sync.deviceClassOf(0, 0, false), "unknown");
  const payload = syncOnly.sync.buildPayload(
    { game: "pop", eventId: "eplay0001", start: 1000, ms: 400 },
    { deviceId: "11111111-1111-4111-8111-111111111111", deviceClass: "phone" },
  );
  assert.equal(payload, null);
}

{
  const h = harness();
  h.play.enter("pop", "free");
  h.advance(5000);
  h.play.setHidden(true);
  h.advance(60000);
  h.play.leave();
  assert.equal(h.posts.length, 1);
  const body = h.posts[0].body;
  assert.ok(body.durationMs >= 5000 && body.durationMs < 6000, "hidden time must stay out, got " + body.durationMs);
  assert.equal(body.site, "lawson");
  assert.equal(body.gameId, "pop");
  assert.equal(body.deviceClass, "tablet");
  assert.equal(body.deviceId, "11111111-1111-4111-8111-111111111111");
  assert.equal(Object.prototype.hasOwnProperty.call(body, "name"), false);
  assert.equal(h.store.get("lawson:device"), body.deviceId);
}

{
  const h = harness();
  h.play.enter("pop", "");
  h.advance(200);
  h.play.leave();
  h.advance(5000);
  h.play.enter("piano", "");
  h.advance(1000);
  h.play.leave();
  assert.equal(h.posts.length, 1);
  assert.equal(h.posts[0].body.gameId, "piano");
  assert.ok(h.posts[0].body.durationMs >= 1000 && h.posts[0].body.durationMs < 1500);
}

{
  const h = harness();
  h.play.enter("count", "");
  h.advance(5000);
  h.play.flush();
  h.advance(2000);
  h.play.flush();
  assert.equal(h.posts.length, 1, "a small checkpoint does not send again");
  h.advance(20000);
  h.play.flush();
  assert.equal(h.posts.length, 2);
  assert.ok(h.posts[1].body.durationMs >= 27000);
  assert.equal(h.posts[0].body.eventId, h.posts[1].body.eventId);
}

{
  const h = harness("file:");
  h.play.enter("pop", "");
  h.advance(5000);
  h.play.leave();
  assert.equal(h.posts.length, 0);
}

{
  const store = new Map();
  const context = vm.createContext({
    clock: Date.parse("2026-12-15T12:00:00Z"),
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
    location: { protocol: "https:" },
    screen: { width: 744, height: 1133 },
    navigator: { sendBeacon: () => { throw new Error("beacon boom"); } },
    crypto: { randomUUID: () => "11111111-1111-4111-8111-111111111111" },
    fetch: () => { throw new Error("fetch boom"); },
    Blob: function Blob() {},
    window: { matchMedia: () => ({ matches: true }), innerWidth: 744, innerHeight: 1133 },
    Date, Math, JSON, Number, Object, String, Array, Promise, Map,
  });
  vm.runInContext(playlog, context);
  vm.runInContext(sync, context);
  vm.runInContext("LawsonPlay._setNow(() => clock)", context);
  context.LawsonPlay.enter("dollhouse", "Kitchen");
  context.clock += 5000;
  assert.doesNotThrow(() => context.LawsonPlay.leave());
}

console.log("PASS: play sync — active time only, one row per visit, quiet off the web");
