// Game screens stay inside the viewport. A toddler's drag must not scroll
// the page. Menus, hubs, the sticker book, and the horizontal trays are
// the lists that still scroll, inside their own box.
// On an iPad mini, every on-screen control is at least 60px. Coloring-page
// regions stay the shape of the picture.
// Run: node tests/viewport-fit.js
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
  { name: "ipad-mini-portrait", width: 768, height: 1024, minTap: 60 },
  { name: "ipad-mini-landscape", width: 1024, height: 768, minTap: 60 },
  { name: "iphone", width: 390, height: 844, minTap: 0 },
  { name: "iphone-se", width: 375, height: 667, minTap: 0 },
];
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function boot(browser, viewport) {
  const page = await browser.newPage({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.addInitScript(() => {
    try {
      localStorage.setItem("lawson:kidName", "Lawson");
      localStorage.setItem("lawson:dollhouse", JSON.stringify({ seen: true }));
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
  });
  return { page, errors };
}

async function openGame(page, id) {
  await page.evaluate((gameId) => {
    Object.values(window.Lawson.games).forEach((g) => g && g.stop && g.stop());
    if (window.__closeSettings) window.__closeSettings();
    const game = window.Lawson.games[gameId];
    window.show(game.screen);
    game.start();
  }, id);
  await sleep(120);
}

async function measure(page, minTap, gameId) {
  return page.evaluate(({ minTap: tap, gameId: id }) => {
    const problems = [];
    const doc = document.documentElement;
    const screen = document.querySelector(".screen.active");
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pageX = Math.max(doc.scrollWidth, document.body.scrollWidth) - vw;
    const pageY = Math.max(doc.scrollHeight, document.body.scrollHeight) - vh;
    if (pageX > 2) problems.push("page is " + pageX + "px wider than the viewport");
    if (pageY > 2) problems.push("page is " + pageY + "px taller than the viewport");
    if (screen) {
      const extraX = screen.scrollWidth - screen.clientWidth;
      const extraY = screen.scrollHeight - screen.clientHeight;
      if (extraX > 2) problems.push("game is " + extraX + "px wider than its screen");
      if (extraY > 2) problems.push("game is " + extraY + "px taller than its screen");
      const touch = getComputedStyle(screen).touchAction;
      const scrollsInside = id === "scene" || id === "icecream" || id === "stickers";
      if (!scrollsInside && touch !== "none") problems.push("game touch-action is " + touch);
      if (getComputedStyle(screen).overscrollBehaviorY !== "none" && getComputedStyle(screen).overscrollBehavior !== "none") {
        problems.push("game overscroll is " + getComputedStyle(screen).overscrollBehavior);
      }
    }
    if (tap > 0) {
      const roots = [screen, document.querySelector("header")].filter(Boolean);
      const seen = [];
      roots.forEach((root) => {
        root.querySelectorAll("button, [role='button']").forEach((el) => {
          if (el.closest("[hidden]")) return;
          if (el.classList.contains("region")) return;
          const style = getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden") return;
          const rect = el.getBoundingClientRect();
          if (rect.width < 2 || rect.height < 2) return;
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          if (cx < 0 || cy < 0 || cx > vw || cy > vh) return;
          if (Math.round(rect.width) < tap || Math.round(rect.height) < tap) {
            const label = (el.getAttribute("aria-label") || el.textContent || el.id || "control").replace(/\s+/g, " ").trim().slice(0, 40);
            seen.push(label + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
          }
        });
      });
      seen.slice(0, 6).forEach((item) => problems.push(item));
    }
    return problems;
  }, { minTap, gameId });
}

async function main() {
  const browser = await chromium.launch();
  const failures = [];
  for (const viewport of VIEWPORTS) {
    const { page, errors } = await boot(browser, viewport);
    const games = await page.evaluate(() => Object.keys(window.Lawson.games));
    for (const id of games) {
      await openGame(page, id);
      const problems = await measure(page, viewport.minTap, id);
      await page.mouse.move(Math.round(viewport.width / 2), Math.round(viewport.height / 2));
      await page.mouse.wheel(0, 400);
      await page.evaluate(() => window.scrollTo(0, 300));
      const moved = await page.evaluate(() => ({
        y: window.scrollY,
        screen: document.querySelector(".screen.active") ? document.querySelector(".screen.active").scrollTop : 0,
      }));
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        const active = document.querySelector(".screen.active");
        if (active) active.scrollTop = 0;
      });
      if (moved.y > 1 || moved.screen > 1) problems.push("page moved when dragged");
      problems.forEach((problem) => failures.push(viewport.name + " " + id + ": " + problem));
    }
    errors.forEach((err) => failures.push(viewport.name + " error: " + err));
    await page.close();
  }
  // True iPad mini CSS pixels: 744×1133 portrait and 1133×744 landscape.
  // Landscape sits past the 1100px iPad rules, so these games plus
  // Dollhouse are checked at the sizes Lawson actually holds.
  const MINI = [
    { name: "ipad-mini-744-portrait", width: 744, height: 1133, minTap: 60 },
    { name: "ipad-mini-1133-landscape", width: 1133, height: 744, minTap: 60 },
  ];
  const SCOPED = ["blocks", "scene", "stickers", "farm", "cook", "dollhouse", "cupcakes", "icecream", "picnic", "zoo", "garden", "doodle", "balloons", "boats", "color", "kites", "music", "piano", "count", "dots", "find", "hats", "howmany", "listen", "mail", "match", "memory", "mix", "pattern", "peekaboo", "pokequiz", "pokerace", "shadows", "sky", "socks", "story", "train"];
  for (const viewport of MINI) {
    const { page, errors } = await boot(browser, viewport);
    for (const id of SCOPED) {
      await openGame(page, id);
      const problems = await measure(page, viewport.minTap, id);
      problems.forEach((problem) => failures.push(viewport.name + " " + id + ": " + problem));
    }
    errors.forEach((err) => failures.push(viewport.name + " error: " + err));
    await page.close();
  }
  await browser.close();
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
  console.log("PASS: game screens fit the viewport — no page scroll, 60px targets on iPad mini");
}

main().catch((err) => { console.error(err); process.exit(1); });
