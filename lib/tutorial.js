// ---------- Tutorial overlays ----------
// Tiny first-visit hint system. Each game registers its own hint
// (a short message + an emoji), and the first time the kid lands on
// that screen the hint slides up at the bottom. Auto-dismisses after
// ~3.5 seconds, on the next tap anywhere, or when the screen changes. Persistent — once dismissed for a given
// game it never re-fires unless storage is cleared.
(function () {
  const SEEN_PREFIX = "lawson:tutSeen:";

  function hasSeen(gameId) {
    try { return localStorage.getItem(SEEN_PREFIX + gameId) === "1"; }
    catch (_) { return false; }
  }
  function markSeen(gameId) {
    try { localStorage.setItem(SEEN_PREFIX + gameId, "1"); }
    catch (_) {}
  }

  const HINTS = {
    pop: {
      emoji: "🎈",
      text: "Tap balloons to pop them!",
    },
    whack: {
      emoji: "🐹",
      text: "Tap the animals before they hide!",
    },
    find: {
      emoji: "🔍",
      text: "Find the named thing in the scene!",
    },
    cook: {
      emoji: "🥞",
      text: "Tap the bottle to pour pancake batter!",
    },
    dino: {
      emoji: "🦖",
      text: "Tap or drag: soap, shower, towel!",
    },
    garden: {
      emoji: "🌱",
      text: "Tap a pot, then tap the can and the pot!",
    },
    dollhouse: {
      emoji: "📬",
      text: "Tap the mailbox!",
    },
    animaltrain: {
      emoji: "🚂",
      text: "Tap an animal, then toot the whistle!",
    },
    oceanfriends: {
      emoji: "🐠",
      text: "Tap a friend and pop a bubble!",
    },
    scene: {
      emoji: "🖼️",
      text: "Drag stickers onto the picture!",
    },
    farm: {
      emoji: "🏡",
      text: "Tap a tool, then tap an animal!",
    },
    icecream: {
      emoji: "🍦",
      text: "Tap a flavor to scoop it, then tap Eat!",
    },
    train: {
      emoji: "🚂",
      text: "Tap the engine to drive the train!",
    },
    music: {
      emoji: "🎵",
      text: "Tap the drums, bars, and bells to play!",
    },
    socks: {
      emoji: "🧦",
      text: "Tap the sock that matches!",
    },
    peekaboo: {
      emoji: "🙈",
      text: "Tap a blanket to find the friend!",
    },
    shadows: {
      emoji: "🌑",
      text: "Tap the picture that matches the shadow!",
    },
    sky: {
      emoji: "🌤️",
      text: "Tap the weather you see in the window!",
    },
    blocks: {
      emoji: "🔷",
      text: "Tap the block that matches the shape!",
    },
    picnic: {
      emoji: "🧺",
      text: "Tap the snack your friend wants!",
    },
    hats: {
      emoji: "🎩",
      text: "Tap the hat that fits the day!",
    },
    zoo: {
      emoji: "🦁",
      text: "Tap the animal that lives here!",
    },
    boats: {
      emoji: "⛵",
      text: "Tap the boat that belongs on the water!",
    },
    mail: {
      emoji: "💌",
      text: "Tap the mailbox that matches the letter!",
    },
    kites: {
      emoji: "🪁",
      text: "Tap the kite that matches!",
    },
    balloons: {
      emoji: "🎈",
      text: "Tap the balloon that matches!",
    },
    pokequiz: {
      emoji: "🐾",
      text: "Tap the creature that matches the shadow!",
    },
    pokerace: {
      emoji: "🍔",
      text: "Pick a driver and a food kart, then steer to the finish!",
    },
    cupcakes: {
      emoji: "🧁",
      text: "Tap the cupcake that matches!",
    },
  };

  function buildOverlay(gameId, hint) {
    const overlay = document.createElement("div");
    overlay.className = "tutorial-overlay";
    overlay.dataset.tutorial = gameId;
    overlay.setAttribute("role", "status");
    overlay.innerHTML = `
      <div class="tutorial-pill">
        <span class="tutorial-emoji">${hint.emoji}</span>
        <span class="tutorial-text">${hint.text}</span>
      </div>`;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add("show"));
    const dismiss = () => {
      overlay.classList.remove("show");
      setTimeout(() => overlay.remove(), 400);
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("touchstart", dismiss, true);
      window.removeEventListener("lawson:screen", dismiss);
    };
    // The pill lets taps through (CSS pointer-events: none) so the kid's
    // first tap lands on the game, not on the hint; that tap also dismisses it.
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("touchstart", dismiss, true);
    // Leaving the screen takes the hint with it.
    window.addEventListener("lawson:screen", dismiss);
    const scale = (window.Lawson && window.Lawson.paceScale) ? window.Lawson.paceScale() : 1;
    setTimeout(dismiss, 3800 * scale);
  }

  // Bumped whenever the screen changes, so a hint queued for a game
  // the kid already left never pops up on the next screen.
  let hintToken = 0;
  function showHint(gameId) {
    if (!HINTS[gameId]) return;
    if (hasSeen(gameId)) return;
    const token = ++hintToken;
    setTimeout(() => {
      if (token !== hintToken) return;
      const active = document.querySelector(".screen.active");
      if (!active || findGameForScreen(active.id) !== gameId) return;
      const settings = document.getElementById("settingsOverlay");
      if (settings && settings.classList.contains("open")) return;
      let hint = HINTS[gameId];
      if (gameId === "dollhouse") {
        const stage = document.getElementById("dollhouseStage");
        const view = stage && stage.dataset.view;
        if (view === "hub") hint = { emoji: "🐱", text: "Open a room and play!" };
        else if (view && view !== "mail") return;
      }
      markSeen(gameId);
      buildOverlay(gameId, hint);
    }, 600);
  }

  // Any time a game screen opens (app.js's show() announces it as a
  // lawson:screen event), peek at the screen id and offer a hint for it.
  function findGameForScreen(screenId) {
    const games = (window.Lawson && window.Lawson.games) || {};
    for (const id in games) {
      if (games[id] && games[id].screen === screenId) return id;
    }
    return null;
  }

  window.addEventListener("lawson:screen", (e) => {
    hintToken += 1;
    const id = e.detail && e.detail.id;
    const gameId = id && findGameForScreen(id);
    if (gameId) showHint(gameId);
  });

  // Expose a manual reset for parents tinkering in the console.
  window.__resetTutorials = function () {
    Object.keys(HINTS).forEach((k) => {
      try { localStorage.removeItem(SEEN_PREFIX + k); } catch (_) {}
    });
    console.log("Tutorials reset; next visit to each game will show its hint.");
  };
})();
