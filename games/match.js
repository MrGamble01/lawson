// ---------- Matching game ----------
// "Find the match": show one target up top and three choices below; he taps
// the one that matches. Streak counter persists across sessions so opening
// the app shows the previous best.
(function () {
  const L = window.Lawson;

  const POOL = [
    { emoji: "🐶", name: "dog" },
    { emoji: "🐱", name: "cat" },
    { emoji: "🐮", name: "cow" },
    { emoji: "🐷", name: "pig" },
    { emoji: "🦆", name: "duck" },
    { emoji: "🐑", name: "sheep" },
    { emoji: "🐴", name: "horse" },
    { emoji: "🦁", name: "lion" },
    { emoji: "🐸", name: "frog" },
    { emoji: "🐵", name: "monkey" },
    { emoji: "🐘", name: "elephant" },
    { emoji: "🐝", name: "bee" },
    { emoji: "🍎", name: "apple" },
    { emoji: "🍌", name: "banana" },
    { emoji: "🍓", name: "strawberry" },
    { emoji: "🍇", name: "grapes" },
    { emoji: "🍉", name: "watermelon" },
    { emoji: "🥕", name: "carrot" },
    { emoji: "🌽", name: "corn" },
    { emoji: "⭐", name: "star" },
    { emoji: "❤️", name: "heart" },
    { emoji: "🌈", name: "rainbow" },
    { emoji: "☀️", name: "sun" },
    { emoji: "🌙", name: "moon" },
    { emoji: "⚽", name: "ball" },
    { emoji: "🚗", name: "car" },
    { emoji: "🚂", name: "train" },
    { emoji: "✈️", name: "plane" },
    { emoji: "🚀", name: "rocket" },
    { emoji: "🎈", name: "balloon" },
    { emoji: "🎁", name: "present" },
    { emoji: "🌸", name: "flower" },
  ];

  function pickRandom(arr, n) {
    const copy = arr.slice();
    const out = [];
    while (out.length < n && copy.length) {
      const i = Math.floor(Math.random() * copy.length);
      out.push(copy.splice(i, 1)[0]);
    }
    return out;
  }

  let score = 0;
  let bestAtStart = 0;
  let celebrated = false;
  let answered = false;
  let wrongTimer = null;
  function clearWrong() {
    if (wrongTimer) clearTimeout(wrongTimer);
    wrongTimer = null;
  }

  function maybeCelebrateRecord(value) {
    if (value > bestAtStart && !celebrated) {
      celebrated = true;
      (L.whileHere || setTimeout)(() => L.celebrateNewHigh(value), 700);
    }
    L.bumpHighScore("matchBest", value);
  }

  let cancelNext = null;
  function clearNext() { if (cancelNext) cancelNext(); cancelNext = null; }

  function newRound(speakPrompt) {
    answered = false;
    clearWrong();
    const target = document.getElementById("matchTarget");
    const choices = document.getElementById("matchChoices");
    target.innerHTML = "";
    choices.innerHTML = "";

    const [answer, d1, d2] = pickRandom(POOL, 3);
    const question = `Find the ${answer.name}`;
    const prompt = document.getElementById("matchPrompt");
    if (prompt) prompt.textContent = question;
    const options = [answer, d1, d2].sort(() => Math.random() - 0.5);

    // A real button, not a role=img div: onTap() will not overwrite an
    // existing role, so marking the example as an image left it tappable
    // but off the keyboard. The name matches the spoken prompt so a
    // screen reader and the storyteller say the same thing.
    const targetEl = document.createElement("button");
    targetEl.type = "button";
    targetEl.className = "match-target-item";
    targetEl.textContent = answer.emoji;
    targetEl.setAttribute("aria-label", question);
    L.onTap(targetEl, () => L.sayPrompt(question));
    target.appendChild(targetEl);

    if (speakPrompt) L.sayPrompt(question);

    options.forEach((item) => {
      const btn = document.createElement("button");
      btn.className = "match-choice";
      btn.textContent = item.emoji;
      btn.setAttribute("aria-label", item.name);
      L.onTap(btn, (e) => {
        if (answered) return;
        if (item.emoji === answer.emoji) {
          answered = true;
          L.happySound();
          score += 1;
          if (score >= 10) L.earnSticker && L.earnSticker("match10");
          // Bobo peeks up to cheer every 5 correct.
          if (score > 0 && score % 5 === 0) L.boboCheer && L.boboCheer();
          L.bumpBadge("matchScoreVal", score);
          maybeCelebrateRecord(score);
          document.getElementById("matchBestVal").textContent = L.getHighScore("matchBest");

          const c = L.cheer();
          if (score % 5 === 0) L.say(`${c} ${score} in a row!`);
          else                 L.say(c);

          btn.classList.add("correct");
          // The name carries the correct state during the cheer.
          btn.setAttribute("aria-label", `${item.name}, correct`);
          const p = L.pointOf(e);
          L.sparkleAt(p.x, p.y);
          clearNext();
          cancelNext = L.afterSpeech(() => newRound(true), { minMs: 1300 });
        } else {
          L.buzzSound();
          L.sayPrompt(question);
          btn.classList.add("wrong");
          clearWrong();
          wrongTimer = setTimeout(() => {
            btn.classList.remove("wrong");
            wrongTimer = null;
          }, 500);
        }
      });
      choices.appendChild(btn);
    });
  }

  function start() {
    score = 0;
    bestAtStart = L.getHighScore("matchBest");
    celebrated = false;
    document.getElementById("matchScoreVal").textContent = "0";
    document.getElementById("matchBestVal").textContent = bestAtStart;
    newRound(true);
  }

  function stop() { clearNext(); clearWrong(); }

  L.games.match = { screen: "matchGame", start, stop };
})();
