// ---------- Memory Match (Concentration) ----------
// Flip cards to find pairs. The first board is two pairs; later boards
// grow to three, then four. Each round uses a themed set (animals,
// fruits, vehicles, etc.) and the theme rotates so it doesn't get stale.
// High score = number of boards cleared in the current session.
(function () {
  const L = window.Lawson;

// A set holds four pictures. The first board uses two of them (four
// big cards) so the first match is a quick win. The next board uses
// three, then the full four. Twelve cards overtaxed working memory
// at 3; eight is the ceiling, not the opening.
  const SETS = [
    [
      { e: "🐶", n: "dog" }, { e: "🐱", n: "cat" }, { e: "🐮", n: "cow" },
      { e: "🐝", n: "bee" },
    ],
    [
      { e: "🍎", n: "apple" }, { e: "🍌", n: "banana" }, { e: "🍓", n: "strawberry" },
      { e: "🍪", n: "cookie" },
    ],
    [
      { e: "🚗", n: "car" }, { e: "🚂", n: "train" }, { e: "✈️", n: "plane" },
      { e: "🚀", n: "rocket" },
    ],
    [
      { e: "⭐", n: "star" }, { e: "❤️", n: "heart" }, { e: "🌈", n: "rainbow" },
      { e: "🎈", n: "balloon" },
    ],
    [
      { e: "🦖", n: "T-Rex" }, { e: "🦕", n: "brontosaurus" }, { e: "🐢", n: "turtle" },
      { e: "🐍", n: "snake" },
    ],
  ];

  const BACK_COLORS = ["#ff6b6b", "#ffd43b", "#69db7c", "#4dabf7", "#da77f2", "#ff922b"];

  let board = null;
  let setIndex = -1;
  let firstPick = null;
  let lock = false;
  let matchedCount = 0;
  let rounds = 0;
  let bestAtStart = 0;
  let celebrated = false;

  function maybeCelebrateRecord(value) {
    if (value > bestAtStart && !celebrated) {
      celebrated = true;
      L.celebrateNewHigh(value);
    }
    L.bumpHighScore("memoryBest", value);
  }

  function makeCard(item, i) {
    const card = document.createElement("button");
    card.className = "memory-card";
    card.dataset.emoji = item.e;
    card.dataset.name = item.n;
    card.setAttribute("aria-label", "Hidden card");
    card.innerHTML = `
      <div class="memory-card-inner">
        <div class="memory-face memory-face--back" style="--c:${BACK_COLORS[i % BACK_COLORS.length]}"><span>✨</span></div>
        <div class="memory-face memory-face--front">${item.e}</div>
      </div>`;
    L.onTap(card, () => onPick(card));
    return card;
  }

  function onPick(card) {
    if (lock) return;
    if (card.classList.contains("matched")) return;
    if (card.classList.contains("flipped")) return;

    card.classList.add("flipped");
    // The name carries the flipped state, as it does for matched cards.
    card.setAttribute("aria-label", `${card.dataset.name}, flipped`);
    L.beep(500 + Math.random() * 250, 0.08, "triangle");
    L.say(card.dataset.name, 1.05);

    if (!firstPick) {
      firstPick = card;
      return;
    }

    if (firstPick.dataset.emoji === card.dataset.emoji) {
      const a = firstPick, b = card;
      firstPick = null;
      lock = true;
      later(() => {
        a.classList.add("matched");
        b.classList.add("matched");
        // A matched pair stays face up and ignores taps; say so in the name.
        a.setAttribute("aria-label", `${a.dataset.name}, matched`);
        b.setAttribute("aria-label", `${b.dataset.name}, matched`);
        L.happySound();
        matchedCount += 2;
        // Bobo cheers on every successful pair — short games, fewer
        // milestones, so each match deserves a celebration.
        L.boboCheer && L.boboCheer();
        lock = false;
        // Cards flip on their own timer; the win cheer waits for the
        // last card's name ("bee") so a late-starting iPad voice is
        // heard before "You matched them all!".
        if (matchedCount === board.children.length) {
          clearNext();
          cancelNext = L.afterSpeech(winRound, { beatMs: 150, minMs: 350, maxMs: 3000 });
        }
      }, 320);
    } else {
      const a = firstPick, b = card;
      firstPick = null;
      lock = true;
      later(() => {
        a.classList.remove("flipped");
        b.classList.remove("flipped");
        a.setAttribute("aria-label", "Hidden card");
        b.setAttribute("aria-label", "Hidden card");
        L.buzzSound();
        lock = false;
      }, 1100);
    }
  }

  let cancelNext = null;
  let timers = [];
  function later(fn, ms) {
    const id = setTimeout(() => {
      timers = timers.filter((t) => t !== id);
      fn();
    }, ms);
    timers.push(id);
    return id;
  }
  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
  }
  function clearNext() {
    if (cancelNext) cancelNext();
    cancelNext = null;
  }

  function winRound() {
    rounds += 1;
    if (rounds >= 3) L.earnSticker && L.earnSticker("memory3");
    L.bumpBadge("memoryScoreVal", rounds);
    maybeCelebrateRecord(rounds);
    const bestEl = document.getElementById("memoryBestVal");
    if (bestEl) bestEl.textContent = L.getHighScore("memoryBest");

    L.say(`${L.cheer()} You matched them all!`);
    const r = board.getBoundingClientRect();
    for (let k = 0; k < 14; k++) {
      later(() => L.sparkleAt(
        r.left + r.width / 2 + (Math.random() - 0.5) * 220,
        r.top  + r.height / 2 + (Math.random() - 0.5) * 220,
      ), k * 55);
    }
    // New board once the cheer has been heard (and not on a screen the
    // kid has already left).
    cancelNext = L.afterSpeech(setupRound, { minMs: 2200 });
  }

  function setupRound() {
    board = document.getElementById("memoryBoard");
    if (!board) return;
    board.innerHTML = "";
    matchedCount = 0;
    firstPick = null;
    lock = false;
    setIndex = (setIndex + 1) % SETS.length;
    const pairs = rounds < 1 ? 2 : rounds < 2 ? 3 : 4;
    const items = SETS[setIndex].slice(0, pairs);
    ["memory-board--2", "memory-board--3", "memory-board--4"].forEach((name) => board.classList.remove(name));
    board.classList.add("memory-board--" + pairs);
    const cards = L.shuffled([...items, ...items]);
    cards.forEach((it, i) => board.appendChild(makeCard(it, i)));
    // A short look at the pictures, then they turn over. `peek` is not
    // `flipped`, so a tap during the look still starts the round.
    [...board.children].forEach((card) => {
      card.classList.add("peek");
      card.setAttribute("aria-label", card.dataset.name);
    });
    L.say("Look at the pictures!");
    clearNext();
    cancelNext = L.afterSpeech(() => {
      if (!board) return;
      [...board.children].forEach((card) => {
        card.classList.remove("peek");
        if (card.classList.contains("flipped") || card.classList.contains("matched")) return;
        card.setAttribute("aria-label", "Hidden card");
      });
      // A tap already started the round; don't talk over that card's name.
      if (firstPick || matchedCount) return;
      L.sayPrompt("Find the matching pairs!");
    }, { minMs: 1400, beatMs: 200, maxMs: 4500 });
  }

  function start() {
    clearTimers();
    clearNext();
    rounds = 0;
    bestAtStart = L.getHighScore("memoryBest");
    celebrated = false;
    setIndex = -1;
    L.bumpBadge("memoryScoreVal", 0);
    const bestEl = document.getElementById("memoryBestVal");
    if (bestEl) bestEl.textContent = bestAtStart;
    setupRound();
  }

  function stop() {
    clearTimers();
    clearNext();
    const b = document.getElementById("memoryBoard");
    if (b) b.innerHTML = "";
    firstPick = null;
    lock = false;
  }

  L.games.memory = { screen: "memoryGame", start, stop };
})();
