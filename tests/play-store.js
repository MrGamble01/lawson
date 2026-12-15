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
  const paths = [
    store.sessionPath(row({ eventId: "desk0001", gameId: "piano", deviceClass: "laptop", durationMs: 4000 })),
    store.sessionPath(row({ eventId: "desk0002", gameId: "piano", deviceClass: "desktop", durationMs: 6000 })),
    store.sessionPath(row({ eventId: "mob00001", gameId: "pop", deviceClass: "phone", durationMs: 2000 })),
    store.sessionPath(row({ eventId: "mob00002", gameId: "pop", deviceClass: "tablet", durationMs: 3000 })),
    store.sessionPath(row({ eventId: "unk00001", gameId: "pop", deviceClass: "unknown", durationMs: 1500 })),
    store.sessionPath(row({ eventId: "grow0001", gameId: "hats", deviceClass: "phone", durationMs: 1000 })),
    store.sessionPath(row({ eventId: "grow0001", gameId: "hats", deviceClass: "laptop", durationMs: 7000 })),
    store.sessionPath(row({ site: "eureka", eventId: "eureka02", gameId: "quiz", deviceClass: "laptop", durationMs: 9000 })),
  ];
  const games = store.totalsFromPaths("lawson", paths);
  assert.deepEqual(games.map((game) => game.id), ["piano", "hats", "pop"]);
  const piano = games.find((game) => game.id === "piano");
  assert.equal(piano.plays, 2);
  assert.equal(piano.totalMs, 10000);
  assert.equal(piano.medianMs, 5000);
  assert.equal(piano.devices.desktop.plays, 2);
  assert.equal(piano.devices.desktop.totalMs, 10000);
  assert.equal(piano.devices.mobile.plays, 0);
  assert.equal(piano.deviceClasses.laptop.plays, 1);
  assert.equal(piano.deviceClasses.laptop.totalMs, 4000);
  assert.equal(piano.deviceClasses.desktop.plays, 1);
  assert.equal(piano.deviceClasses.desktop.totalMs, 6000);
  const pop = games.find((game) => game.id === "pop");
  assert.equal(pop.plays, 3);
  assert.equal(pop.totalMs, 6500);
  assert.equal(pop.devices.mobile.plays, 2);
  assert.equal(pop.devices.mobile.totalMs, 5000);
  assert.equal(pop.devices.desktop.plays, 0);
  assert.equal(pop.devices.unknown.plays, 1);
  assert.equal(pop.devices.unknown.totalMs, 1500);
  assert.equal(pop.deviceClasses.phone.plays, 1);
  assert.equal(pop.deviceClasses.phone.totalMs, 2000);
  assert.equal(pop.deviceClasses.tablet.totalMs, 3000);
  assert.equal(pop.deviceClasses.unknown.plays, 1);
  const hats = games.find((game) => game.id === "hats");
  assert.equal(hats.plays, 1);
  assert.equal(hats.totalMs, 7000);
  assert.equal(hats.devices.desktop.plays, 1);
  assert.equal(hats.devices.mobile.plays, 0);
  assert.equal(hats.deviceClasses.laptop.plays, 1);
  assert.equal(hats.deviceClasses.phone.plays, 0);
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
  assert.equal(body.devices.mobile.plays, 1);
  assert.equal(body.devices.mobile.totalMs, 8000);
  assert.equal(body.devices.desktop.plays, 0);
  assert.equal(body.deviceClasses.tablet.plays, 1);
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
})().then(async () => {
  const io = memoryIo();
  const samples = [
    row({ eventId: "desk0001", gameId: "piano", deviceClass: "laptop", durationMs: 4000 }),
    row({ eventId: "desk0002", gameId: "piano", deviceClass: "desktop", durationMs: 6000 }),
    row({ eventId: "mob00001", gameId: "pop", deviceClass: "phone", durationMs: 2000 }),
    row({ eventId: "mob00002", gameId: "pop", deviceClass: "tablet", durationMs: 3000 }),
    row({ eventId: "unk00001", gameId: "pop", deviceClass: "unknown", durationMs: 1500 }),
    row({ eventId: "grow0001", gameId: "hats", deviceClass: "phone", durationMs: 1000 }),
    row({ eventId: "grow0001", gameId: "hats", deviceClass: "laptop", durationMs: 7000 }),
    row({ site: "eureka", eventId: "eureka02", gameId: "quiz", deviceClass: "laptop", durationMs: 9000 }),
  ];
  samples.forEach((sample) => io.files.set(store.sessionPath(sample), "{}"));
  store.resetPlayRateLimit();
  const stats = response();
  await store.handleStats({
    method: "GET",
    url: "/api/stats?site=lawson",
    headers: {},
    socket: { remoteAddress: "127.0.0.2" },
  }, stats, { io, now });
  const body = stats.json();
  assert.equal(body.devices.desktop.plays, 3);
  assert.equal(body.devices.desktop.totalMs, 17000);
  assert.equal(body.devices.mobile.plays, 2);
  assert.equal(body.devices.mobile.totalMs, 5000);
  assert.equal(body.devices.unknown.plays, 1);
  assert.equal(body.devices.unknown.totalMs, 1500);
  assert.equal(body.deviceClasses.phone.plays, 1);
  assert.equal(body.deviceClasses.phone.totalMs, 2000);
  assert.equal(body.deviceClasses.tablet.plays, 1);
  assert.equal(body.deviceClasses.laptop.plays, 2);
  assert.equal(body.deviceClasses.laptop.totalMs, 11000);
  assert.equal(body.deviceClasses.desktop.plays, 1);
  assert.equal(body.deviceClasses.unknown.plays, 1);
  assert.equal(body.games[0].id, "piano");
  assert.equal(body.games[0].plays, 2);
  const eureka = response();
  await store.handleStats({
    method: "GET",
    url: "/api/stats?site=eureka",
    headers: {},
    socket: { remoteAddress: "127.0.0.2" },
  }, eureka, { io, now });
  const eurekaBody = eureka.json();
  assert.equal(eurekaBody.devices.desktop.plays, 1);
  assert.equal(eurekaBody.devices.desktop.totalMs, 9000);
  assert.equal(eurekaBody.devices.mobile.plays, 0);
  assert.equal(eurekaBody.deviceClasses.laptop.plays, 1);
  assert.equal(eurekaBody.games.length, 1);

  const emptyIo = memoryIo();
  const empty = response();
  await store.handleStats({
    method: "GET",
    url: "/api/stats?site=lawson",
    headers: {},
    socket: { remoteAddress: "127.0.0.3" },
  }, empty, { io: emptyIo, now });
  const emptyBody = empty.json();
  assert.deepEqual(emptyBody.games, []);
  assert.equal(emptyBody.devices.desktop.plays, 0);
  assert.equal(emptyBody.devices.desktop.totalMs, 0);
  assert.equal(emptyBody.devices.mobile.plays, 0);
  assert.equal(emptyBody.devices.unknown.plays, 0);
  assert.equal(emptyBody.deviceClasses.phone.plays, 0);
  assert.equal(emptyBody.deviceClasses.laptop.totalMs, 0);
  console.log("PASS: play store — desktop vs mobile buckets, unknown stays separate");
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
