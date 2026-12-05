// ---------- Find It! ----------
// Hidden-picture search. Three modes share one scattered scene:
//   Free  — themed scenes (farm, ocean, park, sky); "Find the duck!"
//   ABC   — scattered letters; "Find the A!"
//   123   — scattered numbers; "Find the 3!"
// Free mode now uses coherent themed scenes instead of a random emoji
// soup, and letters/numbers turn the same hunt into reading practice.
(function () {
  const L = window.Lawson;

  const THEMES = [
    { name: "farm", bg: "linear-gradient(180deg,#d8f5a2,#b2f2bb)", items: [
      { e: "🐮", n: "cow" }, { e: "🐷", n: "pig" }, { e: "🐔", n: "chicken" },
      { e: "🐴", n: "horse" }, { e: "🐑", n: "sheep" }, { e: "🦆", n: "duck" },
      { e: "🐐", n: "goat" }, { e: "🐶", n: "dog" }, { e: "🐱", n: "cat" },
      { e: "🌻", n: "sunflower" }, { e: "🚜", n: "tractor" }, { e: "🐰", n: "bunny" },
      { e: "🐭", n: "mouse" }, { e: "🌾", n: "wheat" },
    ] },
    { name: "ocean", bg: "linear-gradient(180deg,#a5d8ff,#74c0fc)", items: [
      { e: "🐟", n: "fish" }, { e: "🐠", n: "clownfish" }, { e: "🐙", n: "octopus" },
      { e: "🦀", n: "crab" }, { e: "🐬", n: "dolphin" }, { e: "🐳", n: "whale" },
      { e: "🦈", n: "shark" }, { e: "🐚", n: "shell" }, { e: "⛵", n: "boat" },
      { e: "🐢", n: "turtle" }, { e: "🦑", n: "squid" }, { e: "🐡", n: "pufferfish" },
      { e: "🌊", n: "wave" }, { e: "🦭", n: "seal" },
    ] },
    { name: "park", bg: "linear-gradient(180deg,#d3f9d8,#b2f2bb)", items: [
      { e: "🌳", n: "tree" }, { e: "🌸", n: "blossom" }, { e: "🦋", n: "butterfly" },
      { e: "🐝", n: "bee" }, { e: "🐦", n: "bird" }, { e: "🌻", n: "sunflower" },
      { e: "⚽", n: "ball" }, { e: "🪁", n: "kite" }, { e: "🐶", n: "dog" },
      { e: "🌷", n: "tulip" }, { e: "🍦", n: "ice cream" }, { e: "🐿️", n: "squirrel" },
      { e: "🌼", n: "daisy" }, { e: "🐌", n: "snail" },
    ] },
    { name: "sky", bg: "linear-gradient(180deg,#bac8ff,#a5d8ff)", items: [
      { e: "⭐", n: "star" }, { e: "🌙", n: "moon" }, { e: "☁️", n: "cloud" },
      { e: "🌈", n: "rainbow" }, { e: "☀️", n: "sun" }, { e: "🚀", n: "rocket" },
      { e: "🛸", n: "spaceship" }, { e: "✈️", n: "plane" }, { e: "🪐", n: "planet" },
      { e: "🎈", n: "balloon" }, { e: "🌟", n: "sparkle" }, { e: "🦅", n: "eagle" },
      { e: "🪁", n: "kite" }, { e: "🌤️", n: "sunshine" },
    ] },
  ];

  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const NUMBERS = Array.from({ length: 10 }, (_, i) => String(i + 1));
  const GLYPH_COLORS = ["#ff3b30", "#ff9500", "#34c759", "#007aff",
    "#af52de", "#ff2d92", "#1aa3b5", "#e8590c", "#5f3dc4"];
  const LETTER_SAY = {
    A: "ay", B: "bee", C: "see", D: "dee", E: "ee", F: "eff", G: "jee",
    H: "aitch", I: "eye", J: "jay", K: "kay", L: "el", M: "em", N: "en",
    O: "oh", P: "pee", Q: "cue", R: "are", S: "ess", T: "tee", U: "you",
    V: "vee", W: "double you", X: "ex", Y: "why", Z: "zee",
  };
  const NUMBER_SAY = ["", "one", "two", "three", "four", "five",
    "six", "seven", "eight", "nine", "ten"];

  const FINDS_PER_SCENE = 5;
  const LEARNING_COUNT = 12;     // distinct glyphs scattered in ABC/123

  let mode = "free";
  let themeIdx = -1;
  let score = 0;
  let targets = [];
  let currentTarget = null;      // { e, n } in free; { glyph } in learning
  let activeTimer = null;
  // Cancels a pending "next target / next scene" that is waiting for
  // the cheer to finish.
  let cancelNext = null;
  function clearNext() { if (cancelNext) cancelNext(); cancelNext = null; }
  let busy = false;
  let bestKey = "findBest";
  let bestAtStart = 0;
  let celebrated = false;

  function sayGlyph(g) {
    if (mode === "numbers") return NUMBER_SAY[+g] || g;
    return LETTER_SAY[g] || g;
  }

  function updateBest() {
    const el = document.getElementById("findBestVal");
    if (el) el.textContent = L.getHighScore(bestKey);
  }
  function maybeCelebrateRecord(value) {
    if (value > bestAtStart && !celebrated) {
      celebrated = true;
      (L.whileHere || setTimeout)(() => L.celebrateNewHigh(value), 800);
    }
    L.bumpHighScore(bestKey, value);
  }

  function speakTarget() {
    if (!currentTarget) return;
    if (mode === "free") L.sayPrompt(`Find the ${currentTarget.n}!`);
    else L.sayPrompt(`Find the ${sayGlyph(currentTarget.glyph)}!`, undefined, `Find the ${currentTarget.glyph}!`);
  }

  function showPrompt() {
    const prompt = document.getElementById("findPrompt");
    if (!prompt || !currentTarget) return;
    if (mode === "free") {
      prompt.innerHTML =
        `Find the <span class="find-target">${currentTarget.e}</span> ` +
        `<span class="find-target-name">${currentTarget.n}</span>!`;
    } else {
      prompt.innerHTML = `Find the <span class="find-target">${currentTarget.glyph}</span>!`;
    }
  }

  function nextTarget() {
    busy = false;
    currentTarget = targets.shift() || null;
    // The name carries the next-target state for screen readers.
    document.querySelectorAll("#findStage .find-item").forEach((el) => {
      if (el.classList.contains("found")) return;
      const item = el._findItem;
      const base = mode === "free" ? item.n : item.glyph;
      el.setAttribute("aria-label", base + (item === currentTarget ? ", next" : ""));
    });
    if (!currentTarget) {
      L.happySound();
      L.say(`${L.cheer()} You found them all!`);
      clearNext();
      cancelNext = L.afterSpeech(newScene, { minMs: 1700 });
      return;
    }
    showPrompt();
    speakTarget();
  }

  // Lay items out on a coarse grid so they can't stack on top of each
  // other. One item per cell + a small random jitter inside the cell
  // keeps the scene from looking grid-aligned.
  function placeOnGrid(els) {
    const n = els.length;
    const stage = els[0] && els[0].parentElement;
    const rect = stage && typeof stage.getBoundingClientRect === "function"
      ? stage.getBoundingClientRect()
      : null;
    let cols = n <= 9 ? 3 : 4;
    let rows = Math.max(4, Math.ceil(n / cols));
    // A landscape phone leaves a short stage. Four rows there are
    // shorter than an emoji, so the pictures pile up. Use fewer rows
    // and a smaller picture so each one keeps its own tap.
    let tight = false;
    if (rect && rect.width > 0 && rect.height > 0 && rect.height / rows < 78) {
      const fitRows = Math.max(2, Math.floor(rect.height / 64));
      cols = Math.min(n, Math.max(cols, Math.ceil(n / fitRows)));
      rows = Math.ceil(n / cols);
      tight = true;
    }
    const cells = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) cells.push({ r, c });
    }
    const order = L.shuffled(cells);
    const cellW = 100 / cols;
    const cellH = 100 / rows;
    const cell = rect ? Math.min(rect.width / cols, rect.height / rows) : 80;
    const jitter = tight ? (cell < 70 ? 0 : 0.08) : 0.3;
    if (tight && rect) {
      const glyph = els[0].classList.contains("find-item--glyph");
      const font = glyph
        ? Math.max(22, Math.min(48, Math.floor(cell / 1.9)))
        : Math.max(28, Math.min(64, Math.floor(cell * 0.52)));
      const box = Math.max(36, Math.min(56, Math.floor(cell * 0.78)));
      els.forEach((el) => {
        el.style.fontSize = Math.min(font, box) + "px";
        el.style.width = box + "px";
        el.style.height = box + "px";
        el.style.padding = "0";
      });
    }
    els.forEach((el, i) => {
      const cell = order[i];
      // Stay well inside the cell (±15% of cell size) so neighboring
      // items don't bleed into each other after rotation.
      const jitterX = (Math.random() - 0.5) * cellW * jitter;
      const jitterY = (Math.random() - 0.5) * cellH * jitter;
      const cx = (cell.c + 0.5) * cellW + jitterX;
      const cy = (cell.r + 0.5) * cellH + jitterY;
      el.style.left = Math.max(6, Math.min(94, cx)) + "%";
      el.style.top  = Math.max(6, Math.min(94, cy)) + "%";
      el.style.transform = `translate(-50%, -50%) rotate(${(Math.random() - 0.5) * 16}deg)`;
      el.style.zIndex = String(Math.floor(Math.random() * 5));
    });
  }

  function newScene() {
    const stage = document.getElementById("findStage");
    const game = document.getElementById("findGame");
    if (!stage) return;
    stage.innerHTML = "";
    busy = false;

    let sceneItems;
    const els = [];
    if (mode === "free") {
      themeIdx = (themeIdx + 1) % THEMES.length;
      const theme = THEMES[themeIdx];
      if (game) game.style.background = theme.bg;
      sceneItems = L.shuffled(theme.items);
      sceneItems.forEach((item) => {
        const el = document.createElement("button");
        el.className = "find-item";
        el.textContent = item.e;
        el._findItem = item;
        el.setAttribute("aria-label", item.n);
        el.style.fontSize = `clamp(38px, ${5.5 + Math.random() * 2}vw, 76px)`;
        L.onTap(el, (e) => onTapItem(item, el, e));
        stage.appendChild(el);
        els.push(el);
      });
    } else {
      if (game) game.style.background = "linear-gradient(180deg,#fff3bf,#ffec99)";
      const pool = mode === "numbers" ? NUMBERS : LETTERS;
      const count = mode === "numbers" ? NUMBERS.length : LEARNING_COUNT;
      sceneItems = L.shuffled(pool).slice(0, count).map((g) => ({ glyph: g }));
      sceneItems.forEach((item, i) => {
        const el = document.createElement("button");
        el.className = "find-item find-item--glyph";
        el.textContent = item.glyph;
        el._findItem = item;
        el.setAttribute("aria-label", item.glyph);
        el.style.background = GLYPH_COLORS[i % GLYPH_COLORS.length];
        el.style.fontSize = `clamp(34px, ${5 + Math.random() * 2}vw, 68px)`;
        L.onTap(el, (e) => onTapItem(item, el, e));
        stage.appendChild(el);
        els.push(el);
      });
    }
    placeOnGrid(els);

    targets = L.shuffled(sceneItems.slice()).slice(0, FINDS_PER_SCENE);
    // The pictures are already on screen. Waiting to name the first one
    // left the prompt as "Find!" and swallowed every tap in that gap.
    nextTarget();
  }

  function matches(item) {
    return mode === "free"
      ? item.e === currentTarget.e
      : item.glyph === currentTarget.glyph;
  }

  function onTapItem(item, el, e) {
    if (e && e.stopPropagation) e.stopPropagation();
    if (busy || !currentTarget) return;
    if (matches(item)) {
      busy = true;
      L.happySound();
      score += 1;
      L.bumpBadge("findScoreVal", score);
      if (mode === "free" && score >= 20) L.earnSticker && L.earnSticker("finder");
      maybeCelebrateRecord(score);
      updateBest();
      el.classList.add("found");
      // The name carries the state: a found thing says so to a screen
      // reader (the fade is visual only).
      el.setAttribute("aria-label", `${mode === "free" ? item.n : item.glyph}, found`);
      const p = L.pointOf(e);
      L.sparkleAt(p.x, p.y);
      const c = L.cheer();
      if (mode === "free") L.say(`${c} ${currentTarget.n}!`);
      else L.say(`${c} ${sayGlyph(currentTarget.glyph)}!`, undefined, `${c} ${currentTarget.glyph}!`);
      // Next target once the cheer has been heard (never sooner than the
      // old fixed delay, so a muted voice feels the same).
      clearNext();
      cancelNext = L.afterSpeech(nextTarget, { minMs: 1100 });
    } else {
      L.buzzSound();
      el.classList.add("wrong");
      setTimeout(() => el.classList.remove("wrong"), 400);
      // Name what they tapped (reinforces learning), then repeat the goal
      // once that short name has been heard — a 700 ms timer used to cut
      // "cow" off when the engine started late.
      if (mode === "free") L.say(item.n);
      else L.say(`That's ${sayGlyph(item.glyph)}.`, undefined, `That's ${item.glyph}.`);
      clearNext();
      cancelNext = L.afterSpeech(speakTarget, { minMs: 700, beatMs: 150, maxMs: 3000 });
    }
  }

  function setMode(m) {
    mode = m;
    if (L.noteMode) L.noteMode(m);
    score = 0;
    themeIdx = -1;
    celebrated = false;
    bestKey = m === "letters" ? "findLettersBest"
            : m === "numbers" ? "findNumbersBest" : "findBest";
    bestAtStart = L.getHighScore(bestKey);

    document.querySelectorAll("#findGame .mode-tab").forEach((btn) => {
      const on = btn.dataset.mode === m;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", String(on));
    });

    L.bumpBadge("findScoreVal", 0);
    updateBest();
    clearTimeout(activeTimer);
    clearNext();
    newScene();
  }

  function start() {
    document.querySelectorAll("#findGame .mode-tab").forEach((btn) => {
      L.onTapOnce(btn, (e) => {
        if (e.stopPropagation) e.stopPropagation();
        L.beep(560, 0.07, "triangle");
        setMode(btn.dataset.mode);
      });
    });
    setMode("free");
  }

  function stop() {
    clearTimeout(activeTimer);
    activeTimer = null;
    clearNext();
    const s = document.getElementById("findStage");
    if (s) s.innerHTML = "";
    currentTarget = null;
    targets = [];
  }

  L.games.find = { screen: "findGame", start, stop };
})();
