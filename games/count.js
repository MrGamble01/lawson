// ---------- Counting ----------
// One round shows N (1-5) of the same item scattered across the screen.
// "Count the apples!" — Lawson taps each one in turn; voice counts along
// ("one... two... three...") and each tapped item gets a green check.
// When all are tapped, total is announced and a new round starts.
// High score = total items counted across the session-long run.
(function () {
  const L = window.Lawson;

  const ITEMS = [
    { name: "apple",      plural: "apples",      emoji: "🍎" },
    { name: "banana",     plural: "bananas",     emoji: "🍌" },
    { name: "star",       plural: "stars",       emoji: "⭐" },
    { name: "heart",      plural: "hearts",      emoji: "❤️" },
    { name: "balloon",    plural: "balloons",    emoji: "🎈" },
    { name: "flower",     plural: "flowers",     emoji: "🌸" },
    { name: "fish",       plural: "fish",        emoji: "🐟" },
    { name: "duck",       plural: "ducks",       emoji: "🦆" },
    { name: "car",        plural: "cars",        emoji: "🚗" },
    { name: "cookie",     plural: "cookies",     emoji: "🍪" },
    { name: "strawberry", plural: "strawberries",emoji: "🍓" },
    { name: "cake",       plural: "cakes",       emoji: "🍰" },
  ];

  const NUMBER_WORDS = ["", "one", "two", "three", "four", "five"];

  let total = 0;
  let activeTimer = null;
  let cancelNext = null;
  let sparkleTimers = [];
  function clearNext() { if (cancelNext) cancelNext(); cancelNext = null; }
  function clearSparkles() {
    sparkleTimers.forEach((id) => clearTimeout(id));
    sparkleTimers = [];
  }
  let bestAtStart = 0;
  let celebrated = false;

  function maybeCelebrateRecord(value) {
    if (value > bestAtStart && !celebrated) {
      celebrated = true;
      (L.whileHere || setTimeout)(() => L.celebrateNewHigh(value), 900);
    }
    L.bumpHighScore("countBest", value);
  }

  function chooseRound(prevItem) {
    // Pick a different item from last round. The first picture is one
    // thing to tap, then two, then three, and only then a full 1–5.
    const pool = ITEMS.filter((x) => x !== prevItem);
    const item = pool[Math.floor(Math.random() * pool.length)];
    const cap = total < 1 ? 1 : total < 3 ? 2 : total < 6 ? 3 : 5;
    const n = 1 + Math.floor(Math.random() * cap);
    return { item, n };
  }

  function startRound(prevItem) {
    const stage = document.getElementById("countStage");
    const prompt = document.getElementById("countPrompt");
    const { item, n } = chooseRound(prevItem);

    const word = n === 1 ? item.name : item.plural;
    // One picture is a tap, not a count. "Tap the apple!" matches the
    // single big picture; "Count the apples!" starts once there are more.
    prompt.textContent = n === 1 ? `Tap the ${word}!` : `Count the ${word}!`;

    stage.innerHTML = "";
    clearSparkles();
    let tappedSoFar = 0;
    const tiles = [];

    for (let i = 0; i < n; i++) {
      const tile = document.createElement("button");
      tile.className = "count-item";
      tile.textContent = item.emoji;
      tile.setAttribute("aria-label", item.name);
      // Stagger entry slightly for a satisfying cascade.
      tile.style.animationDelay = (i * 0.06) + "s";

      L.onTap(tile, (e) => {
        if (e.stopPropagation) e.stopPropagation();
        if (tile.classList.contains("counted")) return;

        // A fast tap used to leave the 350 ms opening prompt running, so
        // "Count the apples!" landed on top of "one".
        clearTimeout(activeTimer);
        activeTimer = null;

        tappedSoFar += 1;
        total += 1;
        tile.classList.add("counted");
        // The name carries the state, so a screen reader knows which ones
        // are done (the tick is visual only; a second tap is ignored).
        tile.setAttribute("aria-label", `${item.name}, counted`);
        L.beep(400 + tappedSoFar * 80, 0.12, "triangle");
        L.say(NUMBER_WORDS[tappedSoFar] || String(tappedSoFar));
        L.bumpBadge("countScoreVal", total);
        if (total >= 25) L.earnSticker && L.earnSticker("count25");
        maybeCelebrateRecord(total);
        document.getElementById("countBestVal").textContent = L.getHighScore("countBest");

        if (tappedSoFar === n) {
          // Once the spoken number has been heard, announce the total +
          // cheer: a beat after the line ends, never sooner than the old
          // fixed wait, and bounded in case the engine never says.
          clearNext();
          cancelNext = L.afterSpeech(() => {
            L.happySound();
            L.say(`There ${n === 1 ? "is" : "are"} ${NUMBER_WORDS[n]} ${n === 1 ? item.name : item.plural}. ${L.cheer()}`);
            // Confetti from the center of the stage.
            const r = stage.getBoundingClientRect();
            for (let k = 0; k < 6; k++) {
              sparkleTimers.push(setTimeout(() => L.sparkleAt(
                r.left + r.width / 2 + (Math.random() - 0.5) * 80,
                r.top  + r.height / 2 + (Math.random() - 0.5) * 80,
              ), k * 50));
            }
            // Next round, once the total and the cheer have been heard.
            clearNext();
            cancelNext = L.afterSpeech(() => startRound(item), { minMs: 2400 });
          }, { beatMs: 150, minMs: 600, maxMs: 3000 });
        }
      });

      tiles.push(tile);
      stage.appendChild(tile);
    }

    // Voice prompt after a beat so it doesn't fight the navigation chime.
    activeTimer = setTimeout(() => L.sayPrompt(prompt.textContent), 350);
  }

  function start() {
    total = 0;
    bestAtStart = L.getHighScore("countBest");
    celebrated = false;
    L.bumpBadge("countScoreVal", 0);
    document.getElementById("countBestVal").textContent = bestAtStart;
    startRound(null);
  }

  function stop() {
    clearTimeout(activeTimer);
    activeTimer = null;
    clearNext();
    clearSparkles();
    const stage = document.getElementById("countStage");
    if (stage) stage.innerHTML = "";
  }

  L.games.count = { screen: "countGame", start, stop };
})();
