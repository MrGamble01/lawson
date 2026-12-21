// ---------- Balloon Pop ----------
// Three modes share one playfield:
//   Free    — pop anything; streak + rare rainbow bonus.
//   ABC     — "Pop the B!" balloons carry letters; pop the named one.
//   123     — "Pop the 3!" balloons carry numbers 1-10.
// Letters/numbers ride inside the game Lawson already loves, so the
// learning is the play, not a separate flashcard tile.
(function () {
  const L = window.Lawson;

  // Mid/deep colors so a white glyph (with a dark outline) reads on top.
  const COLORS = [
    "#ff3b30", "#ff9500", "#34c759", "#007aff",
    "#af52de", "#ff2d92", "#1aa3b5",
  ];

  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const NUMBERS = Array.from({ length: 10 }, (_, i) => String(i + 1));
  // Phonetic letter names so iOS TTS says them cleanly.
  const LETTER_SAY = {
    A: "ay", B: "bee", C: "see", D: "dee", E: "ee", F: "eff", G: "jee",
    H: "aitch", I: "eye", J: "jay", K: "kay", L: "el", M: "em", N: "en",
    O: "oh", P: "pee", Q: "cue", R: "are", S: "ess", T: "tee", U: "you",
    V: "vee", W: "double you", X: "ex", Y: "why", Z: "zee",
  };
  const NUMBER_SAY = ["", "one", "two", "three", "four", "five",
    "six", "seven", "eight", "nine", "ten"];

  const STREAK_MILESTONES = [5, 10, 25, 50];

  let mode = "free";          // "free" | "letters" | "numbers"
  let target = null;          // glyph to pop in a learning mode
  let lastTarget = null;
  let score = 0;
  let streak = 0;
  let bestKey = "popBest";
  let bestAtStart = 0;        // snapshot so the record celebration fires ONCE
  let celebrated = false;
  let spawnTimer = null;
  let floatTimers = [];
  function laterFloat(fn, ms) {
    const id = setTimeout(() => {
      floatTimers = floatTimers.filter((t) => t !== id);
      fn();
    }, ms);
    floatTimers.push(id);
  }
  function clearFloats() {
    floatTimers.forEach(clearTimeout);
    floatTimers = [];
  }
  let cancelNext = null;
  function clearNext() {
    if (cancelNext) cancelNext();
    cancelNext = null;
  }

  function sayGlyph(g) {
    if (mode === "numbers") return NUMBER_SAY[+g] || g;
    return LETTER_SAY[g] || g;
  }

  function balloonSvg(hex, glyph, rainbow) {
    const fill = rainbow ? "url(#popRainbow)" : hex;
    const defs = rainbow ? `
      <defs><linearGradient id="popRainbow" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#ff3b30"/><stop offset="20%" stop-color="#ff9500"/>
        <stop offset="40%" stop-color="#ffd60a"/><stop offset="60%" stop-color="#34c759"/>
        <stop offset="80%" stop-color="#007aff"/><stop offset="100%" stop-color="#af52de"/>
      </linearGradient></defs>` : "";
    const text = glyph ? `<text x="50" y="57" text-anchor="middle"
        dominant-baseline="central" font-family="'Arial Black', Arial, sans-serif"
        font-size="52" font-weight="900" fill="#fff" stroke="rgba(0,0,0,0.4)"
        stroke-width="2" paint-order="stroke">${glyph}</text>` : "";
    return `
      <svg viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        ${defs}
        <ellipse cx="50" cy="55" rx="42" ry="50" fill="${fill}"/>
        <ellipse cx="36" cy="38" rx="10" ry="16" fill="rgba(255,255,255,0.5)"/>
        ${text}
        <polygon points="46,104 54,104 50,112" fill="${rainbow ? "#ff9500" : hex}"/>
        <path d="M50 112 Q56 124 48 134 Q42 140 50 140" stroke="#555" stroke-width="2" fill="none"/>
      </svg>`;
  }

  function updateBadges() {
    L.bumpBadge("popScoreVal", score);
    const streakEl = document.getElementById("popStreakVal");
    if (streakEl) streakEl.textContent = streak;
    const bestEl = document.getElementById("popBestVal");
    if (bestEl) bestEl.textContent = L.getHighScore(bestKey);
  }

  // One genuine "new record" moment per run, instead of firing on every
  // point once you pass your old best.
  function maybeCelebrateRecord(value) {
    if (value > bestAtStart && !celebrated) {
      celebrated = true;
      L.celebrateNewHigh(value);
    }
    L.bumpHighScore(bestKey, value);
  }

  function countTargets(area) {
    if (!target) return 0;
    return area.querySelectorAll(`.balloon[data-glyph="${target}"]`).length;
  }

  // Like Dots, the accessible name carries the next-target state.
  function glyphLabel(glyph) {
    return `Balloon ${glyph}${glyph === target ? ", next" : ""}`;
  }

  // The first three finds are A, B, C or 1, 2, 3. The rest of the
  // alphabet and the higher numbers wait until those are familiar.
  function learningPool() {
    if (mode === "numbers") return score < 3 ? NUMBERS.slice(0, 3) : NUMBERS;
    return score < 3 ? LETTERS.slice(0, 3) : LETTERS;
  }

  function pickTarget() {
    const pool = learningPool();
    do {
      target = pool[Math.floor(Math.random() * pool.length)];
    } while (target === lastTarget && pool.length > 1);
    lastTarget = target;
    const area = document.getElementById("popArea");
    if (area) area.querySelectorAll(".balloon").forEach((b) => {
      if (b.dataset.glyph) b.setAttribute("aria-label", glyphLabel(b.dataset.glyph));
      b.classList.toggle("balloon--goal", !!b.dataset.glyph && b.dataset.glyph === target);
    });
    const prompt = document.getElementById("popPrompt");
    if (prompt) {
      prompt.textContent = `Pop the ${target}!`;
      prompt.dataset.glyph = target;
    }
  }

  // The goal is a prompt: repeated once if nothing has been said for a
  // while, like every other quiz goal. A pop's letter or cheer drops it.
  function speakTarget() {
    if (!target) return;
    L.sayPrompt(`Pop the ${sayGlyph(target)}!`, undefined, `Pop the ${target}!`);
  }

  function newTarget(area) {
    pickTarget();
    speakTarget();
    // Guarantee one findable target right away.
    spawn(area, target);
  }

  function spawn(area, forceGlyph) {
    if (!area) return;
    const rainbow = mode === "free" && Math.random() < 0.08; // ~1 in 12
    let glyph = null;
    let hex = COLORS[Math.floor(Math.random() * COLORS.length)];

    if (mode !== "free") {
      if (forceGlyph) {
        glyph = forceGlyph;
      } else if (countTargets(area) === 0 || Math.random() < 0.4) {
        glyph = target;
      } else {
        const pool = learningPool();
        do { glyph = pool[Math.floor(Math.random() * pool.length)]; }
        while (glyph === target);
      }
    }

    const b = document.createElement("div");
    b.className = "balloon" + (rainbow ? " balloon--rainbow" : "");
    if (glyph) b.dataset.glyph = glyph;
    if (glyph && glyph === target) b.classList.add("balloon--goal");
    b.setAttribute("aria-label", glyph ? glyphLabel(glyph) : rainbow ? "Rainbow balloon" : "Balloon");
    b.innerHTML = balloonSvg(hex, glyph, rainbow);
    const still = L.prefersReducedMotion();
    const alive = Array.from(area.querySelectorAll(".balloon"));
    const dur = ((mode === "free" ? 5 : 6) + Math.random() * 4) * L.paceScale(); // "Take it slow" doubles it
    b.dataset.life = String(Math.round(dur * 1000));
    if (still) {
      // Reduced motion: no drifting. The balloon appears in place and waits
      // out its lifetime — with the float animation collapsed it would
      // otherwise jump straight off the top and be unpoppable. Still
      // balloons sit in one of three lanes, at most three at a time, so
      // they never overlap each other (each is a tap target).
      const LANES = [20, 50, 80];
      const used = alive.map((o) => o.dataset.lane);
      const free = LANES.filter((l) => !used.includes(String(l)));
      if (!free.length) return;
      const lane = free[Math.floor(Math.random() * free.length)];
      b.dataset.lane = String(lane);
      b.style.left = lane + "%";
      b.classList.add("balloon--still");
      b.dataset.still = "1";
    } else {
      // Spread balloons out sideways so two never launch on top of each
      // other (they are tap targets, and a toddler should be able to pick
      // either). The gap is the balloon's own width.
      const others = alive.map((o) => parseFloat(o.style.left) || 0);
      const gapPct = Math.max(15, (Math.min(160, Math.max(80, window.innerWidth * 0.14)) / Math.max(1, area.clientWidth)) * 100 + 3);
      let left = Math.random() * 78 + 11;
      for (let tries = 0; tries < 8 && others.some((x) => Math.abs(x - left) < gapPct); tries++) {
        left = Math.random() * 78 + 11;
      }
      b.style.left = left + "%";
      b.style.top = "110%";
      b.style.animationDuration = dur + "s";
    }

    let popped = false;

    L.onTap(b, (e) => {
      if (popped) return;
      popped = true;
      if (e.stopPropagation) e.stopPropagation();

      const p = L.pointOf(e);
      const burst = (glyphForBurst) => {
        L.sparkleAt(p.x, p.y);
        const bv = document.createElement("div");
        bv.className = "burst";
        const r = b.getBoundingClientRect();
        const ar = area.getBoundingClientRect();
        bv.style.top = (r.top - ar.top) + "px";
        bv.style.left = (r.left - ar.left) + "px";
        bv.textContent = glyphForBurst;
        area.appendChild(bv);
        setTimeout(() => bv.remove(), 500);
      };

      if (mode === "free") {
        const pts = rainbow ? 3 : 1;
        score += pts;
        streak += 1;
        if (rainbow) L.earnSticker && L.earnSticker("popRainbow");
        if (streak >= 10) L.earnSticker && L.earnSticker("popStreak10");
        L.beep(300 + Math.random() * 400, 0.15, "triangle");
        updateBadges();
        burst(rainbow ? "🌈" : "💥");
        b.remove();
        if (STREAK_MILESTONES.includes(streak)) {
          L.happySound();
          L.say(`${L.cheer()} ${streak} in a row!`);
          maybeCelebrateRecord(streak);
        }
        return;
      }

      // Learning mode.
      if (glyph === target) {
        score += 1;
        L.happySound();
        updateBadges();
        maybeCelebrateRecord(score);
        const tail = score % 5 === 0 ? ` ${L.cheer()}` : "";
        L.say(`${sayGlyph(glyph)}!${tail}`, undefined, `${glyph}!${tail}`);
        burst("⭐");
        b.remove();
        // Banner and a fresh balloon update now; the next "Pop the X!"
        // waits so it cannot cut the letter (or the cheer) off.
        pickTarget();
        spawn(area, target);
        clearNext();
        cancelNext = L.afterSpeech(speakTarget, { beatMs: 150, minMs: 400, maxMs: 3000 });
      } else {
        // Popping is still fun — name what they hit, nudge back to target.
        L.beep(240, 0.14, "triangle");
        burst("💨");
        b.remove();
        L.say(`That's ${sayGlyph(glyph)}. Find the ${sayGlyph(target)}!`, undefined,
              `That's ${glyph}. Find the ${target}!`);
      }
    });

    area.appendChild(b);
    // Keep a still balloon fully inside the playfield. A short screen
    // used to park the knot under the streak badge or off the bottom.
    if (b.dataset.still) {
      const areaH = area.clientHeight || 0;
      const areaW = area.clientWidth || 0;
      const balloonH = b.offsetHeight || 0;
      const balloonW = b.offsetWidth || 0;
      if (areaH > 8 && balloonH > 0 && areaW > 8 && balloonW > 0) {
        const maxTop = Math.max(0, areaH - balloonH);
        const leftPct = parseFloat(b.style.left) || 0;
        const maxLeft = Math.max(0, areaW - balloonW);
        const leftPx = Math.min(maxLeft, Math.max(0, (leftPct / 100) * areaW - balloonW / 2));
        b.style.left = Math.round(leftPx) + "px";
        b.style.top = Math.round(Math.random() * maxTop) + "px";
      } else {
        b.style.top = (12 + Math.random() * 55) + "%";
      }
    }

    // Floated off the top. Cleared on stop so a leftover balloon cannot
    // score or spawn another one after the kid has left.
    laterFloat(() => {
      if (b.parentNode && !popped) {
        if (mode === "free" && streak > 0) {
          maybeCelebrateRecord(streak);
          streak = 0;
          updateBadges();
        }
        b.remove();
        // Keep a target reachable in learning modes.
        if (mode !== "free" && countTargets(area) === 0) spawn(area, target);
      }
    }, dur * 1000);
  }

  function startSpawning(area) {
    clearInterval(spawnTimer);
    spawnTimer = setInterval(() => {
      if (L.pageHidden && L.pageHidden()) return;
      spawn(area);
    }, (mode === "free" ? 1100 : 1300) * L.paceScale());
  }

  function setMode(m, area) {
    clearNext();
    mode = m;
    if (L.noteMode) L.noteMode(m);
    score = 0;
    streak = 0;
    lastTarget = null;
    celebrated = false;
    bestKey = m === "letters" ? "popLettersBest"
            : m === "numbers" ? "popNumbersBest" : "popBest";
    bestAtStart = L.getHighScore(bestKey);

    document.querySelectorAll("#popGame .mode-tab").forEach((btn) => {
      const on = btn.dataset.mode === m;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
    const prompt = document.getElementById("popPrompt");
    const streakBadge = document.getElementById("popStreak");
    if (prompt) prompt.hidden = (m === "free");
    if (streakBadge) streakBadge.hidden = (m !== "free");

    if (area) area.innerHTML = "";
    updateBadges();

    if (m === "free") {
      L.say("Pop the balloons!");
      spawn(area); spawn(area); spawn(area);
    } else {
      newTarget(area);
    }
    startSpawning(area);
  }

  function start() {
    const area = document.getElementById("popArea");
    area.innerHTML = "";

    document.querySelectorAll("#popGame .mode-tab").forEach((btn) => {
      L.onTapOnce(btn, (e) => {
        if (e.stopPropagation) e.stopPropagation();
        L.beep(560, 0.07, "triangle");
        setMode(btn.dataset.mode, area);
      });
    });

    setMode("free", area);
  }

  function stop() {
    if (mode === "free" && streak > 0) L.bumpHighScore("popBest", streak);
    clearNext();
    clearFloats();
    clearInterval(spawnTimer);
    spawnTimer = null;
    const area = document.getElementById("popArea");
    if (area) area.innerHTML = "";
  }

  L.games.pop = { screen: "popGame", start, stop };
})();
