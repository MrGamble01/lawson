// ---------- Peekaboo! ----------
// A bedtime page. One friend hides under a blanket. The voice asks
// where they are; a tap lifts the right blanket. A miss keeps the
// points already won. Each find is one round in Play Stats.
(function () {
  const L = window.Lawson;

  const FRIENDS = [
    { e: "🐰", n: "bunny" },
    { e: "🐻", n: "bear" },
    { e: "🦉", n: "owl" },
    { e: "🦆", n: "duck" },
    { e: "🐱", n: "kitten" },
    { e: "🐸", n: "frog" },
  ];
  const PLACES = ["Left", "Middle", "Right"];

  let score = 0;
  let answered = false;
  let cancelNext = null;
  let question = "Where is the bunny?";
  let lastName = "";
  let bestAtStart = 0;
  let celebrated = false;
  let hideTimers = [];

  function clearNext() { if (cancelNext) cancelNext(); cancelNext = null; }
  function clearHideTimers() {
    hideTimers.forEach(clearTimeout);
    hideTimers = [];
  }

  function maybeCelebrateRecord(value) {
    if (value > bestAtStart && !celebrated) {
      celebrated = true;
      (L.whileHere || setTimeout)(() => L.celebrateNewHigh(value), 800);
    }
    L.bumpHighScore("peekabooBest", value);
  }

  function newRound() {
    answered = false;
    clearHideTimers();
    const pool = FRIENDS.filter((f) => f.n !== lastName);
    const friend = pool[Math.floor(Math.random() * pool.length)];
    lastName = friend.n;
    // The first find is two blankets. Three comes after that win.
    const places = score < 1 ? ["Left", "Right"] : PLACES;
    const hiding = Math.floor(Math.random() * places.length);
    question = `Where is the ${friend.n}?`;

    const prompt = document.getElementById("peekabooPrompt");
    if (prompt) {
      prompt.textContent = "";
      const who = document.createElement("span");
      who.className = "peek-who";
      who.setAttribute("aria-hidden", "true");
      who.textContent = friend.e;
      const words = document.createElement("span");
      words.className = "peek-words";
      words.textContent = question;
      prompt.append(who, words);
    }

    const row = document.getElementById("peekabooBlankets");
    if (!row) return;
    row.innerHTML = "";
    places.forEach((place, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "peek-blanket";
      btn.setAttribute("aria-label", `${place} blanket`);
      const face = document.createElement("span");
      face.className = "peek-friend";
      face.setAttribute("aria-hidden", "true");
      face.textContent = i === hiding ? friend.e : "";
      const cover = document.createElement("span");
      cover.className = "peek-cover";
      cover.setAttribute("aria-hidden", "true");
      btn.appendChild(face);
      btn.appendChild(cover);
      L.onTap(btn, (e) => onPick(btn, i === hiding, friend, e));
      row.appendChild(btn);
    });

    L.sayPrompt(question);
  }

  function onPick(btn, right, friend, e) {
    if (answered) return;
    if (!right) {
      L.buzzSound();
      btn.classList.add("wrong");
      const id = setTimeout(() => btn.classList.remove("wrong"), 450);
      hideTimers.push(id);
      clearNext();
      L.say("Try again!");
      cancelNext = L.afterSpeech(
        () => L.sayPrompt(question),
        { minMs: 450, beatMs: 150, maxMs: 3000 },
      );
      return;
    }
    answered = true;
    L.happySound();
    score += 1;
    L.bumpBadge("peekabooScoreVal", score);
    try { L.noteRound(); } catch (_) {}
    if (score % 3 === 0 && L.boboCheer) L.boboCheer();
    maybeCelebrateRecord(score);
    const bestEl = document.getElementById("peekabooBestVal");
    if (bestEl) bestEl.textContent = L.getHighScore("peekabooBest");
    btn.classList.add("found");
    btn.setAttribute("aria-label", `${friend.n}, peekaboo`);
    const p = L.pointOf(e);
    L.sparkleAt(p.x, p.y);
    L.say(`${L.cheer()} ${friend.n}!`);
    clearNext();
    cancelNext = L.afterSpeech(newRound, { minMs: 1500 });
  }

  function start() {
    score = 0;
    bestAtStart = L.getHighScore("peekabooBest");
    celebrated = false;
    lastName = "";
    L.bumpBadge("peekabooScoreVal", 0);
    const bestEl = document.getElementById("peekabooBestVal");
    if (bestEl) bestEl.textContent = bestAtStart;
    newRound();
  }

  function stop() {
    clearHideTimers();
    clearNext();
    answered = true;
    const row = document.getElementById("peekabooBlankets");
    if (row) row.innerHTML = "";
  }

  L.games.peekaboo = { screen: "peekabooGame", start, stop };
})();
