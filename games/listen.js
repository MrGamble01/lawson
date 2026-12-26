// ---------- Listen & Find ----------
// Pure auditory recognition: the kid hears "Quack quack! Find the duck!"
// and taps the matching emoji among three choices. Unlike Match, the
// target is never shown — they have to recognize by sound alone. A
// "🔁 Hear it again" button repeats the clue without penalty.
(function () {
  const L = window.Lawson;

  const POOL = [
    { e: "🐶", n: "dog",        s: "Woof woof!" },
    { e: "🐱", n: "cat",        s: "Meow!" },
    { e: "🐮", n: "cow",        s: "Moo!" },
    { e: "🐷", n: "pig",        s: "Oink oink!" },
    { e: "🦆", n: "duck",       s: "Quack quack!" },
    { e: "🐑", n: "sheep",      s: "Baa!" },
    { e: "🐝", n: "bee",        s: "Buzz buzz!" },
    { e: "🦁", n: "lion",       s: "Roar!" },
    { e: "🐸", n: "frog",       s: "Ribbit!" },
    { e: "🐴", n: "horse",      s: "Neigh!" },
    { e: "🐵", n: "monkey",     s: "Ooh ooh ah ah!" },
    { e: "🐘", n: "elephant",   s: "Toot!" },
    { e: "🚗", n: "car",        s: "Beep beep!" },
    { e: "🚂", n: "train",      s: "Choo choo!" },
    { e: "✈️", n: "plane",      s: "Wheee!" },
    { e: "🚒", n: "fire truck", s: "Wee-oh wee-oh!" },
    { e: "🚀", n: "rocket",     s: "Blast off!" },
    { e: "⛵", n: "boat",       s: "Toot toot!" },
  ];

  let score = 0;
  let answered = false;   // the round is won; late taps wait for the next one
  let answer = null;
  let activeTimer = null;
  // Cancels a pending "next round" that is waiting for the cheer to finish.
  let cancelNext = null;
  let wrongTimer = null;
  function clearNext() { if (cancelNext) cancelNext(); cancelNext = null; }
  function clearWrong() {
    if (wrongTimer) clearTimeout(wrongTimer);
    wrongTimer = null;
  }
  let bestAtStart = 0;
  let celebrated = false;

  function maybeCelebrateRecord(value) {
    if (value > bestAtStart && !celebrated) {
      celebrated = true;
      (L.whileHere || setTimeout)(() => L.celebrateNewHigh(value), 800);
    }
    L.bumpHighScore("listenBest", value);
  }

  function deal() {
    const c = POOL.slice();
    // The first two finds are a pair of pictures. Three come after that.
    const count = score < 2 ? 2 : 3;
    const out = [];
    while (out.length < count && c.length) out.push(c.splice(Math.floor(Math.random() * c.length), 1)[0]);
    return out;
  }

  function speakClue() {
    if (!answer) return;
    L.sayPrompt(`${answer.s} Find the ${answer.n}!`);
  }

  function newRound() {
    answered = false;
    clearWrong();
    const stage = document.getElementById("listenChoices");
    if (!stage) return;
    stage.innerHTML = "";

    const dealt = deal();
    answer = dealt[0];
    const opts = L.shuffled(dealt);
    if (dealt.length < 3) stage.classList.add("listen-choices--easy");
    else stage.classList.remove("listen-choices--easy");

    opts.forEach((item) => {
      const btn = document.createElement("button");
      btn.className = "listen-choice";
      btn.textContent = item.e;
      btn.setAttribute("aria-label", item.n);
      L.onTap(btn, (e) => {
        if (answered) return;   // the cheer and the next round are already on their way
        if (item.n === answer.n) {
          L.happySound();
          score += 1;
          L.bumpBadge("listenScoreVal", score);
          if (score >= 10) L.earnSticker && L.earnSticker("listen10");
          if (score > 0 && score % 5 === 0) L.boboCheer && L.boboCheer();
          maybeCelebrateRecord(score);
          document.getElementById("listenBestVal").textContent = L.getHighScore("listenBest");

          L.say(`${L.cheer()} It's a ${answer.n}!`);
          btn.classList.add("correct");
          // The name carries the correct state during the cheer.
          btn.setAttribute("aria-label", `${item.n}, correct`);
          const p = L.pointOf(e);
          L.sparkleAt(p.x, p.y);
          // Next round once the cheer has been heard (never sooner than
          // the old fixed delay, so a muted voice feels the same).
          clearTimeout(activeTimer);
          clearNext();
          answered = true;
          cancelNext = L.afterSpeech(newRound, { minMs: 1500 });
        } else {
          // A miss keeps the points. Zeroing the badge made one wrong
          // guess feel like the whole game was lost.
          L.buzzSound();
          btn.classList.add("wrong");
          clearWrong();
          wrongTimer = setTimeout(() => {
            btn.classList.remove("wrong");
            wrongTimer = null;
          }, 500);
          // Cancel a leftover opening clue (it would land on this tap)
          // and wait for one already in flight before asking again.
          // Same 350 ms floor when the voice is muted, plus a beat
          // after the leftover line ends; a silent engine never stalls.
          clearTimeout(activeTimer);
          activeTimer = null;
          clearNext();
          cancelNext = L.afterSpeech(speakClue, { minMs: 350, beatMs: 150, maxMs: 3000 });
        }
      });
      stage.appendChild(btn);
    });

    activeTimer = setTimeout(speakClue, 400);
  }

  function start() {
    score = 0;
    bestAtStart = L.getHighScore("listenBest");
    celebrated = false;
    L.bumpBadge("listenScoreVal", 0);
    document.getElementById("listenBestVal").textContent = bestAtStart;
    const replay = document.getElementById("listenReplay");
    if (replay) L.onTapOnce(replay, (e) => {
      if (e.stopPropagation) e.stopPropagation();
      if (answered) return;   // the cheer is playing; the next clue is on its way
      L.beep(620, 0.08, "triangle");
      // Hear it again is a request: drop a leftover opening clue
      // (and a pending re-ask) so they cannot land on this one.
      clearTimeout(activeTimer);
      activeTimer = null;
      clearNext();
      speakClue();
    });
    newRound();
  }
  function stop() {
    clearTimeout(activeTimer);
    activeTimer = null;
    clearNext();
    clearWrong();
    const stage = document.getElementById("listenChoices");
    if (stage) stage.innerHTML = "";
  }
  L.games.listen = { screen: "listenGame", start, stop };
})();
