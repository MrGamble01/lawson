// Session records, totals, and the JSON endpoints. No network.
// Run: node tests/play-store.js
const assert = require("node:assert/strict");
const store = require("../server/play-store");

function memoryIo() {
  const files = new Map();
  return {
    files,
    async put(pathname, body) {
      files.set(pathname, body);
      return { pathname, url: "mem:" + pathname };
    },
    async list(prefix) {
      const blobs = [];
      for (const pathname of files.keys()) {
        if (pathname.startsWith(prefix)) blobs.push({ pathname, url: "mem:" + pathname });
      }
      return { blobs, truncated: false };
    },
    async del(urls) {
      urls.forEach((url) => files.delete(String(url).replace(/^mem:/, "")));
    },
  };
}

function response() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    writableEnded: false,
    setHeader(key, value) { this.headers[String(key).toLowerCase()] = value; },
    end(body) {
      this.body = body || "";
      this.writableEnded = true;
    },
    json() { return this.body ? JSON.parse(this.body) : null; },
  };
}

const now = Date.parse("2026-12-15T12:00:00Z");

function row(over) {
  return Object.assign({
    site: "lawson",
    gameId: "pop",
    startedAt: now - 5000,
    durationMs: 5000,
    deviceClass: "tablet",
    deviceId: "11111111-1111-4111-8111-111111111111",
    eventId: "eplay0001",
  }, over);
}

store.resetPlayRateLimit();

{
  const ok = store.validateSession(row(), now);
  assert.equal(ok.gameId, "pop");
  assert.equal(ok.durationMs, 5000);
  assert.equal(store.validateSession(row({ durationMs: 200 }), now), null);
  assert.equal(store.validateSession(row({ site: "other" }), now), null);
  assert.equal(store.validateSession(row({ gameId: "Pop!" }), now), null);
  assert.equal(store.validateSession(row({ startedAt: now - 40 * 24 * 60 * 60 * 1000 }), now), null);
  assert.equal(store.validateSession(Object.assign(row(), { name: "Lawson" }), now).gameId, "pop");
  const path = store.sessionPath(ok);
  const parsed = store.parseSessionPath(path);
  assert.equal(parsed.eventId, ok.eventId);
  assert.equal(parsed.durationMs, 5000);
  assert.equal(parsed.deviceClass, "tablet");
}

{
  const games = store.totalsFromPaths("lawson", [
    store.sessionPath(row({ eventId: "eplay0001", gameId: "pop", durationMs: 1000 })),
    store.sessionPath(row({ eventId: "eplay0001", gameId: "pop", durationMs: 5000 })),
    store.sessionPath(row({ eventId: "eplay0002", gameId: "piano", durationMs: 9000 })),
    store.sessionPath(row({ eventId: "eplay0003", gameId: "pop", durationMs: 3000 })),
    store.sessionPath(row({ site: "eureka", eventId: "eplay0004", gameId: "quiz", durationMs: 8000 })),
  ]);
  assert.deepEqual(games.map((game) => game.id), ["piano", "pop"]);
  const pop = games.find((game) => game.id === "pop");
  assert.equal(pop.plays, 2);
  assert.equal(pop.totalMs, 8000);
  assert.equal(pop.medianMs, 4000);
  assert.equal(games[0].plays, 1);
  assert.equal(games[0].totalMs, 9000);
}

{
  const tied = store.totalsFromPaths("lawson", [
    store.sessionPath(row({ eventId: "eplay0011", gameId: "dots", durationMs: 2000 })),
    store.sessionPath(row({ eventId: "eplay0012", gameId: "hats", durationMs: 1000 })),
    store.sessionPath(row({ eventId: "eplay0013", gameId: "hats", durationMs: 1000 })),
  ]);
  assert.deepEqual(tied.map((game) => game.id), ["hats", "dots"]);
}

(async () => {
  const io = memoryIo();
  const deps = { io, now };
  const first = response();
  await store.handlePlay({
    method: "POST",
    url: "/api/play",
    headers: {},
    body: Object.assign(row(), { name: "Lawson", kid: "nope" }),
    socket: { remoteAddress: "127.0.0.1" },
  }, first, deps);
  assert.equal(first.statusCode, 200);
  assert.equal(first.json().ok, true);
  assert.equal(first.headers["set-cookie"], undefined);
  assert.equal(io.files.size, 1);
  const stored = JSON.parse(io.files.values().next().value);
  assert.deepEqual(Object.keys(stored).sort(), [
    "deviceClass", "deviceId", "durationMs", "eventId", "gameId", "site", "startedAt",
  ]);
  assert.equal(stored.deviceId, "11111111-1111-4111-8111-111111111111");

  const grown = response();
  await store.handlePlay({
    method: "POST",
    url: "/api/play",
    headers: {},
    body: row({ durationMs: 8000, startedAt: now - 8000 }),
    socket: { remoteAddress: "127.0.0.1" },
  }, grown, deps);
  assert.equal(grown.statusCode, 200);
  assert.equal(io.files.size, 1, "a longer report for the same visit replaces the shorter one");

  const other = response();
  await store.handlePlay({
    method: "POST",
    url: "/api/play",
    headers: {},
    body: row({
      site: "eureka",
      gameId: "quiz",
      eventId: "eureka01",
      durationMs: 20000,
      deviceClass: "phone",
    }),
    socket: { remoteAddress: "127.0.0.1" },
  }, other, deps);
  assert.equal(other.statusCode, 200);

  const stats = response();
  await store.handleStats({
    method: "GET",
    url: "/api/stats?site=lawson",
    headers: {},
    socket: { remoteAddress: "127.0.0.1" },
  }, stats, deps);
  assert.equal(stats.statusCode, 200);
  assert.equal(stats.headers["access-control-allow-origin"], "*");
  const body = stats.json();
  assert.equal(body.site, "lawson");
  assert.equal(body.games.length, 1);
  assert.equal(body.games[0].id, "pop");
  assert.equal(body.games[0].plays, 1);
  assert.equal(body.games[0].totalMs, 8000);
  assert.equal(body.games[0].medianMs, 8000);
  assert.equal(JSON.stringify(body).includes("11111111"), false);

  const eureka = response();
  await store.handleStats({
    method: "GET",
    url: "/api/stats?site=eureka",
    headers: {},
    socket: { remoteAddress: "127.0.0.1" },
  }, eureka, deps);
  assert.equal(eureka.json().games[0].id, "quiz");
  assert.equal(eureka.json().games[0].totalMs, 20000);

  const bad = response();
  await store.handlePlay({
    method: "POST",
    url: "/api/play",
    headers: {},
    body: row({ durationMs: 10 }),
    socket: { remoteAddress: "127.0.0.1" },
  }, bad, deps);
  assert.equal(bad.statusCode, 400);

  const missing = response();
  await store.handleStats({
    method: "GET",
    url: "/api/stats?site=lawson",
    headers: {},
    socket: { remoteAddress: "10.0.0.8" },
  }, missing, { io: null, now });
  assert.equal(missing.statusCode, 503);

  const opted = response();
  await store.handlePlay({
    method: "OPTIONS",
    url: "/api/play",
    headers: {},
    socket: {},
  }, opted, deps);
  assert.equal(opted.statusCode, 204);

  console.log("PASS: play store — sessions dedupe, totals sort, device ids stay out of /api/stats");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
