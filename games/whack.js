// ---------- Whack-a-Mole ----------
// Three modes share six holes:
//   Free  — whack any critter; occasional golden one is worth 3.
//   ABC   — "Whack the B!"; moles hold letters, bop the named one.
//   123   — "Whack the 3!"; numbers 1-10.
// Learning rides inside the game Lawson already likes. In ABC/123 the
// moles stay up a little longer so there's time to read them.
(function () {
  const L = window.Lawson;

  const CRITTERS = [
    { emoji: "🐹", name: "hamster" }, { emoji: "🐰", name: "bunny" },
    { emoji: "🐭", name: "mouse" },   { emoji: "🐸", name: "frog" },
    { emoji: "🐱", name: "cat" },     { emoji: "🐶", name: "puppy" },
    { emoji: "🦊", name: "fox" },     { emoji: "🐻", name: "bear" },
    { emoji: "🐨", name: "koala" },   { emoji: "🐷", name: "pig" },
  ];

  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const NUMBERS = Array.from({ length: 10 }, (_, i) => String(i + 1));
  const LETTER_SAY = {
    A: "ay", B: "bee", C: "see", D: "dee", E: "ee", F: "eff", G: "jee",
    H: "aitch", I: "eye", J: "jay", K: "kay", L: "el", M: "em", N: "en",
    O: "oh", P: "pee", Q: "cue", R: "are", S: "ess", T: "tee", U: "you",
    V: "vee", W: "double you", X: "ex", Y: "why", Z: "zee",
  };
  const NUMBER_SAY = ["", "one", "two", "three", "four", "five",
    "six", "seven", "eight", "nine", "ten"];

  const HOLE_COUNT = 6;

  let mode = "free";
  let target = null;
  let lastTarget = null;
  let cycleTimer = null;
  let score = 0;
  let holes = [];
  let popInterval = 1200;
  let bestKey = "whackBest";
  let bestAtStart = 0;
  let celebrated = false;
  let cancelNext = null;
  function clearNext() {
    if (cancelNext) cancelNext();
    cancelNext = null;
  }

  function sayGlyph(g) {
    if (mode === "numbers") return NUMBER_SAY[+g] || g;
    return LETTER_SAY[g] || g;
  }

  function updateBadges() {
    L.bumpBadge("whackScoreVal", score);
    const bestEl = document.getElementById("whackBestVal");
    if (bestEl) bestEl.textContent = L.getHighScore(bestKey);
  }

  function maybeCelebrateRecord(value) {
    if (value > bestAtStart && !celebrated) {
      celebrated = true;
      (L.whileHere || setTimeout)(() => L.celebrateNewHigh(value), 500);
    }
    L.bumpHighScore(bestKey, value);
  }

  function makeHoles() {
    const grid = document.getElementById("whackGrid");
    grid.innerHTML = "";
    holes = [];
    for (let i = 0; i < HOLE_COUNT; i++) {
      const hole = document.createElement("div");
      hole.className = "whack-hole";
      hole.innerHTML = `<div class="whack-dirt"></div><div class="whack-critter"></div>`;
      grid.appendChild(hole);
      const critter = hole.querySelector(".whack-critter");
      // The hole is the keyboard / screen-reader target (its name says who
      // is up); the critter inside is decoration so the two don't nest.
      critter.setAttribute("aria-hidden", "true");
      critter.setAttribute("tabindex", "-1");
      const labelHole = (who) => hole.setAttribute("aria-label", `Hole ${i + 1}: ${who}`);
      labelHole("empty");

      let current = null; // { emoji?, name?, glyph?, gold? }
      let downTimer = null;
      const refreshLabel = () => {
        if (!current) return;
        // The name carries the next-target state, as in Pop and Dots.
        labelHole(current.glyph
          ? `${current.glyph}${current.glyph === target ? ", next" : ""}`
          : `${current.gold ? "gold " : ""}${current.name || "critter"}!`);
      };

      const hit = () => {
        if (!current) return;
        const c = current;
        critter.classList.add("bonk");
        setTimeout(() => critter.classList.remove("bonk"), 300);
        critter.classList.remove("up");
        current = null;
        clearTimeout(downTimer);
        labelHole("empty");
        const r = critter.getBoundingClientRect();

        if (mode === "free") {
          const pts = c.gold ? 3 : 1;
          score += pts;
          if (c.gold) L.earnSticker && L.earnSticker("whackGold");
          if (score >= 20) L.earnSticker && L.earnSticker("whack20");
          L.happySound();
          L.say(c.gold ? `Gold ${c.name}!` : L.cheer());
          L.sparkleAt(r.left + r.width / 2, r.top + r.height / 2);
          updateBadges();
          maybeCelebrateRecord(score);
          popInterval = Math.max(550, 1200 - Math.floor(score / 5) * 80);
          return;
        }

        // Learning mode.
        if (c.glyph === target) {
          score += 1;
          L.happySound();
          L.say(`${sayGlyph(c.glyph)}! ${L.cheer()}`);
          L.sparkleAt(r.left + r.width / 2, r.top + r.height / 2);
          updateBadges();
          maybeCelebrateRecord(score);
          popInterval = Math.max(750, 1300 - Math.floor(score / 5) * 60);
          // Next letter is on the banner now; the spoken goal waits so
          // it cannot cut the hit (or the cheer) off.
          pickTarget();
          if (!targetIsUp()) popRandom();
          clearNext();
          cancelNext = L.afterSpeech(speakTarget, { beatMs: 150, minMs: 400, maxMs: 3000 });
        } else {
          L.beep(240, 0.12, "triangle");
          L.say(`That's ${sayGlyph(c.glyph)}. Whack the ${sayGlyph(target)}!`);
        }
      };

      L.onTap(critter, hit);
      L.onTap(hole, () => { if (current) hit(); });

      holes.push({
        glyph: () => (current ? current.glyph : null),
        isUp: () => !!current,
        refreshLabel,
        pop(content) {
          if (current) return false;
          current = content;
          if (content.glyph) {
            critter.textContent = content.glyph;
            critter.classList.add("whack-critter--glyph");
          } else {
            critter.textContent = content.emoji;
            critter.classList.remove("whack-critter--glyph");
          }
          critter.classList.toggle("gold", !!content.gold);
          critter.classList.toggle("whack-critter--easy", mode === "free" && score < 4);
          critter.classList.add("up");
          refreshLabel();
          // The first animals stay up long enough to tap, and they are
          // named once the welcome has been heard.
          if (mode === "free" && score < 4 && content.name) {
            const named = content.name;
            clearNext();
            cancelNext = L.afterSpeech(() => {
              if (mode !== "free" || score >= 4) return;
              L.say(`Tap the ${named}!`);
            }, { beatMs: 150, minMs: 500, maxMs: 2500 });
          }
          const upFor = (mode === "free"
            ? (score < 4 ? 2800 : 900 + Math.random() * 700)
            : 1500 + Math.random() * 1100) * L.paceScale(); // "Take it slow" doubles it
          downTimer = setTimeout(() => {
            critter.classList.remove("up");
            current = null;
            labelHole("empty");
          }, upFor);
          return true;
        },
        reset() {
          critter.classList.remove("up", "gold", "whack-critter--glyph", "whack-critter--easy", "bonk");
          current = null;
          clearTimeout(downTimer);
          labelHole("empty");
        },
      });
    }
  }

  function targetIsUp() {
    return holes.some((h) => h.isUp() && h.glyph() === target);
  }

  function popRandom() {
    const free = holes.filter((h) => !h.isUp());
    if (!free.length) return;
    const h = free[Math.floor(Math.random() * free.length)];

    if (mode === "free") {
      const c = CRITTERS[Math.floor(Math.random() * CRITTERS.length)];
      h.pop({ emoji: c.emoji, name: c.name, gold: Math.random() < 0.12 });
      return;
    }
    const pool = mode === "numbers" ? NUMBERS : LETTERS;
    let glyph;
    if (!targetIsUp() || Math.random() < 0.45) {
      glyph = target;
    } else {
      do { glyph = pool[Math.floor(Math.random() * pool.length)]; }
      while (glyph === target);
    }
    h.pop({ glyph });
  }

  function pickTarget() {
    do {
      const pool = mode === "numbers" ? NUMBERS : LETTERS;
      target = pool[Math.floor(Math.random() * pool.length)];
    } while (target === lastTarget);
    lastTarget = target;
    holes.forEach((h) => h.refreshLabel());
    const prompt = document.getElementById("whackPrompt");
    if (prompt) prompt.textContent = `Whack the ${target}!`;
  }

  // The goal is a prompt: repeated once if nothing has been said for a
  // while, like every other quiz goal. A hit's line drops it.
  function speakTarget() {
    if (!target) return;
    L.sayPrompt(`Whack the ${sayGlyph(target)}!`);
  }

  function newTarget() {
    pickTarget();
    speakTarget();
    if (!targetIsUp()) popRandom();
  }

  function tick() {
    if (L.pageHidden && L.pageHidden()) {
      cycleTimer = setTimeout(tick, popInterval * L.paceScale());
      return;
    }
    popRandom();
    if (popInterval < 800 && Math.random() < 0.35) popRandom();
    cycleTimer = setTimeout(tick, popInterval * L.paceScale());
  }

  function setMode(m) {
    clearNext();
    mode = m;
    score = 0;
    popInterval = mode === "free" ? 1200 : 1300;
    lastTarget = null;
    celebrated = false;
    bestKey = m === "letters" ? "whackLettersBest"
            : m === "numbers" ? "whackNumbersBest" : "whackBest";
    bestAtStart = L.getHighScore(bestKey);

    document.querySelectorAll("#whackGame .mode-tab").forEach((btn) =>
      btn.classList.toggle("active", btn.dataset.mode === m));
    const prompt = document.getElementById("whackPrompt");
    if (prompt) prompt.hidden = (m === "free");

    holes.forEach((h) => h.reset());
    updateBadges();

    if (m === "free") L.say("Tap the animals!");
    else newTarget();
  }

  function start() {
    makeHoles();
    document.querySelectorAll("#whackGame .mode-tab").forEach((btn) => {
      L.onTapOnce(btn, (e) => {
        if (e.stopPropagation) e.stopPropagation();
        L.beep(560, 0.07, "triangle");
        setMode(btn.dataset.mode);
      });
    });
    setMode("free");
    clearTimeout(cycleTimer);
    cycleTimer = setTimeout(tick, 600);
  }

  function stop() {
    clearNext();
    clearTimeout(cycleTimer);
    cycleTimer = null;
    holes.forEach((h) => h.reset());
    holes = [];
  }

  L.games.whack = { screen: "whackGame", start, stop };
})();
