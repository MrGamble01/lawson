// ---------- How Many? ----------
// Visual counting then pick the number. Show N items (1-10), three
// number choices below, pick the right one. Different cognitive task
// from Count (which is tap-each-in-turn). This is "subitize then
// label" — a real pre-math skill.
(function () {
  const L = window.Lawson;

  const ITEMS = [
    { name: "apple",   plural: "apples",      emoji: "🍎" },
    { name: "balloon", plural: "balloons",    emoji: "🎈" },
    { name: "star",    plural: "stars",       emoji: "⭐" },
    { name: "heart",   plural: "hearts",      emoji: "❤️" },
    { name: "fish",    plural: "fish",        emoji: "🐟" },
    { name: "duck",    plural: "ducks",       emoji: "🦆" },
    { name: "car",     plural: "cars",        emoji: "🚗" },
    { name: "cookie",  plural: "cookies",     emoji: "🍪" },
    { name: "flower",  plural: "flowers",     emoji: "🌸" },
    { name: "banana",  plural: "bananas",     emoji: "🍌" },
    { name: "cake",    plural: "cakes",       emoji: "🍰" },
    { name: "ball",    plural: "balls",       emoji: "⚽" },
  ];
  const NUMBER_WORDS = [
    "", "one", "two", "three", "four", "five",
  ];
  // 3-year-olds reliably subitize to ~3-4. Capping at 5 keeps the
  // game in the comfortable-but-stretching zone — high enough to
  // feel like counting, low enough not to frustrate. The first
  // round is a single picture. Two more stay at one or two.
  const MAX_N = 5;

  let score = 0;
  let answered = false;   // the round is won; late taps wait for the next one
  let activeTimer = null;
  let cancelNext = null;
  let wrongTimer = null;
  function clearNext() { if (cancelNext) cancelNext(); cancelNext = null; }
  function clearWrong() {
    if (wrongTimer) clearTimeout(wrongTimer);
    wrongTimer = null;
  }
  let answer = 0;
  let lastItem = null;
  let lastN = 0;
  let bestAtStart = 0;
  let celebrated = false;

  function maybeCelebrateRecord(value) {
    if (value > bestAtStart && !celebrated) {
      celebrated = true;
      (L.whileHere || setTimeout)(() => L.celebrateNewHigh(value), 800);
    }
    L.bumpHighScore("howmanyBest", value);
  }

  function pickRound() {
    const pool = ITEMS.filter((x) => x !== lastItem);
    const item = pool[Math.floor(Math.random() * pool.length)];
    const cap = score < 1 ? 1 : score < 3 ? 2 : score < 5 ? 3 : MAX_N;
    let n = 1;
    if (cap > 1) {
      let guard = 0;
      do { n = 1 + Math.floor(Math.random() * cap); guard++; } while (n === lastN && guard < 8);
    }
    lastItem = item; lastN = n;
    return { item, n };
  }

  function distractors(correct) {
    const choices = new Set([correct]);
    let tries = 0;
    while (choices.size < 3 && tries++ < 40) {
      // Prefer near-misses (±1, ±2) so the distinction is meaningful.
      const delta = (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 3));
      const c = Math.max(1, Math.min(MAX_N, correct + delta));
      if (c !== correct) choices.add(c);
    }
    return L.shuffled([...choices]);
  }

  function newRound() {
    answered = false;
    clearWrong();
    const { item, n } = pickRound();
    const prompt = document.getElementById("howmanyPrompt");
    // "How many cookies?" stays plural even when one cookie is showing.
    const question = `How many ${item.plural}?`;
    if (prompt) prompt.textContent = question;
    answer = n;

    const stage = document.getElementById("howmanyStage");
    stage.innerHTML = "";
    for (let i = 0; i < n; i++) {
      const tile = document.createElement("div");
      tile.className = "howmany-item";
      tile.textContent = item.emoji;
      tile.style.animationDelay = (i * 0.06) + "s";
      stage.appendChild(tile);
    }

    const choicesEl = document.getElementById("howmanyChoices");
    choicesEl.innerHTML = "";
    distractors(n).forEach((c) => {
      const btn = document.createElement("button");
      btn.className = "howmany-choice";
      btn.textContent = c;
      // Dots under the digit, so a kid who cannot read the number can
      // match the pictures they just counted. The digit stays the only
      // text, which the tests and the screen reader name both use.
      btn.setAttribute("data-pips", String(c));
      // Name matches the spoken number word; the digit stays on the face.
      btn.setAttribute("aria-label", NUMBER_WORDS[c] || String(c));
      L.onTap(btn, (e) => {
        if (answered) return;   // the cheer and the next round are already on their way
        if (e.stopPropagation) e.stopPropagation();
        if (c === answer) {
          L.happySound();
          score += 1;
          L.bumpBadge("howmanyScoreVal", score);
          if (score >= 10) L.earnSticker && L.earnSticker("mathStar");
          if (score > 0 && score % 5 === 0) L.boboCheer && L.boboCheer();
          maybeCelebrateRecord(score);
          document.getElementById("howmanyBestVal").textContent = L.getHighScore("howmanyBest");
          L.say(`${NUMBER_WORDS[n] || n}! ${L.cheer()}`);
          btn.classList.add("correct");
          const p = L.pointOf(e);
          L.sparkleAt(p.x, p.y);
          clearTimeout(activeTimer);
          clearNext();
          answered = true;
          cancelNext = L.afterSpeech(newRound, { minMs: 1800 });
        } else {
          L.buzzSound();
          btn.classList.add("wrong");
          clearWrong();
          wrongTimer = setTimeout(() => {
            btn.classList.remove("wrong");
            wrongTimer = null;
          }, 500);
          // Drop the opening "How many …?" if it hasn't spoken yet —
          // that 450 ms timer used to land on this nag whenever a
          // toddler tapped before it fired (an enhanced iPad voice
          // takes 300 ms to a second to begin).
          clearTimeout(activeTimer);
          activeTimer = null;
          clearNext();
          L.say("Count them again!");
          // Then ask the question again once the nag has been heard
          // (same 450 ms floor when the voice is muted).
          cancelNext = L.afterSpeech(
            () => L.sayPrompt(question),
            { minMs: 450, beatMs: 150, maxMs: 3000 },
          );

        }
      });
      choicesEl.appendChild(btn);
    });

    activeTimer = setTimeout(
      () => L.sayPrompt(question),
      450
    );
  }

  function start() {
    score = 0;
    bestAtStart = L.getHighScore("howmanyBest");
    celebrated = false;
    lastItem = null; lastN = 0;
    L.bumpBadge("howmanyScoreVal", 0);
    document.getElementById("howmanyBestVal").textContent = bestAtStart;
    newRound();
  }
  function stop() { clearTimeout(activeTimer); activeTimer = null; clearNext(); clearWrong(); }

  L.games.howmany = { screen: "howmanyGame", start, stop };
})();
