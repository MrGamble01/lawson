// One real Pop visit, written to the Blob store and read back from
// /api/stats. Skips when BLOB_READ_WRITE_TOKEN is not set.
// Run: node tests/play-live.js
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const { handlePlay, handleStats, deleteEvent } = require("../server/play-store");

function resolvePlaywright() {
  if (process.env.PLAYWRIGHT_MODULE) return process.env.PLAYWRIGHT_MODULE;
  try { return require.resolve("playwright"); } catch (_) { /* host install */ }
  return "/opt/node22/lib/node_modules/playwright";
}

const ROOT = path.resolve(__dirname, "..");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

function startServer() {
  const seen = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/api/play") {
      const chunks = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        req.body = Buffer.concat(chunks).toString("utf8");
        if (req.method === "POST" && req.body) {
          try { seen.push(JSON.parse(req.body)); } catch (_) {}
        }
        handlePlay(req, res);
      });
      return;
    }
    if (url.pathname === "/api/stats") return handleStats(req, res);
    if (url.pathname === "/favicon.ico") {
      res.statusCode = 204;
      res.end();
      return;
    }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/stats") pathname = "/stats/index.html";
    const file = path.normalize(path.join(ROOT, pathname));
    if (!file.startsWith(ROOT)) {
      res.statusCode = 403;
      res.end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.statusCode = 404;
        res.end();
        return;
      }
      res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
      res.end(data);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, seen, port: server.address().port }));
  });
}

async function main() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    console.log("SKIP: play live — set BLOB_READ_WRITE_TOKEN to write a real visit");
    return;
  }
  const { chromium } = require(resolvePlaywright());
  const { server, seen, port } = await startServer();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 768, height: 1024 } });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  try {
    await page.addInitScript(() => {
      localStorage.setItem("lawson:muteVoice", "1");
      localStorage.setItem("lawson:muteSound", "1");
    });
    await page.goto("http://127.0.0.1:" + port + "/index.html", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      document.getElementById("splash")?.remove();
    });
    const before = await page.evaluate(async () => {
      const res = await fetch("/api/stats?site=lawson");
      return res.json();
    });
    const beforePop = ((before.games || []).find((game) => game.id === "pop")) || { plays: 0, totalMs: 0 };
    await page.locator('button[data-go="pop"]').click();
    await page.locator("#popGame.active").waitFor();
    await page.waitForTimeout(1200);
    await page.locator("#popGame [data-home]").click();
    await page.waitForFunction(() => document.getElementById("menu").classList.contains("active"));
    await page.waitForTimeout(500);
    const visit = seen.find((row) => row && row.gameId === "pop" && row.durationMs >= 500);
    if (!visit) throw new Error("the Pop visit never reached /api/play");
    const after = await page.evaluate(async () => {
      const res = await fetch("/api/stats?site=lawson");
      if (!res.ok) throw new Error("stats " + res.status);
      return res.json();
    });
    const pop = (after.games || []).find((game) => game.id === "pop");
    if (!pop) throw new Error("stats did not list pop: " + JSON.stringify(after));
    if (pop.plays < beforePop.plays + 1) throw new Error("plays did not increase: " + JSON.stringify(pop));
    if (pop.totalMs < beforePop.totalMs + 500) throw new Error("total time did not include the visit: " + JSON.stringify(pop));
    await page.goto("http://127.0.0.1:" + port + "/stats");
    await page.locator("#rows").getByText("pop", { exact: true }).waitFor();
    await deleteEvent("lawson", visit.eventId);
    const cleaned = await page.evaluate(async () => {
      const res = await fetch("/api/stats?site=lawson");
      return res.json();
    });
    const left = ((cleaned.games || []).find((game) => game.id === "pop")) || { plays: 0, totalMs: 0 };
    if (left.plays !== beforePop.plays) throw new Error("test visit was not removed");
    if (errors.length) throw new Error(errors.join("\n"));
    console.log("PASS: play live — pop visit landed (" + visit.durationMs + "ms, " + visit.deviceClass + ") and was read back");
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
