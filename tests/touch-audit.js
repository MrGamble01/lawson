// Touch targets, readable names, and sideways overflow on the four
// screens Lawson actually uses: iPhone, iPad mini, laptop, and desktop.
// Run: node tests/touch-audit.js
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
  { name: "iphone", width: 390, height: 844 },
  { name: "ipad-mini", width: 768, height: 1024 },
  { name: "laptop", width: 1280, height: 800 },
  { name: "desktop", width: 1440, height: 900 },
];
const HUBS = ["menu", "moreHub", "artHub", "musicHub", "townHub", "brainHub", "libraryHub", "numbersHub", "exploreHub"];
const ROOMS = ["kitchen", "craft", "music", "bathroom", "garden", "playroom", "bedroom"];

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function boot(browser, viewport) {
  const page = await browser.newPage({ viewport });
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
    window.show("menu");
  });
  return { page, errors };
}

async function measure(page) {
  return page.evaluate(() => {
    const problems = [];
    const scroll = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    if (scroll > 1) problems.push("page scrolls sideways by " + scroll + "px");
    const readable = (s) => /[\p{L}\p{N}]/u.test(String(s || "").replace(/[‍️]/g, ""));
    const nameOf = (el) => {
      const byId = el.getAttribute("aria-labelledby");
      if (byId) return byId.split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || "").join(" ");
      return el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent || "";
    };
    const visible = (el) => {
      if (el.closest("[hidden]")) return false;
      if (el.getAttribute("aria-hidden") === "true") return false;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
      const rect = el.getBoundingClientRect();
      return rect.width >= 2 && rect.height >= 2;
    };
    const overlay = document.getElementById("settingsOverlay");
    const settingsOpen = overlay && overlay.classList.contains("open");
    const roots = [];
    if (settingsOpen) roots.push(overlay);
    else {
      const active = document.querySelector(".screen.active");
      const header = document.querySelector("header");
      if (active) roots.push(active);
      if (header) roots.push(header);
    }
    roots.forEach((root) => {
      root.querySelectorAll("button, [role='button']").forEach((el) => {
        if (!visible(el)) return;
        const rect = el.getBoundingClientRect();
        const label = (nameOf(el) || el.id || el.className || "button").toString().replace(/\s+/g, " ").trim().slice(0, 48);
        const onScreen = rect.left < window.innerWidth - 8 && rect.right > 8
          && rect.top < window.innerHeight - 8 && rect.bottom > 8;
        if (onScreen && (Math.round(rect.width) < 44 || Math.round(rect.height) < 44)) {
          problems.push(label + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
        }
        if (!readable(nameOf(el))) problems.push(label + " has no readable name");
        let font = parseFloat(getComputedStyle(el).fontSize) || 0;
        el.querySelectorAll("span, p").forEach((node) => {
          if (!readable(node.textContent)) return;
          const size = parseFloat(getComputedStyle(node).fontSize) || font;
          if (size < font) font = size;
        });
        if (onScreen && readable(nameOf(el)) && font < 12) problems.push(label + " text is " + font + "px");
        if (rect.left < -1 || rect.right > window.innerWidth + 1) {
          problems.push(label + " sits past the screen edge");
        }
      });
    });
    return problems.slice(0, 8);
  });
}

async function openHub(page, id) {
  await page.evaluate((hub) => {
    Object.values(window.Lawson.games).forEach((g) => g && g.stop && g.stop());
    if (window.__closeSettings) window.__closeSettings();
    window.show(hub);
  }, id);
  await sleep(40);
}

async function openGame(page, id) {
  await page.evaluate((gameId) => {
    Object.values(window.Lawson.games).forEach((g) => g && g.stop && g.stop());
    if (window.__closeSettings) window.__closeSettings();
    const game = window.Lawson.games[gameId];
    window.show(game.screen);
    game.start();
  }, id);
  await sleep(60);
}

async function seedStats(page) {
  await page.evaluate(() => {
    let t = 1700000000000;
    window.LawsonPlay._setNow(() => t);
    window.LawsonPlay.reset();
    ["pop", "whack", "find", "cook", "garden"].forEach((id) => {
      window.LawsonPlay.enter(id, "");
      t += 800;
    });
    window.LawsonPlay.enter("dollhouse", "Kitchen");
    t += 800;
    ["Craft Room", "Music Room", "Bathroom", "Fairy Tail Garden", "Playroom", "Bedroom"].forEach((mode) => {
      window.LawsonPlay.setMode(mode);
      t += 800;
    });
    window.LawsonPlay.leave();
    window.LawsonPlay._setNow(() => Date.now());
  });
}

async function main() {
  const browser = await chromium.launch();
  const failures = [];
  for (const viewport of VIEWPORTS) {
    const { page, errors } = await boot(browser, viewport);
    const note = async (where) => {
      const problems = await measure(page);
      problems.forEach((problem) => failures.push(viewport.name + " " + where + ": " + problem));
    };
    for (const hub of HUBS) {
      await openHub(page, hub);
      await note(hub);
    }
    await seedStats(page);
    await page.evaluate(() => { window.__openSettings(); window.__openSettings && document.getElementById("settingsPlay").click(); });
    await page.locator("#playAgain button").first().waitFor();
    await note("play stats");
    const badges = await page.locator(".play-milestone").allTextContents();
    if (!badges.includes("First game") || !badges.includes("5 games") || !badges.includes("All rooms")) {
      failures.push(viewport.name + " play stats: milestones missing (" + badges.join(", ") + ")");
    }
    await page.evaluate(() => new Promise((resolve) => {
      const done = () => { window.removeEventListener("popstate", done); resolve(); };
      window.addEventListener("popstate", done);
      window.__closeSettings();
    }));

    await openGame(page, "dollhouse");
    await page.locator("#dollhouseStage[data-view='hub']").waitFor();
    await note("dollhouse hub");
    for (const room of ROOMS) {
      await page.locator("#dollhouseStage button[data-room='" + room + "']").click();
      await page.locator("#dollhouseStage[data-view='" + room + "']").waitFor();
      await note("dollhouse " + room);
      await page.locator("#dollhouseStage button[aria-label='Back to Dollhouse']").click();
      await page.locator("#dollhouseStage[data-view='hub']").waitFor();
    }

    await openGame(page, "animaltrain");
    await page.locator("#animalTrainDock button[aria-label='Bear']").click();
    await page.locator("#animalTrainDock button[aria-label='Puppy']").click();
    await page.locator("#animalTrainDock button[aria-label='Bunny']").click();
    await note("animal train");
    const tiny = await page.evaluate(() => {
      const problems = [];
      document.querySelectorAll("#animalTrainDock .at-animal, #animalTrainDock .at-whistle, #animalTrainGame .at-mode").forEach((el) => {
        const rect = el.getBoundingClientRect();
        const name = el.getAttribute("aria-label") || "control";
        if (rect.width < 64 || rect.height < 64) problems.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      });
      return problems;
    });
    tiny.forEach((problem) => failures.push(viewport.name + " animal train: " + problem));

    await openGame(page, "oceanfriends");
    await page.locator("#oceanFriendsDock button[aria-label='Sea Turtle']").click();
    await page.locator("#oceanFriendsDock button[aria-label='Whale']").click();
    await note("ocean friends");
    const oceanTiny = await page.evaluate(() => {
      const problems = [];
      document.querySelectorAll("#oceanFriendsDock .of-friend, #oceanFriendsGame .of-mode").forEach((el) => {
        const rect = el.getBoundingClientRect();
        const name = el.getAttribute("aria-label") || "control";
        if (rect.width < 64 || rect.height < 64) problems.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      });
      return problems;
    });
    oceanTiny.forEach((problem) => failures.push(viewport.name + " ocean friends: " + problem));

    await openGame(page, "garden");
    const sunHit = await page.evaluate(() => {
      const sun = document.getElementById("gardenSun");
      if (!sun) return false;
      const rect = sun.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return !!(hit && (hit === sun || sun.contains(hit)));
    });
    if (!sunHit) failures.push(viewport.name + " garden: the sun does not receive a tap");
    const insects = await page.evaluate(() => {
      const blocked = [];
      document.querySelectorAll(".garden-bee, .garden-butterfly").forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.width < 8 || rect.bottom < 8 || rect.top > window.innerHeight - 8) return;
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        if (!(hit && (el.contains(hit) || hit.closest("button") === el))) {
          blocked.push(el.getAttribute("aria-label") || "insect");
        }
      });
      return blocked;
    });
    insects.forEach((name) => failures.push(viewport.name + " garden: " + name + " does not receive a tap"));

    if (viewport.name === "ipad-mini" || viewport.name === "laptop" || viewport.name === "desktop" || viewport.name === "iphone") {
      await openGame(page, "farm");
      const farmBlocked = await page.evaluate((name) => {
        const misses = [];
        const blocked = (sel, reject) => [...document.querySelectorAll(sel)].filter((el) => {
          const rect = el.getBoundingClientRect();
          if (rect.width < 2) return false;
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return reject(el, hit);
        }).length;
        if (name === "ipad-mini") {
          const fish = blocked(".farm-fish", (el, hit) => !(hit && (el.contains(hit) || !hit.closest(".farm-tractor, .farm-tools"))));
          if (fish) misses.push(fish + " fish sit under the tractor or the tools");
          const eggs = blocked(".farm-egg", (el, hit) => {
            const owner = hit && hit.closest(".farm-egg");
            return !(owner === el || (hit && el.contains(hit)));
          });
          if (eggs) misses.push(eggs + " eggs sit on another egg");
        }
        if (name === "laptop" || name === "desktop") {
          const eggs = blocked(".farm-egg", (el, hit) => {
            const owner = hit && hit.closest(".farm-egg");
            return !(owner === el || (hit && el.contains(hit)));
          });
          if (eggs) misses.push(eggs + " eggs sit on another egg");
        }
        if (name === "iphone") {
          const fish = blocked(".farm-fish", (el, hit) => hit && hit.closest(".farm-tractor, .farm-tools"));
          if (fish) misses.push(fish + " fish sit under the tractor or the tools");
        }
        return misses;
      }, viewport.name);
      farmBlocked.forEach((miss) => failures.push(viewport.name + " farm: " + miss));
    }

    if (viewport.name === "iphone") {
      const land = await boot(browser, { name: "phone-land", width: 896, height: 414 });
      await openGame(land.page, "farm");
      const landMisses = await land.page.evaluate(() => {
        const misses = [];
        const count = (sel, ok) => [...document.querySelectorAll(sel)].filter((el) => {
          const rect = el.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return !ok(el, hit);
        }).length;
        const apples = count(".farm-apple", (el, hit) => hit && (el.contains(hit) || hit.closest(".farm-apple") === el));
        if (apples) misses.push(apples + " apples sit under the score");
        const eggs = count(".farm-egg", (el, hit) => hit && (el.contains(hit) || hit.closest(".farm-egg") === el));
        if (eggs) misses.push(eggs + " eggs sit on an animal");
        const ducks = count(".farm-duck", (el, hit) => hit && (el.contains(hit) || hit.closest(".farm-duck") === el));
        if (ducks) misses.push(ducks + " ducks sit under the tool tray");
        const sun = document.getElementById("farmSunMoon");
        const rect = sun.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        if (!(hit && (sun.contains(hit) || hit.closest("#farmSunMoon") === sun))) misses.push("the sun sits under the horse");
        return misses;
      });
      landMisses.forEach((miss) => failures.push("phone-land farm: " + miss));
      await land.page.close();

      const narrow = await boot(browser, { name: "phone-812", width: 812, height: 375 });
      await openGame(narrow.page, "farm");
      const narrowMisses = await narrow.page.evaluate(() => {
        const misses = [];
        const count = (sel) => [...document.querySelectorAll(sel)].filter((el) => {
          const rect = el.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return !(hit && (el.contains(hit) || hit.closest("button") === el));
        }).length;
        const apples = count(".farm-apple");
        if (apples) misses.push(apples + " apples sit under the header");
        const eggs = count(".farm-egg");
        if (eggs) misses.push(eggs + " eggs sit on an animal");
        return misses;
      });
      narrowMisses.forEach((miss) => failures.push("phone-812 farm: " + miss));
      await narrow.page.close();
    }

    if (viewport.name === "iphone") {
      const land = await boot(browser, { name: "phone-land", width: 896, height: 414 });
      await openGame(land.page, "train");
      const trainMisses = await land.page.evaluate(() => {
        const misses = [];
        const blocked = (el) => {
          const rect = el.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return !(hit && (el.contains(hit) || hit.closest("button") === el));
        };
        const station = document.querySelector(".train-station");
        const engine = document.querySelector(".train-engine");
        if ([station, engine].filter(blocked).length) misses.push("the first station or the engine does not receive a tap");
        const sun = document.getElementById("trainSun");
        if (blocked(sun)) misses.push("the sun does not receive a tap");
        const clouds = [...document.querySelectorAll(".train-cloud")].filter(blocked).length;
        if (clouds) misses.push(clouds + " clouds do not receive a tap");
        return misses;
      });
      trainMisses.forEach((miss) => failures.push("phone-land train: " + miss));
      await land.page.close();
    }

    if (viewport.name === "laptop") {
      const land = await boot(browser, { name: "phone-land", width: 896, height: 414 });
      await openGame(land.page, "icecream");
      const iceBlocked = await land.page.evaluate(() => {
        return [...document.querySelectorAll(".icecream-tub, .icecream-eat")].filter((el) => {
          const rect = el.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return !(hit && (el.contains(hit) || hit.closest("button") === el));
        }).length;
      });
      if (iceBlocked) failures.push("phone-land icecream: " + iceBlocked + " scoops or Eat sit under the cone");
      await land.page.close();
    }

    if (viewport.name === "iphone") {
      const land = await boot(browser, { name: "phone-land", width: 896, height: 414 });
      await openGame(land.page, "find");
      const piled = await land.page.evaluate(() => {
        return [...document.querySelectorAll("#findStage .find-item")].filter((el) => {
          const rect = el.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return !(hit && (el.contains(hit) || hit.closest("button") === el));
        }).length;
      });
      if (piled) failures.push("phone-land find: " + piled + " pictures sit on another picture");
      await openGame(land.page, "pokequiz");
      const quizCut = await land.page.evaluate(() => {
        return [...document.querySelectorAll("#pokequizGame .pokequiz-btn")].filter((el) => {
          const rect = el.getBoundingClientRect();
          if (rect.bottom > window.innerHeight - 1 || rect.top < 1) return true;
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return !(hit && (el.contains(hit) || hit.closest("button") === el));
        }).length;
      });
      if (quizCut) failures.push("phone-land who's that: " + quizCut + " choices sit past the screen");
      await land.page.close();

      const tiny = await boot(browser, { name: "phone-568", width: 568, height: 320 });
      await openGame(tiny.page, "find");
      const tinyPiled = await tiny.page.evaluate(() => {
        return [...document.querySelectorAll("#findStage .find-item")].filter((el) => {
          const rect = el.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return !(hit && (el.contains(hit) || hit.closest("button") === el));
        }).length;
      });
      if (tinyPiled) failures.push("phone-568 find: " + tinyPiled + " pictures sit on another picture");
      await tiny.page.close();
    }

    const games = await page.evaluate(() => Object.keys(window.Lawson.games).filter((id) => id !== "dollhouse"));
    for (const id of games) {
      await openGame(page, id);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) failures.push(viewport.name + " " + id + ": page scrolls sideways by " + overflow + "px");
    }
    errors.forEach((err) => failures.push(viewport.name + " error: " + err));
    await page.close();
  }

  const phone = await boot(browser, { name: "phone-414", width: 414, height: 896 });
  await openGame(phone.page, "farm");
  const horseHit = await phone.page.evaluate(() => {
    const horse = document.querySelector(".farm-horse");
    const rect = horse.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return !!(hit && (hit === horse || horse.contains(hit)));
  });
  if (!horseHit) failures.push("phone-414 farm: the horse does not receive a tap");
  phone.errors.forEach((err) => failures.push("phone-414 error: " + err));
  await phone.page.close();

  const land = await boot(browser, { name: "ipad-landscape", width: 1024, height: 768 });
  await openGame(land.page, "farm");
  const pigHit = await land.page.evaluate(() => {
    const pig = document.querySelector(".farm-pig");
    const rect = pig.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return !!(hit && (hit === pig || pig.contains(hit)));
  });
  if (!pigHit) failures.push("ipad-landscape farm: the pig does not receive a tap");
  await openGame(land.page, "garden");
  const landSun = await land.page.evaluate(() => {
    const sun = document.getElementById("gardenSun");
    const rect = sun.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return !!(hit && (hit === sun || sun.contains(hit)));
  });
  if (!landSun) failures.push("ipad-landscape garden: the sun does not receive a tap");
  const shortTablet = await boot(browser, { name: "tablet-900", width: 900, height: 700 });
  await openGame(shortTablet.page, "garden");
  const shortSun = await shortTablet.page.evaluate(() => {
    const sun = document.getElementById("gardenSun");
    const rect = sun.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return !!(hit && (hit === sun || sun.contains(hit)));
  });
  if (!shortSun) failures.push("tablet-900 garden: the sun sits on a pot");
  shortTablet.errors.forEach((err) => failures.push("tablet-900 error: " + err));
  await shortTablet.page.close();
  land.errors.forEach((err) => failures.push("ipad-landscape error: " + err));
  await land.page.close();

  const phoneLand = await boot(browser, { name: "phone-landscape", width: 896, height: 414 });
  await openGame(phoneLand.page, "garden");
  const phoneLandMiss = await phoneLand.page.evaluate(() => {
    const misses = [];
    const sun = document.getElementById("gardenSun");
    const rect = sun.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (!(hit && (hit === sun || sun.contains(hit)))) misses.push("the sun does not receive a tap");
    document.querySelectorAll("#gardenGame button, #gardenGame .badge").forEach((el) => {
      const label = el.getAttribute("aria-label") || el.id || "";
      if (!/^(Home|Cloud|Watering can)$/.test(label) && !el.classList.contains("badge")) return;
      const box = el.getBoundingClientRect();
      if (box.width < 8 || box.height < 8) return;
      const node = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (node && node.closest(".garden-pot-wrap")) misses.push((label || "badge") + " is covered by a pot");
    });
    return misses;
  });
  phoneLandMiss.forEach((miss) => failures.push("phone-landscape garden: " + miss));
  phoneLand.errors.forEach((err) => failures.push("phone-landscape error: " + err));
  await phoneLand.page.close();

  const narrowPhone = await boot(browser, { name: "phone-667", width: 667, height: 375 });
  await openGame(narrowPhone.page, "garden");
  const narrowSun = await narrowPhone.page.evaluate(() => {
    const sun = document.getElementById("gardenSun");
    const rect = sun.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return !!(hit && (hit === sun || sun.contains(hit)));
  });
  if (!narrowSun) failures.push("phone-667 garden: the sun sits under the score");
  narrowPhone.errors.forEach((err) => failures.push("phone-667 error: " + err));
  await narrowPhone.page.close();

  await browser.close();
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
  console.log("PASS: touch audit — 44px targets, readable labels, no sideways overflow on four screens");
}

main().catch((err) => { console.error(err); process.exit(1); });
