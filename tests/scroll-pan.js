// Menus and hubs scroll by touch. A game does not, and leaving the game
// gives the scroll back. Phone and tablet use real touch emulation.
// Run: node tests/scroll-pan.js
const path = require("node:path");

const { chromium } = require(resolvePlaywright());
function resolvePlaywright() {
  if (process.env.PLAYWRIGHT_MODULE) return process.env.PLAYWRIGHT_MODULE;
  try { return require.resolve("playwright"); } catch (_) { /* local install later */ }
  return "/opt/node22/lib/node_modules/playwright";
}

const ROOT = path.resolve(__dirname, "..");
const INDEX = "file://" + path.join(ROOT, "index.html");
const VIEWPORTS = [
  { name: "iphone", width: 390, height: 844, mobile: true },
  { name: "ipad-mini-portrait", width: 768, height: 1024, mobile: true },
  { name: "ipad-mini-landscape", width: 1024, height: 768, mobile: true },
  { name: "desktop", width: 1280, height: 800, mobile: false },
];

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function boot(browser, viewport) {
  const page = await browser.newPage({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: true,
    isMobile: viewport.mobile,
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.addInitScript(() => {
    try {
      localStorage.setItem("lawson:kidName", "Lawson");
      localStorage.setItem("lawson:dollhouse", JSON.stringify({ seen: true }));
      localStorage.setItem("lawson:muteVoice", "1");
      localStorage.setItem("lawson:muteSound", "1");
    } catch (_) {}
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(INDEX);
  await page.evaluate(() => {
    document.getElementById("splash")?.remove();
    document.querySelector(".welcome-toast")?.remove();
    if (window.__closeSettings) window.__closeSettings();
    window.Lawson.setVoiceMuted(true);
    window.Lawson.setSoundMuted(true);
    window.show("menu");
  });
  await sleep(60);
  return { page, errors };
}

async function swipe(page, x, y, dy) {
  const client = await page.context().newCDPSession(page);
  const steps = 8;
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: Math.round(x), y: Math.round(y), id: 1 }],
  });
  for (let i = 1; i <= steps; i++) {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: Math.round(x), y: Math.round(y + (dy * i) / steps), id: 1 }],
    });
    await sleep(16);
  }
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await client.detach();
  await sleep(40);
}

async function scrollOf(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    return {
      top: el.scrollTop,
      overflow: el.scrollHeight - el.clientHeight,
      pageY: window.scrollY,
    };
  }, selector);
}

async function expectTouchScroll(page, selector, viewport, failures, label) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (el) el.scrollTop = 0;
    window.scrollTo(0, 0);
  }, selector);
  const before = await scrollOf(page, selector);
  if (!before) {
    failures.push(viewport.name + " " + label + ": missing " + selector);
    return;
  }
  if (before.overflow < 40) {
    // A short page is fine when every control is on screen. It is the old
    // bug when the page is short because the extra cards are clipped.
    const clipped = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return "missing";
      const port = el.getBoundingClientRect();
      const hidden = [];
      el.querySelectorAll("button, [role='button']").forEach((card) => {
        if (card.closest("[hidden]")) return;
        const r = card.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return;
        if (r.bottom > port.bottom + 2 || r.right > port.right + 2) {
          hidden.push((card.getAttribute("aria-label") || card.textContent || "control").replace(/\s+/g, " ").trim().slice(0, 24));
        }
      });
      return hidden.slice(0, 4).join(", ");
    }, selector);
    if (clipped) {
      failures.push(viewport.name + " " + label + ": only " + before.overflow + "px to scroll and clipped: " + clipped);
    }
    return;
  }
  await swipe(page, viewport.width / 2, Math.round(viewport.height * 0.62), -320);
  const after = await scrollOf(page, selector);
  if (after.top - before.top < 30) {
    failures.push(viewport.name + " " + label + ": touch moved " + (after.top - before.top) + "px of " + before.overflow);
  }
}

async function main() {
  const browser = await chromium.launch();
  const failures = [];
  for (const viewport of VIEWPORTS) {
    const { page, errors } = await boot(browser, viewport);
    await expectTouchScroll(page, "#menu", viewport, failures, "menu");

    await page.evaluate(() => window.show("moreHub"));
    await sleep(40);
    const hub = await scrollOf(page, "#moreHub");
    if (hub && hub.overflow >= 40) {
      await expectTouchScroll(page, "#moreHub", viewport, failures, "more hub");
    }

    await page.evaluate(() => {
      const el = document.querySelector("#menu");
      if (el) el.scrollTop = 0;
      Object.values(window.Lawson.games).forEach((g) => g && g.stop && g.stop());
      const game = window.Lawson.games.pop;
      window.show(game.screen);
      game.start();
    });
    await sleep(80);
    const gameBefore = await scrollOf(page, "#popGame");
    await swipe(page, viewport.width / 2, Math.round(viewport.height * 0.55), -280);
    // A slide sets a short "this was not a tap" window. Wait it out, then
    // leave the way a finger would: tap Home.
    await sleep(450);
    const gameAfter = await scrollOf(page, "#popGame");
    if (!gameAfter || gameAfter.top > 1 || gameAfter.pageY > 1) {
      failures.push(viewport.name + " pop: page moved during play (" + JSON.stringify(gameAfter) + ")");
    }
    if (gameBefore && gameBefore.overflow > 2) {
      failures.push(viewport.name + " pop: playfield is " + gameBefore.overflow + "px taller than the screen");
    }

    await page.locator("#popGame .home-btn").click();
    await page.waitForFunction(() => document.body.classList.contains("on-menu"));
    await expectTouchScroll(page, "#menu", viewport, failures, "menu after leaving pop");

    if (!viewport.mobile) {
      await page.evaluate(() => { document.querySelector("#menu").scrollTop = 0; });
      await page.mouse.move(viewport.width / 2, Math.round(viewport.height * 0.5));
      await page.mouse.wheel(0, 500);
      await sleep(40);
      const wheeled = await scrollOf(page, "#menu");
      if (!wheeled || wheeled.top < 30) {
        failures.push("desktop menu: wheel moved " + (wheeled && wheeled.top));
      }
    }

    errors.forEach((err) => failures.push(viewport.name + " error: " + err));
    await page.close();
  }
  await browser.close();
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
  console.log("PASS: menus and hubs scroll by touch, games stay put, scroll returns after leaving a game");
}

main().catch((err) => { console.error(err); process.exit(1); });
