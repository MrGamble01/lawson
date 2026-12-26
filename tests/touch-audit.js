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

    const games = await page.evaluate(() => Object.keys(window.Lawson.games).filter((id) => id !== "dollhouse"));
    for (const id of games) {
      await openGame(page, id);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) failures.push(viewport.name + " " + id + ": page scrolls sideways by " + overflow + "px");
    }
    if (viewport.name === "iphone") {
      await openGame(page, "kites");
      const kiteTops = await page.evaluate(() => [...document.querySelectorAll("#kitesChoices .kites-btn")].map((el) => Math.round(el.getBoundingClientRect().top)));
      if (kiteTops.length === 3 && kiteTops.some((top) => Math.abs(top - kiteTops[0]) > 8)) {
        failures.push("iphone kites: a kite wrapped onto a second row");
      }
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
  const landFarm = await land.page.evaluate(() => {
    const misses = [];
    const check = (el, name) => {
      if (!el) { misses.push(name + " is missing"); return; }
      const rect = el.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (!(hit && (hit === el || el.contains(hit)))) misses.push(name + " does not receive a tap");
      if (rect.right > window.innerWidth + 1 || rect.bottom > window.innerHeight + 1) misses.push(name + " is cut off");
    };
    document.querySelectorAll(".farm-fish").forEach((el, i) => check(el, "fish " + (i + 1)));
    document.querySelectorAll(".farm-duck").forEach((el, i) => check(el, "duck " + (i + 1)));
    document.querySelectorAll(".farm-chicken").forEach((el, i) => check(el, "chicken " + (i + 1)));
    check(document.querySelector(".farm-tractor"), "the tractor");
    return misses;
  });
  landFarm.forEach((miss) => failures.push("ipad-landscape farm: " + miss));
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

  const miniLand = await boot(browser, { name: "ipad-mini-1133", width: 1133, height: 744 });
  await openGame(miniLand.page, "farm");
  const miniFarm = await miniLand.page.evaluate(() => {
    const misses = [];
    const check = (el, name) => {
      if (!el) { misses.push(name + " is missing"); return; }
      const rect = el.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (!(hit && (hit === el || el.contains(hit)))) misses.push(name + " does not receive a tap");
      if (rect.right > window.innerWidth + 1 || rect.bottom > window.innerHeight + 1) misses.push(name + " is cut off");
      if (Math.round(rect.width) < 60 || Math.round(rect.height) < 60) {
        misses.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      }
    };
    document.querySelectorAll(".farm-fish").forEach((el, i) => check(el, "fish " + (i + 1)));
    document.querySelectorAll(".farm-duck").forEach((el, i) => check(el, "duck " + (i + 1)));
    document.querySelectorAll(".farm-chicken").forEach((el, i) => check(el, "chicken " + (i + 1)));
    document.querySelectorAll(".farm-egg").forEach((el, i) => check(el, "egg " + (i + 1)));
    document.querySelectorAll(".farm-apple").forEach((el, i) => check(el, "apple " + (i + 1)));
    document.querySelectorAll(".farm-tool").forEach((el) => check(el, el.getAttribute("aria-label") || "tool"));
    check(document.querySelector(".farm-tractor"), "the tractor");
    check(document.querySelector(".farm-pig"), "the pig");
    return misses;
  });
  miniFarm.forEach((miss) => failures.push("ipad-mini-1133 farm: " + miss));
  await openGame(miniLand.page, "blocks");
  const miniBlocks = await miniLand.page.evaluate(() => {
    const sample = document.getElementById("blocksSample");
    const btn = document.querySelector("#blocksChoices .block-btn");
    const misses = [];
    if (!sample || sample.getBoundingClientRect().width < 180) misses.push("the sample stayed phone-sized");
    if (!btn || btn.getBoundingClientRect().width < 160) misses.push("a choice stayed phone-sized");
    return misses;
  });
  miniBlocks.forEach((miss) => failures.push("ipad-mini-1133 blocks: " + miss));
  await openGame(miniLand.page, "cook");
  const miniCook = await miniLand.page.evaluate(() => {
    const tool = document.getElementById("cookBatter");
    const rect = tool.getBoundingClientRect();
    return (rect.width < 96 || rect.height < 96) ? ["batter is " + Math.round(rect.width) + "×" + Math.round(rect.height)] : [];
  });
  miniCook.forEach((miss) => failures.push("ipad-mini-1133 cook: " + miss));
  await openGame(miniLand.page, "scene");
  const miniScene = await miniLand.page.evaluate(() => {
    const sticker = document.querySelector(".scene-sticker-source");
    const rect = sticker.getBoundingClientRect();
    return (rect.width < 80 || rect.height < 80) ? ["tray sticker is " + Math.round(rect.width) + "×" + Math.round(rect.height)] : [];
  });
  miniScene.forEach((miss) => failures.push("ipad-mini-1133 scene: " + miss));
  await openGame(miniLand.page, "stickers");
  const miniStickers = await miniLand.page.evaluate(() => {
    const card = document.querySelector(".sticker-card");
    const count = document.querySelector(".stickers-count");
    const misses = [];
    if (!card || card.getBoundingClientRect().height < 120) misses.push("a sticker card stayed short");
    if (!count || count.getBoundingClientRect().height < 60) misses.push("the count stayed short");
    return misses;
  });
  miniStickers.forEach((miss) => failures.push("ipad-mini-1133 stickers: " + miss));
  await openGame(miniLand.page, "dollhouse");
  await miniLand.page.locator("#dollhouseStage[data-view='hub']").waitFor();
  const miniDoll = await measure(miniLand.page);
  miniDoll.forEach((problem) => failures.push("ipad-mini-1133 dollhouse: " + problem));
  await openGame(miniLand.page, "cupcakes");
  const miniCupcakes = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#cupcakesChoices .cupcakes-btn");
    return (!btn || btn.getBoundingClientRect().width < 160) ? ["a choice stayed phone-sized"] : [];
  });
  miniCupcakes.forEach((miss) => failures.push("ipad-mini-1133 cupcakes: " + miss));
  await openGame(miniLand.page, "picnic");
  const miniPicnic = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#picnicChoices .picnic-btn");
    return (!btn || btn.getBoundingClientRect().width < 160) ? ["a choice stayed phone-sized"] : [];
  });
  miniPicnic.forEach((miss) => failures.push("ipad-mini-1133 picnic: " + miss));
  await openGame(miniLand.page, "zoo");
  const miniZoo = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#zooChoices .zoo-btn");
    return (!btn || btn.getBoundingClientRect().width < 160) ? ["a choice stayed phone-sized"] : [];
  });
  miniZoo.forEach((miss) => failures.push("ipad-mini-1133 zoo: " + miss));
  await openGame(miniLand.page, "icecream");
  const miniIce = await miniLand.page.evaluate(() => {
    const misses = [];
    document.querySelectorAll(".icecream-tub, .icecream-topping-source").forEach((el) => {
      const rect = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || "scoop";
      if (rect.width < 60 || rect.height < 60) misses.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (!(hit && (el.contains(hit) || hit.closest("button") === el))) misses.push(name + " does not receive a tap");
    });
    return misses;
  });
  miniIce.forEach((miss) => failures.push("ipad-mini-1133 icecream: " + miss));
  await miniLand.page.evaluate(() => {
    ["vanilla", "chocolate", "strawberry"].forEach((flavor) => {
      const tub = [...document.querySelectorAll(".icecream-tub")].find((el) => el.dataset.flavor === flavor);
      if (tub) tub.click();
    });
  });
  await sleep(80);
  const miniIceStack = await miniLand.page.evaluate(() => {
    const misses = [];
    document.querySelectorAll(".icecream-tub, .icecream-topping-source").forEach((el) => {
      const rect = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || "scoop";
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (!(hit && (el.contains(hit) || hit.closest("button") === el))) misses.push(name + " sits under a scoop");
    });
    return misses;
  });
  miniIceStack.forEach((miss) => failures.push("ipad-mini-1133 icecream: " + miss));
  await openGame(miniLand.page, "garden");
  const miniGarden = await miniLand.page.evaluate(() => {
    const misses = [];
    const sun = document.getElementById("gardenSun");
    const rect = sun.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (!(hit && (hit === sun || sun.contains(hit)))) misses.push("the sun does not receive a tap");
    document.querySelectorAll(".garden-cloud, .garden-bee, .garden-butterfly, .garden-tool, .garden-pot-wrap").forEach((el) => {
      const box = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || "garden control";
      if (box.width < 8 || box.bottom < 8 || box.top > window.innerHeight - 8) return;
      if (Math.round(box.width) < 60 || Math.round(box.height) < 60) {
        misses.push(name + " is " + Math.round(box.width) + "×" + Math.round(box.height));
      }
      const node = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (!(node && (el.contains(node) || node.closest("button") === el))) misses.push(name + " does not receive a tap");
    });
    return misses.slice(0, 8);
  });
  miniGarden.forEach((miss) => failures.push("ipad-mini-1133 garden: " + miss));
  await openGame(miniLand.page, "doodle");
  const miniDoodle = await miniLand.page.evaluate(() => {
    const misses = [];
    const stamp = document.getElementById("doodleStamp");
    const eraser = [...document.querySelectorAll(".doodle-brush")].find((el) => el.getAttribute("aria-label") === "Eraser");
    const boxes = [];
    document.querySelectorAll("#doodleGame .doodle-tool, #doodleGame .doodle-brush, #doodleGame .doodle-size").forEach((el) => {
      const rect = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || "doodle control";
      if (Math.round(rect.width) < 60 || Math.round(rect.height) < 60) {
        misses.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      }
      boxes.push({ name, l: rect.left, t: rect.top, r: rect.right, b: rect.bottom });
    });
    if (stamp && eraser) {
      const a = stamp.getBoundingClientRect();
      const b = eraser.getBoundingClientRect();
      if (!(a.right <= b.left + 1 || a.left >= b.right - 1 || a.bottom <= b.top + 1 || a.top >= b.bottom - 1)) {
        misses.push("Eraser overlaps Stamp");
      }
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (!(a.r <= b.l + 1 || a.l >= b.r - 1 || a.b <= b.t + 1 || a.t >= b.b - 1)) {
          misses.push(a.name + " overlaps " + b.name);
        }
      }
    }
    return misses.slice(0, 8);
  });
  miniDoodle.forEach((miss) => failures.push("ipad-mini-1133 doodle: " + miss));
  await openGame(miniLand.page, "kites");
  const miniKites = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#kitesChoices .kites-btn");
    return (!btn || btn.getBoundingClientRect().width < 160) ? ["a kite stayed phone-sized"] : [];
  });
  miniKites.forEach((miss) => failures.push("ipad-mini-1133 kites: " + miss));
  await openGame(miniLand.page, "balloons");
  const miniBalloons = await miniLand.page.evaluate(() => {
    const choices = document.getElementById("balloonsChoices");
    choices.classList.remove("balloons-choices--easy");
    const btn = choices.querySelector(".balloons-btn");
    const sample = document.getElementById("balloonsSample");
    const misses = [];
    if (!btn || btn.getBoundingClientRect().width < 160) misses.push("a balloon stayed phone-sized");
    if (!sample || sample.getBoundingClientRect().width < 180) misses.push("the sample stayed phone-sized");
    return misses;
  });
  miniBalloons.forEach((miss) => failures.push("ipad-mini-1133 balloons: " + miss));
  await openGame(miniLand.page, "boats");
  const miniBoats = await miniLand.page.evaluate(() => {
    const choices = document.getElementById("boatsChoices");
    choices.classList.remove("boats-choices--easy");
    const btn = choices.querySelector(".boat-btn");
    const water = document.getElementById("boatsWater");
    const misses = [];
    if (!btn || btn.getBoundingClientRect().width < 160) misses.push("a boat stayed phone-sized");
    if (!water || water.getBoundingClientRect().width < 180) misses.push("the water stayed phone-sized");
    return misses;
  });
  miniBoats.forEach((miss) => failures.push("ipad-mini-1133 boats: " + miss));
  await openGame(miniLand.page, "color");
  const miniColor = await miniLand.page.evaluate(() => {
    const misses = [];
    document.querySelectorAll("#colorGame .color-tool, #colorGame .color-swatch").forEach((el) => {
      const rect = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || "color control";
      if (Math.round(rect.width) < 60 || Math.round(rect.height) < 60) {
        misses.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      }
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (!(hit && (el.contains(hit) || hit.closest("button") === el))) misses.push(name + " does not receive a tap");
    });
    return misses.slice(0, 8);
  });
  miniColor.forEach((miss) => failures.push("ipad-mini-1133 color: " + miss));
  await openGame(miniLand.page, "music");
  const miniMusic = await miniLand.page.evaluate(() => {
    const misses = [];
    const screen = document.getElementById("musicGame");
    if (screen.scrollHeight - screen.clientHeight > 2) misses.push("the studio is taller than its screen");
    document.querySelectorAll("#musicGame .music-drum, #musicGame .music-bell, #musicGame .music-xylo-bar, #musicGame .music-song-btn").forEach((el) => {
      const rect = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || "instrument";
      if (Math.round(rect.width) < 60 || Math.round(rect.height) < 60) {
        misses.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      }
      if (rect.bottom > window.innerHeight + 1) misses.push(name + " is cut off");
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (!(hit && (el.contains(hit) || hit.closest("button") === el))) misses.push(name + " does not receive a tap");
    });
    return misses.slice(0, 8);
  });
  miniMusic.forEach((miss) => failures.push("ipad-mini-1133 music: " + miss));
  await openGame(miniLand.page, "piano");
  const miniPiano = await miniLand.page.evaluate(() => {
    const misses = [];
    document.querySelectorAll("#pianoGame .piano-white, #pianoGame .piano-song-btn").forEach((el) => {
      const rect = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || "piano control";
      if (Math.round(rect.width) < 60 || Math.round(rect.height) < 60) {
        misses.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      }
      if (rect.bottom > window.innerHeight + 1 || rect.right > window.innerWidth + 1) misses.push(name + " is cut off");
    });
    const board = document.getElementById("pianoBoard").getBoundingClientRect();
    if (board.height < 480) misses.push("the board stayed short");
    return misses.slice(0, 8);
  });
  miniPiano.forEach((miss) => failures.push("ipad-mini-1133 piano: " + miss));
  await openGame(miniLand.page, "hats");
  const miniHats = await miniLand.page.evaluate(() => {
    const choices = document.getElementById("hatsChoices");
    choices.classList.remove("hats-choices--easy");
    const btn = choices.querySelector(".hat-btn");
    const clue = document.getElementById("hatsClue");
    const misses = [];
    if (!btn || btn.getBoundingClientRect().width < 160) misses.push("a hat stayed phone-sized");
    if (!clue || clue.getBoundingClientRect().width < 180) misses.push("the clue stayed phone-sized");
    return misses;
  });
  miniHats.forEach((miss) => failures.push("ipad-mini-1133 hats: " + miss));
  await openGame(miniLand.page, "howmany");
  const miniHowmany = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#howmanyChoices .howmany-choice");
    return (!btn || btn.getBoundingClientRect().width < 160) ? ["a number stayed phone-sized"] : [];
  });
  miniHowmany.forEach((miss) => failures.push("ipad-mini-1133 howmany: " + miss));
  await openGame(miniLand.page, "count");
  const miniCount = await miniLand.page.evaluate(() => {
    const item = document.querySelector("#countStage .count-item");
    return (!item || item.getBoundingClientRect().width < 160) ? ["a picture stayed phone-sized"] : [];
  });
  miniCount.forEach((miss) => failures.push("ipad-mini-1133 count: " + miss));
  await openGame(miniLand.page, "listen");
  const miniListen = await miniLand.page.evaluate(() => {
    const misses = [];
    document.querySelectorAll("#listenChoices .listen-choice, #listenReplay").forEach((el) => {
      const rect = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || "listen control";
      if (Math.round(rect.width) < 60 || Math.round(rect.height) < 60) {
        misses.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      }
      if (rect.bottom > window.innerHeight + 1) misses.push(name + " is cut off");
    });
    return misses;
  });
  miniListen.forEach((miss) => failures.push("ipad-mini-1133 listen: " + miss));
  await openGame(miniLand.page, "dots");
  const miniDots = await miniLand.page.evaluate(() => {
    const svg = document.querySelector("#dotsStage .dots-svg");
    const misses = [];
    if (!svg || svg.getBoundingClientRect().width < 500) misses.push("the board stayed short");
    document.querySelectorAll("#dotsStage .dot").forEach((el) => {
      const rect = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || "dot";
      if (Math.round(rect.width) < 60 || Math.round(rect.height) < 60) {
        misses.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      }
    });
    return misses;
  });
  miniDots.forEach((miss) => failures.push("ipad-mini-1133 dots: " + miss));
  await openGame(miniLand.page, "find");
  await miniLand.page.evaluate(() => document.querySelector('#findGame .mode-tab[data-mode="letters"]').click());
  await new Promise((resolve) => setTimeout(resolve, 80));
  const miniFind = await miniLand.page.evaluate(() => {
    const items = [...document.querySelectorAll("#findStage .find-item")];
    const misses = [];
    items.forEach((el) => {
      const rect = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || "letter";
      if (Math.round(rect.width) < 60 || Math.round(rect.height) < 60) {
        misses.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      }
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (!(hit && (el.contains(hit) || hit.closest("button") === el))) misses.push(name + " does not receive a tap");
    });
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i].getBoundingClientRect();
        const b = items[j].getBoundingClientRect();
        if (!(a.right < b.left + 2 || a.left > b.right - 2 || a.bottom < b.top + 2 || a.top > b.bottom - 2)) {
          misses.push((items[i].getAttribute("aria-label") || "letter") + " overlaps " + (items[j].getAttribute("aria-label") || "letter"));
        }
      }
    }
    return misses.slice(0, 8);
  });
  miniFind.forEach((miss) => failures.push("ipad-mini-1133 find: " + miss));
  await openGame(miniLand.page, "mail");
  await miniLand.page.evaluate(() => {
    const choices = document.getElementById("mailChoices");
    choices.classList.remove("mail-choices--easy");
    if (choices.children.length < 3 && choices.children[0]) {
      const clone = choices.children[0].cloneNode(true);
      clone.setAttribute("aria-label", "Third mailbox");
      choices.appendChild(clone);
    }
  });
  const miniMail = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#mailChoices .mail-btn");
    const letter = document.getElementById("mailLetter");
    const misses = [];
    if (!btn || btn.getBoundingClientRect().width < 160) misses.push("a mailbox stayed phone-sized");
    if (!letter || letter.getBoundingClientRect().width < 180) misses.push("the letter stayed phone-sized");
    return misses;
  });
  miniMail.forEach((miss) => failures.push("ipad-mini-1133 mail: " + miss));
  await openGame(miniLand.page, "match");
  const miniMatch = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#matchChoices .match-choice");
    return (!btn || btn.getBoundingClientRect().width < 160) ? ["a choice stayed phone-sized"] : [];
  });
  miniMatch.forEach((miss) => failures.push("ipad-mini-1133 match: " + miss));
  await openGame(miniLand.page, "memory");
  const miniMemory = await miniLand.page.evaluate(() => {
    const card = document.querySelector("#memoryBoard .memory-card");
    return (!card || card.getBoundingClientRect().width < 160) ? ["a card stayed phone-sized"] : [];
  });
  miniMemory.forEach((miss) => failures.push("ipad-mini-1133 memory: " + miss));
  await openGame(miniLand.page, "mix");
  const miniMix = await miniLand.page.evaluate(() => {
    const misses = [];
    document.querySelectorAll("#mixPalette .mix-drop").forEach((el) => {
      const rect = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || "drop";
      if (Math.round(rect.width) < 60 || Math.round(rect.height) < 60) {
        misses.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      }
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (!(hit && (el.contains(hit) || hit.closest("button") === el))) misses.push(name + " does not receive a tap");
    });
    return misses;
  });
  miniMix.forEach((miss) => failures.push("ipad-mini-1133 mix: " + miss));
  await openGame(miniLand.page, "pattern");
  const miniPattern = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#patternChoices .pattern-choice");
    return (!btn || btn.getBoundingClientRect().width < 160) ? ["a choice stayed phone-sized"] : [];
  });
  miniPattern.forEach((miss) => failures.push("ipad-mini-1133 pattern: " + miss));
  await openGame(miniLand.page, "peekaboo");
  const miniPeek = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#peekabooBlankets .peek-blanket");
    return (!btn || btn.getBoundingClientRect().width < 160) ? ["a blanket stayed phone-sized"] : [];
  });
  miniPeek.forEach((miss) => failures.push("ipad-mini-1133 peekaboo: " + miss));
  await openGame(miniLand.page, "shadows");
  const miniShadows = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#shadowsChoices .shadow-btn");
    const wall = document.getElementById("shadowsWall");
    const misses = [];
    if (!btn || btn.getBoundingClientRect().width < 160) misses.push("a picture stayed phone-sized");
    if (!wall || wall.getBoundingClientRect().width < 180) misses.push("the wall stayed phone-sized");
    return misses;
  });
  miniShadows.forEach((miss) => failures.push("ipad-mini-1133 shadows: " + miss));
  await openGame(miniLand.page, "sky");
  const miniSky = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#skyChoices .sky-btn");
    const win = document.getElementById("skyWindow");
    const misses = [];
    if (!btn || btn.getBoundingClientRect().width < 160) misses.push("a weather card stayed phone-sized");
    if (!win || win.getBoundingClientRect().width < 200) misses.push("the window stayed phone-sized");
    return misses;
  });
  miniSky.forEach((miss) => failures.push("ipad-mini-1133 sky: " + miss));
  await openGame(miniLand.page, "socks");
  const miniSocks = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#socksLine .sock-btn");
    const sample = document.getElementById("socksSample");
    const misses = [];
    if (!btn || btn.getBoundingClientRect().width < 160) misses.push("a sock stayed phone-sized");
    if (!sample || sample.getBoundingClientRect().width < 160) misses.push("the sample sock stayed phone-sized");
    return misses;
  });
  miniSocks.forEach((miss) => failures.push("ipad-mini-1133 socks: " + miss));
  await openGame(miniLand.page, "pokequiz");
  const miniQuiz = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#pokequizChoices .pokequiz-btn");
    const prompt = document.getElementById("pokequizPrompt");
    const misses = [];
    if (!btn || btn.getBoundingClientRect().height < 80) misses.push("a name stayed phone-sized");
    if (!prompt || prompt.getBoundingClientRect().height < 28) misses.push("Who is this? collapsed");
    const badge = document.getElementById("pokequizScore");
    if (prompt && badge) {
      const a = prompt.getBoundingClientRect();
      const b = badge.getBoundingClientRect();
      const overlap = !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
      if (overlap) misses.push("Who is this? sits under the score");
    }
    return misses;
  });
  miniQuiz.forEach((miss) => failures.push("ipad-mini-1133 pokequiz: " + miss));
  await openGame(miniLand.page, "pokerace");
  const miniRace = await miniLand.page.evaluate(() => {
    const btn = document.querySelector("#pokeraceDrivers .pokerace-pick");
    return (!btn || btn.getBoundingClientRect().height < 80) ? ["a driver stayed phone-sized"] : [];
  });
  miniRace.forEach((miss) => failures.push("ipad-mini-1133 pokerace: " + miss));
  await openGame(miniLand.page, "story");
  const miniStory = await miniLand.page.evaluate(() => {
    const hint = document.querySelector("#storyGame button.story-hint");
    return (!hint || hint.getBoundingClientRect().width < 60) ? ["a hint stayed phone-sized"] : [];
  });
  miniStory.forEach((miss) => failures.push("ipad-mini-1133 story: " + miss));
  await openGame(miniLand.page, "train");
  const miniTrain = await miniLand.page.evaluate(() => {
    const misses = [];
    document.querySelectorAll("#trainGame .train-cloud, #trainGame .train-ctl, #trainGame .train-station").forEach((el) => {
      const rect = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || "train control";
      if (Math.round(rect.width) < 60 || Math.round(rect.height) < 60) {
        misses.push(name + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
      }
    });
    return misses;
  });
  miniTrain.forEach((miss) => failures.push("ipad-mini-1133 train: " + miss));
  miniLand.errors.forEach((err) => failures.push("ipad-mini-1133 error: " + err));
  await miniLand.page.close();

  const miniPort = await boot(browser, { name: "ipad-mini-744", width: 744, height: 1133 });
  for (const id of ["blocks", "scene", "stickers", "farm", "cook", "dollhouse", "cupcakes", "icecream", "picnic", "zoo", "garden", "doodle", "balloons", "boats", "color", "kites", "music", "piano", "count", "dots", "find", "hats", "howmany", "listen", "mail", "match", "memory", "mix", "pattern", "peekaboo", "pokequiz", "pokerace", "shadows", "sky", "socks", "story", "train"]) {
    await openGame(miniPort.page, id);
    if (id === "dollhouse") await miniPort.page.locator("#dollhouseStage[data-view='hub']").waitFor();
    const problems = await miniPort.page.evaluate(() => {
      const misses = [];
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const scroll = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      if (scroll > 1) misses.push("page scrolls sideways by " + scroll + "px");
      const screen = document.querySelector(".screen.active");
      const roots = [screen, document.querySelector("header")].filter(Boolean);
      roots.forEach((root) => {
        root.querySelectorAll("button, [role='button']").forEach((el) => {
          if (el.closest("[hidden]")) return;
          const style = getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden") return;
          const rect = el.getBoundingClientRect();
          if (rect.width < 2 || rect.height < 2) return;
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          // Scene's tray and the sticker book scroll; off-screen cards stay reachable.
          if (cx < 0 || cy < 0 || cx > vw || cy > vh) return;
          const label = (el.getAttribute("aria-label") || el.id || "control").toString().replace(/\s+/g, " ").trim().slice(0, 40);
          if (Math.round(rect.width) < 60 || Math.round(rect.height) < 60) {
            misses.push(label + " is " + Math.round(rect.width) + "×" + Math.round(rect.height));
          }
        });
      });
      return misses.slice(0, 8);
    });
    problems.forEach((problem) => failures.push("ipad-mini-744 " + id + ": " + problem));
  }
  await openGame(miniPort.page, "color");
  const portColor = await miniPort.page.evaluate(() => {
    const tops = [...document.querySelectorAll("#colorGame .color-swatch")].map((el) => Math.round(el.getBoundingClientRect().top));
    const first = tops[0];
    return tops.some((top) => Math.abs(top - first) > 8) ? ["a paint wrapped onto a second row"] : [];
  });
  portColor.forEach((miss) => failures.push("ipad-mini-744 color: " + miss));
  miniPort.errors.forEach((err) => failures.push("ipad-mini-744 error: " + err));
  await miniPort.page.close();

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
