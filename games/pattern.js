// ---------- Pattern ----------
// "What comes next?" A repeating sequence with the last cell hidden;
// tap one of three choices to complete it. Templates cover AB, AABB,
// ABB, ABC, AAB so it builds toward real pattern recognition.
(function () {
  const L = window.Lawson;

  // Each set is a single visual theme so a round doesn't mix colors
  // with animals (too noisy for a toddler to read the rule).
  const ITEM_SETS = [
    [{ e: "🔴", n: "red"    }, { e: "🔵", n: "blue"   }, { e: "🟡", n: "yellow" }, { e: "🟢", n: "green" }],
    [{ e: "⭐", n: "star"   }, { e: "❤️", n: "heart"  }, { e: "🌈", n: "rainbow"}],
    [{ e: "🐶", n: "dog"    }, { e: "🐱", n: "cat"    }, { e: "🐮", n: "cow"    }],
    [{ e: "🍎", n: "apple"  }, { e: "🍌", n: "banana" }, { e: "🍇", n: "grapes" }],
    [{ e: "🚗", n: "car"    }, { e: "🚂", n: "train"  }, { e: "✈️", n: "plane"  }],
    [{ e: "🦁", n: "lion"   }, { e: "🐸", n: "frog"   }, { e: "🐝", n: "bee"    }],
  ];

  // ABAB only. More complex patterns (AABB, ABB, ABC) require
  // abstraction a 3-year-old typically hasn't developed yet — simple
  // alternation is the sweet spot for this age. The first visits are
  // even shorter: two pictures, then three, then the longer row.
  const PATTERNS = [
    { seq: [0,1,0,1],     answer: 0 }, // ABAB → A
    { seq: [0,1,0,1,0],   answer: 1 }, // ABABA → B
    { seq: [0,1,0,1,0,1], answer: 0 }, // ABABAB → A
  ];
  function templateFor(points) {
    if (points < 2) return { seq: [0, 1], answer: 0 };       // AB → A
    if (points < 4) return { seq: [0, 1, 0], answer: 1 };    // ABA → B
    return PATTERNS[Math.floor(Math.random() * PATTERNS.length)];
  }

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
  let bestAtStart = 0;
  let celebrated = false;

  function maybeCelebrateRecord(value) {
    if (value > bestAtStart && !celebrated) {
      celebrated = true;
      (L.whileHere || setTimeout)(() => L.celebrateNewHigh(value), 800);
    }
    L.bumpHighScore("patternBest", value);
  }

  function newRound() {
    answered = false;
    clearWrong();
    const set = ITEM_SETS[Math.floor(Math.random() * ITEM_SETS.length)];
    const order = L.shuffled(set.map((_, i) => i));
    const tmpl = templateFor(score);

    const item = (idx) => set[order[idx % order.length]];
    const seq = tmpl.seq.map(item);
    const answer = item(tmpl.answer);

    // Distractors: any other items from the set used in the sequence.
    const used = new Set();
    seq.forEach((s) => used.add(s.e));
    used.add(answer.e);
    const others = set.filter((s) => !used.has(s.e));
    // Fall back to sequence members (other than the answer) if the set
    // is too small for a fresh distractor.
    const fillFrom = (others.length >= 2 ? others : set.filter((s) => s.e !== answer.e));
    const choices = L.shuffled([answer, fillFrom[0], fillFrom[1] || fillFrom[0]]);

    const seqEl = document.getElementById("patternSeq");
    seqEl.innerHTML = "";
    seqEl.classList.toggle("pattern-seq--easy", tmpl.seq.length <= 3);
    seq.forEach((it, i) => {
      const c = document.createElement("span");
      c.className = "pattern-cell pattern-cell--beat";
      c.textContent = it.e;
      // They arrive one after another so the repeat is visible, not only spoken.
      c.style.animationDelay = (i * 0.18) + "s";
      // Sequence names match the spoken words; the emoji stays on the face.
      c.setAttribute("aria-label", it.n);
      seqEl.appendChild(c);
    });
    const q = document.createElement("span");
    q.className = "pattern-cell pattern-cell--q";
    q.textContent = "";
    // An empty span may not carry a name. This slot is a picture of the
    // missing beat, not a control.
    q.setAttribute("role", "img");
    q.setAttribute("aria-label", "What comes next?");
    seqEl.appendChild(q);

    const choicesEl = document.getElementById("patternChoices");
    choicesEl.innerHTML = "";
    choices.forEach((it) => {
      const btn = document.createElement("button");
      btn.className = "pattern-choice";
      btn.textContent = it.e;
      btn.setAttribute("aria-label", it.n);
      L.onTap(btn, (e) => {
        if (answered) return;   // the cheer and the next round are already on their way
        if (e.stopPropagation) e.stopPropagation();
        if (it.e === answer.e) {
          L.happySound();
          score += 1;
          L.bumpBadge("patternScoreVal", score);
          if (score >= 10) L.earnSticker && L.earnSticker("patternPro");
          maybeCelebrateRecord(score);
          document.getElementById("patternBestVal").textContent = L.getHighScore("patternBest");

          q.textContent = it.e;
          q.setAttribute("aria-label", answer.n);
          q.classList.remove("pattern-cell--q");
          q.classList.add("pattern-cell--found");
          L.say(`${L.cheer()} ${answer.n}!`);
          btn.classList.add("correct");
          btn.setAttribute("aria-label", `${it.n}, correct`);
          const p = L.pointOf(e);
          L.sparkleAt(p.x, p.y);
          clearTimeout(activeTimer);
          clearNext();
          answered = true;
          cancelNext = L.afterSpeech(newRound, { minMs: 1700 });
        } else {
          L.buzzSound();
          btn.classList.add("wrong");
          clearWrong();
          wrongTimer = setTimeout(() => {
            btn.classList.remove("wrong");
            wrongTimer = null;
          }, 500);
          // Drop the opening "What comes next?" if it hasn't spoken
          // yet — that 380 ms timer used to land on this nag whenever
          // a toddler tapped before it fired (an enhanced iPad voice
          // takes 300 ms to a second to begin).
          clearTimeout(activeTimer);
          activeTimer = null;
          clearNext();
          L.say("Try again!");
          // Then ask the question again once the nag has been heard
          // (same 380 ms floor when the voice is muted).
          cancelNext = L.afterSpeech(
            () => L.sayPrompt("What comes next?"),
            { minMs: 380, beatMs: 150, maxMs: 3000 },
          );

        }
      });
      choicesEl.appendChild(btn);
    });

    // Name the pictures, then ask. A late-starting voice used to mash
    // the two together when the question was on a fixed timer.
    const heard = seq.map((it) => it.n).join(", ");
    L.say(heard + ".");
    clearTimeout(activeTimer);
    activeTimer = null;
    clearNext();
    cancelNext = L.afterSpeech(
      () => L.sayPrompt("What comes next?"),
      { minMs: 400, beatMs: 150, maxMs: 4000 },
    );
  }

  function start() {
    score = 0;
    bestAtStart = L.getHighScore("patternBest");
    celebrated = false;
    L.bumpBadge("patternScoreVal", 0);
    document.getElementById("patternBestVal").textContent = bestAtStart;
    newRound();
  }
  function stop() { clearTimeout(activeTimer); activeTimer = null; clearNext(); clearWrong(); }

  L.games.pattern = { screen: "patternGame", start, stop };
})();
