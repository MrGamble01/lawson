// Sends finished game visits to /api/play. LawsonPlay calls record()
// with active time only. Nothing here reads the child's name, and the
// device id is a random value in localStorage (not a cookie).
//
// Eureka can post the same JSON to this site's /api/play:
//
//   fetch("https://lawson-omega.vercel.app/api/play", {
//     method: "POST",
//     headers: { "Content-Type": "application/json" },
//     keepalive: true,
//     body: JSON.stringify({
//       site: "eureka",
//       gameId: "some-game",
//       startedAt: startMs,
//       durationMs: activeMs,
//       deviceClass: "tablet",
//       deviceId: anonymousId,
//       eventId: stableVisitId
//     })
//   });
//
// Totals: GET https://lawson-omega.vercel.app/api/stats?site=eureka
var LawsonPlaySync = (function () {
  const SITE = "lawson";
  const DEVICE_KEY = "lawson:device";
  const MIN_MS = 500;
  const MAX_MS = 6 * 60 * 60 * 1000;
  const CLASSES = ["phone", "tablet", "laptop", "desktop", "unknown"];
  let endpoint = "/api/play";
  const sent = new Map();

  function deviceClassOf(width, height, coarse) {
    const w = Number(width) || 0;
    const h = Number(height) || 0;
    const short = Math.min(w, h);
    const long = Math.max(w, h);
    if (short <= 0 || long <= 0) return "unknown";
    if (short < 600) return "phone";
    if (coarse && long <= 1400) return "tablet";
    if (long < 1400) return "laptop";
    return "desktop";
  }

  function buildPayload(info, ctx) {
    if (!info || !ctx) return null;
    const ms = Math.round(Number(info.ms));
    if (!Number.isFinite(ms) || ms < MIN_MS) return null;
    const gameId = String(info.game || "").trim().toLowerCase();
    if (!/^[a-z0-9]{1,24}$/.test(gameId)) return null;
    const eventId = String(info.eventId || "").trim().toLowerCase();
    if (!/^[a-z0-9-]{8,64}$/.test(eventId)) return null;
    const startedAt = Math.round(Number(info.start));
    if (!Number.isFinite(startedAt) || startedAt <= 0) return null;
    const deviceId = String(ctx.deviceId || "").trim().toLowerCase();
    if (!/^[a-z0-9-]{8,64}$/.test(deviceId)) return null;
    const deviceClass = CLASSES.indexOf(ctx.deviceClass) >= 0 ? ctx.deviceClass : "";
    if (!deviceClass) return null;
    return {
      site: SITE,
      gameId: gameId,
      startedAt: startedAt,
      durationMs: Math.min(ms, MAX_MS),
      deviceClass: deviceClass,
      deviceId: deviceId,
      eventId: eventId,
    };
  }

  function canReport() {
    try {
      const protocol = location.protocol;
      return protocol === "http:" || protocol === "https:";
    } catch (_) {
      return false;
    }
  }

  function deviceId() {
    try {
      const existing = localStorage.getItem(DEVICE_KEY);
      if (existing && /^[a-z0-9-]{8,64}$/i.test(existing)) return existing.toLowerCase();
      let id = "";
      if (typeof crypto !== "undefined" && crypto.randomUUID) id = crypto.randomUUID();
      else id = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
      id = id.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 64);
      if (!/^[a-z0-9-]{8,64}$/.test(id)) return "";
      localStorage.setItem(DEVICE_KEY, id);
      return id;
    } catch (_) {
      return "";
    }
  }

  function currentClass() {
    let width = 0;
    let height = 0;
    let coarse = false;
    try {
      width = (screen && screen.width) || window.innerWidth || 0;
      height = (screen && screen.height) || window.innerHeight || 0;
      coarse = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
    } catch (_) {}
    return deviceClassOf(width, height, coarse);
  }

  function post(payload) {
    let body = "";
    try { body = JSON.stringify(payload); } catch (_) { return; }
    try {
      if (typeof navigator !== "undefined" && navigator.sendBeacon && typeof Blob === "function") {
        const blob = new Blob([body], { type: "application/json" });
        if (navigator.sendBeacon(endpoint, blob)) return;
      }
    } catch (_) {}
    if (typeof fetch !== "function") return;
    try {
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body,
        keepalive: true,
      }).catch(function () {});
    } catch (_) {}
  }

  function shouldSend(payload, kind) {
    const prev = sent.get(payload.eventId);
    const now = Date.now();
    if (!prev) return true;
    if (payload.durationMs <= prev.ms) return false;
    if (kind === "close" || kind === "hide") return true;
    return payload.durationMs - prev.ms >= 15000 || now - prev.at >= 60000;
  }

  function record(info) {
    try {
      if (!canReport()) return;
      const payload = buildPayload(info, { deviceId: deviceId(), deviceClass: currentClass() });
      if (!payload) return;
      if (!shouldSend(payload, info && info.kind)) return;
      sent.set(payload.eventId, { ms: payload.durationMs, at: Date.now() });
      if (sent.size > 200) {
        const oldest = sent.keys().next().value;
        sent.delete(oldest);
      }
      post(payload);
    } catch (_) {}
  }

  return {
    record: record,
    deviceClassOf: deviceClassOf,
    buildPayload: buildPayload,
    setEndpoint: function (url) { endpoint = url; },
    reset: function () { sent.clear(); },
  };
})();
