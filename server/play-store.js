// Cross-device play sessions.
//
// One record per visit to a game, shared by Lawson and Eureka:
//   site          'lawson' | 'eureka'
//   game_id       short id, no personal data
//   started_at    epoch ms
//   duration_ms   active time; the client leaves out time the tab was hidden
//   device_class  phone | tablet | laptop | desktop | unknown
//   device_id     anonymous id from that browser's localStorage (not a cookie)
//   event_id      stable id for that visit, so a retry updates one row
//
// Rows live in the private Vercel Blob store "play-sessions" (iad1).
// The pathname is the index, so totals can be summed without reading
// every body. The body keeps the same fields, including device_id,
// which /api/stats never returns.
//
//   sessions/{site}/{eventId}/{gameId}/{deviceClass}/{startedAt}-{durationMs}.json
"use strict";

const SITES = ["lawson", "eureka"];
const DEVICE_CLASSES = ["phone", "tablet", "laptop", "desktop", "unknown"];
const MIN_MS = 500;
const MAX_MS = 6 * 60 * 60 * 1000;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FUTURE_MS = 24 * 60 * 60 * 1000;
const WINDOW_MS = 10 * 60 * 1000;
const WRITE_LIMIT = 120;
const READ_LIMIT = 60;
const BLOB_API = "https://vercel.com/api/blob";
const STORE_ID = process.env.BLOB_STORE_ID || "store_EKAOqdckHUFT21n6";

const PATH_RE = /^sessions\/(lawson|eureka)\/([a-z0-9-]{8,64})\/([a-z0-9][a-z0-9-]{0,31})\/(phone|tablet|laptop|desktop|unknown)\/(\d{11,16})-(\d{1,8})\.json$/;

const buckets = new Map();

function resetPlayRateLimit() {
  buckets.clear();
}

function clientIp(req) {
  const headers = req.headers || {};
  const fwd = headers["x-forwarded-for"] || headers["X-Forwarded-For"];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd;
  if (raw) return String(raw).split(",")[0].trim() || "unknown";
  return (req.socket && req.socket.remoteAddress) || "local";
}

function rateLimited(ip, kind, limit) {
  const now = Date.now();
  const key = kind + ":" + ip;
  let bucket = buckets.get(key);
  if (!bucket || now >= bucket.reset) {
    bucket = { count: 0, reset: now + WINDOW_MS };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (buckets.size > 4000) {
    for (const [name, value] of buckets) {
      if (now >= value.reset) buckets.delete(name);
    }
  }
  return bucket.count > limit;
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.end(body);
}

function sendEmpty(res, status) {
  res.statusCode = status;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.end();
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    if (!req.body.trim()) return {};
    return JSON.parse(req.body);
  }
  if (typeof req[Symbol.asyncIterator] !== "function") return {};
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 2048) {
      const err = new Error("too_large");
      err.status = 400;
      throw err;
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function cleanId(value, pattern) {
  const s = String(value || "").trim().toLowerCase();
  return pattern.test(s) ? s : "";
}

function validateSession(body, now) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const site = cleanId(body.site, /^(lawson|eureka)$/);
  const gameId = cleanId(body.gameId || body.game_id || body.game, /^[a-z0-9][a-z0-9-]{0,31}$/);
  const eventId = cleanId(body.eventId || body.event_id, /^[a-z0-9-]{8,64}$/);
  const deviceId = cleanId(body.deviceId || body.device_id, /^[a-z0-9-]{8,64}$/);
  const deviceClass = cleanId(body.deviceClass || body.device_class, /^(phone|tablet|laptop|desktop|unknown)$/);
  const startedAt = Math.round(Number(body.startedAt != null ? body.startedAt : body.started_at));
  const durationMs = Math.round(Number(body.durationMs != null ? body.durationMs : body.duration_ms));
  const clock = Number.isFinite(now) ? now : Date.now();
  if (!site || !gameId || !eventId || !deviceId || !deviceClass) return null;
  if (!Number.isFinite(startedAt) || startedAt <= 0) return null;
  if (startedAt < clock - MAX_AGE_MS || startedAt > clock + MAX_FUTURE_MS) return null;
  if (!Number.isFinite(durationMs) || durationMs < MIN_MS || durationMs > MAX_MS) return null;
  return { site, gameId, eventId, deviceId, deviceClass, startedAt, durationMs };
}

function sessionPath(row) {
  return "sessions/" + row.site + "/" + row.eventId + "/" + row.gameId + "/"
    + row.deviceClass + "/" + row.startedAt + "-" + row.durationMs + ".json";
}

function parseSessionPath(pathname) {
  const match = PATH_RE.exec(String(pathname || "").replace(/^\//, ""));
  if (!match) return null;
  const durationMs = Number(match[6]);
  const startedAt = Number(match[5]);
  if (durationMs < MIN_MS || durationMs > MAX_MS) return null;
  return {
    site: match[1],
    eventId: match[2],
    gameId: match[3],
    deviceClass: match[4],
    startedAt,
    durationMs,
  };
}

function median(values) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function freshCount() {
  return { plays: 0, totalMs: 0 };
}

// Headline split: laptops count as desktop. Phones and tablets count as mobile.
// Unknown stays in its own bucket so it is not filed as either.
function freshSplit() {
  return {
    devices: {
      desktop: freshCount(),
      mobile: freshCount(),
      unknown: freshCount(),
    },
    deviceClasses: {
      phone: freshCount(),
      tablet: freshCount(),
      laptop: freshCount(),
      desktop: freshCount(),
      unknown: freshCount(),
    },
  };
}

function headlineKey(deviceClass) {
  if (deviceClass === "laptop" || deviceClass === "desktop") return "desktop";
  if (deviceClass === "phone" || deviceClass === "tablet") return "mobile";
  return "unknown";
}

function addPlay(split, deviceClass, durationMs) {
  const headline = split.devices[headlineKey(deviceClass)];
  headline.plays += 1;
  headline.totalMs += durationMs;
  const raw = split.deviceClasses[deviceClass] || split.deviceClasses.unknown;
  raw.plays += 1;
  raw.totalMs += durationMs;
}

function addSplit(into, from) {
  Object.keys(into.devices).forEach((key) => {
    into.devices[key].plays += from.devices[key].plays;
    into.devices[key].totalMs += from.devices[key].totalMs;
  });
  DEVICE_CLASSES.forEach((key) => {
    into.deviceClasses[key].plays += from.deviceClasses[key].plays;
    into.deviceClasses[key].totalMs += from.deviceClasses[key].totalMs;
  });
}

function siteSplitFromGames(games) {
  const split = freshSplit();
  games.forEach((game) => addSplit(split, game));
  return split;
}

// One visit can be written more than once as it grows. Keep the longest
// active time so a retry does not count as a second play.
function totalsFromPaths(site, pathnames) {
  const byEvent = new Map();
  pathnames.forEach((pathname) => {
    const row = parseSessionPath(pathname);
    if (!row || row.site !== site) return;
    const prev = byEvent.get(row.eventId);
    if (!prev || row.durationMs >= prev.durationMs) byEvent.set(row.eventId, row);
  });
  const byGame = new Map();
  byEvent.forEach((row) => {
    let game = byGame.get(row.gameId);
    if (!game) {
      game = { id: row.gameId, plays: 0, totalMs: 0, samples: [], split: freshSplit() };
      byGame.set(row.gameId, game);
    }
    game.plays += 1;
    game.totalMs += row.durationMs;
    game.samples.push(row.durationMs);
    addPlay(game.split, row.deviceClass, row.durationMs);
  });
  const games = Array.from(byGame.values()).map((game) => ({
    id: game.id,
    plays: game.plays,
    totalMs: game.totalMs,
    medianMs: median(game.samples),
    devices: game.split.devices,
    deviceClasses: game.split.deviceClasses,
  }));
  games.sort((a, b) => b.totalMs - a.totalMs || b.plays - a.plays || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return games;
}

function blobHeaders(token) {
  return {
    authorization: "Bearer " + token,
    "x-api-version": "13",
    "x-vercel-blob-store-id": STORE_ID,
  };
}

function token() {
  return process.env.BLOB_READ_WRITE_TOKEN || "";
}

async function blobPut(auth, pathname, body) {
  const params = new URLSearchParams({ pathname });
  const res = await fetch(BLOB_API + "/?" + params.toString(), {
    method: "PUT",
    headers: Object.assign(blobHeaders(auth), {
      "x-vercel-blob-access": "private",
      "x-content-type": "application/json",
      "x-add-random-suffix": "0",
      "x-allow-overwrite": "1",
    }),
    body,
  });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error("blob_put_" + res.status);
    err.detail = text.slice(0, 180);
    throw err;
  }
  try { return JSON.parse(text); } catch (_) { return { pathname }; }
}

async function blobList(auth, prefix) {
  const blobs = [];
  let cursor = "";
  let truncated = false;
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({ prefix, limit: "1000" });
    if (cursor) params.set("cursor", cursor);
    const res = await fetch(BLOB_API + "?" + params.toString(), { headers: blobHeaders(auth) });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error("blob_list_" + res.status);
      err.detail = text.slice(0, 180);
      throw err;
    }
    const data = JSON.parse(text);
    (data.blobs || []).forEach((blob) => blobs.push(blob));
    if (!data.hasMore || !data.cursor) return { blobs, truncated };
    cursor = data.cursor;
  }
  truncated = true;
  return { blobs, truncated };
}

async function blobDel(auth, urls) {
  if (!urls.length) return;
  const res = await fetch(BLOB_API + "/delete", {
    method: "POST",
    headers: Object.assign(blobHeaders(auth), { "content-type": "application/json" }),
    body: JSON.stringify({ urls }),
  });
  if (!res.ok) {
    try { await res.text(); } catch (_) {}
  }
}

function blobIo(auth) {
  return {
    put: (pathname, body) => blobPut(auth, pathname, body),
    list: (prefix) => blobList(auth, prefix),
    del: (urls) => blobDel(auth, urls),
  };
}

function defaultIo() {
  const auth = token();
  return auth ? blobIo(auth) : null;
}

async function saveSession(row, io) {
  const pathname = sessionPath(row);
  const body = JSON.stringify({
    site: row.site,
    gameId: row.gameId,
    startedAt: row.startedAt,
    durationMs: row.durationMs,
    deviceClass: row.deviceClass,
    deviceId: row.deviceId,
    eventId: row.eventId,
  });
  const written = await io.put(pathname, body);
  const listed = await io.list("sessions/" + row.site + "/" + row.eventId + "/");
  const blobs = listed.blobs || listed;
  const stale = (Array.isArray(blobs) ? blobs : []).filter((blob) => {
    const path = String(blob.pathname || "").replace(/^\//, "");
    return path && path !== pathname;
  });
  if (stale.length) {
    await io.del(stale.map((blob) => blob.url || blob.pathname));
  }
  return written;
}

async function deleteEvent(site, eventId, io) {
  const used = io || defaultIo();
  if (!used) return;
  const listed = await used.list("sessions/" + site + "/" + eventId + "/");
  const blobs = listed.blobs || [];
  if (blobs.length) await used.del(blobs.map((blob) => blob.url || blob.pathname));
}

async function readTotals(site, io) {
  const listed = await io.list("sessions/" + site + "/");
  const blobs = listed.blobs || listed;
  const truncated = !!(listed && listed.truncated);
  const games = totalsFromPaths(site, (Array.isArray(blobs) ? blobs : []).map((blob) => blob.pathname || blob));
  const split = siteSplitFromGames(games);
  return { site, truncated, devices: split.devices, deviceClasses: split.deviceClasses, games };
}

function querySite(req) {
  const raw = req.url || "";
  const q = raw.indexOf("?");
  const params = new URLSearchParams(q >= 0 ? raw.slice(q + 1) : "");
  const fromUrl = params.get("site");
  if (req.query && req.query.site) return String(req.query.site);
  return fromUrl || "lawson";
}

async function handlePlay(req, res, deps) {
  try {
    const method = req.method || "GET";
    if (method === "OPTIONS") return sendEmpty(res, 204);
    if (method !== "POST") {
      res.setHeader("Allow", "POST, OPTIONS");
      return sendJson(res, 405, { error: "method" });
    }
    if (rateLimited(clientIp(req), "write", WRITE_LIMIT)) return sendJson(res, 429, { error: "rate_limited" });
    let body;
    try { body = await readJsonBody(req); }
    catch (err) {
      return sendJson(res, err.status || 400, { error: "bad_request" });
    }
    const row = validateSession(body, deps && deps.now);
    if (!row) return sendJson(res, 400, { error: "bad_request" });
    const io = deps && Object.prototype.hasOwnProperty.call(deps, "io") ? deps.io : defaultIo();
    if (!io) return sendJson(res, 503, { error: "unconfigured" });
    await saveSession(row, io);
    return sendJson(res, 200, { ok: true });
  } catch (err) {
    console.error("play_store", err && err.message ? err.message : "error", err && err.detail ? err.detail : "");
    if (!res.headersSent && !res.writableEnded) return sendJson(res, 502, { error: "store" });
  }
}

async function handleStats(req, res, deps) {
  try {
    const method = req.method || "GET";
    if (method === "OPTIONS") return sendEmpty(res, 204);
    if (method !== "GET") {
      res.setHeader("Allow", "GET, OPTIONS");
      return sendJson(res, 405, { error: "method" });
    }
    if (rateLimited(clientIp(req), "read", READ_LIMIT)) return sendJson(res, 429, { error: "rate_limited" });
    const site = cleanId(querySite(req), /^(lawson|eureka)$/);
    if (!site) return sendJson(res, 400, { error: "bad_request" });
    const io = deps && Object.prototype.hasOwnProperty.call(deps, "io") ? deps.io : defaultIo();
    if (!io) return sendJson(res, 503, { error: "unconfigured" });
    const totals = await readTotals(site, io);
    return sendJson(res, 200, totals);
  } catch (err) {
    console.error("play_stats", err && err.message ? err.message : "error", err && err.detail ? err.detail : "");
    if (!res.headersSent && !res.writableEnded) return sendJson(res, 502, { error: "store" });
  }
}

module.exports = {
  SITES,
  DEVICE_CLASSES,
  MIN_MS,
  MAX_MS,
  validateSession,
  sessionPath,
  parseSessionPath,
  median,
  totalsFromPaths,
  saveSession,
  readTotals,
  deleteEvent,
  handlePlay,
  handleStats,
  resetPlayRateLimit,
};
