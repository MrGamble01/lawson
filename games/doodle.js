// ---------- Doodle (rainbow finger paint) ----------
// Full-screen canvas. Drag a finger or mouse to draw smooth rainbow lines.
// A "Clear" button wipes the canvas. A "Stamp" button drops random happy
// emoji where you tap next. Open-ended play — no scoring, no time limit.
(function () {
  const L = window.Lawson;

  const STAMPS = ["⭐", "❤️", "🌈", "🌸", "🐶", "🐱", "🐸", "🎈", "🚗", "🍎", "🌟", "🦋"];

  // null = rainbow auto-cycle (the original behavior); anything else is
  // a solid-color brush. Listed in order so taps map left-to-right.
  const BRUSHES = [
    { name: "Rainbow", hex: null,      label: "🌈" },
    { name: "Red",     hex: "#ff3b30", label: "" },
    { name: "Orange",  hex: "#ff9500", label: "" },
    { name: "Yellow",  hex: "#ffd60a", label: "" },
    { name: "Green",   hex: "#34c759", label: "" },
    { name: "Blue",    hex: "#007aff", label: "" },
    { name: "Purple",  hex: "#af52de", label: "" },
    { name: "Pink",    hex: "#ff2d92", label: "" },
    { name: "Black",   hex: "#222222", label: "" },
    { name: "Eraser",  hex: null, erase: true, label: "🧼" },
  ];

  // Brush stroke sizes selectable from the bottom-row picker. Eraser is
  // always larger than paint so wipes feel deliberate.
  const SIZES = [
    { name: "Small",  paint: 8,  erase: 22 },
    { name: "Medium", paint: 14, erase: 36 },
    { name: "Large",  paint: 22, erase: 56 },
  ];

  let canvas, ctx;
  let drawing = false;
  let last = null;
  let hue = 0;
  let mode = "paint"; // "paint" | "stamp"
  let stampTimeout = null;
  let unlisten = null;
  let lastStampAt = 0; // throttle continuous stamping while dragging
  let brush = BRUSHES[0]; // current brush; null hex => rainbow
  let size = SIZES[1];   // current stroke size
  let praised = false;
  let cancelPraise = null;
  function clearPraise() { if (cancelPraise) cancelPraise(); cancelPraise = null; }

  // Five snapshots on a phone. A retina iPad frame is several megabytes,
  // so those canvases keep two.
  const UNDO_LIMIT = 5;
  let undoStack = [];
  let moveFrame = 0;
  let pendingMove = null;

  function undoLimit() {
    const pixels = (canvas && canvas.width ? canvas.width : 0) * (canvas && canvas.height ? canvas.height : 0);
    // A full-screen iPad snapshot is many megabytes. Keep two, not five.
    return pixels > 1500000 ? 2 : UNDO_LIMIT;
  }

  function snapshot() {
    if (!ctx || !canvas || !canvas.width || !canvas.height) return;
    try {
      undoStack.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      while (undoStack.length > undoLimit()) undoStack.shift();
      updateUndoBtn();
    } catch (_) {
      // Canvas might be tainted in some weird state — fail silently.
    }
  }

  function undo() {
    if (!undoStack.length) return;
    const snap = undoStack.pop();
    // putImageData ignores the current transform, so this restores the
    // raw pixel buffer to the state before the most recent stroke.
    ctx.putImageData(snap, 0, 0);
    L.beep(420, 0.08, "sine");
    L.say("Undo!");
    updateUndoBtn();
  }

  function updateUndoBtn() {
    const btn = document.getElementById("doodleUndo");
    if (btn) btn.disabled = undoStack.length === 0;
  }

  function resize() {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    // Turning an iPad can report a 0-size box for a frame. Writing that
    // into the canvas clears the picture and throws away Undo.
    if (rect.width < 2 || rect.height < 2) return;
    const prev = document.createElement("canvas");
    prev.width = canvas.width;
    prev.height = canvas.height;
    if (canvas.width && canvas.height) prev.getContext("2d").drawImage(canvas, 0, 0);
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.drawImage(prev, 0, 0, rect.width, rect.height);
    // Buffer dimensions just changed — old snapshots no longer match.
    undoStack = [];
    updateUndoBtn();
  }

  function pointIn(e, rect) {
    const r = rect || canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function strokeColor(offset = 0) {
    if (brush.hex) return brush.hex;
    return `hsl(${(hue + offset) % 360}, 90%, 55%)`;
  }

  // Switches the canvas into erase mode (transparent pixels) while the
  // eraser brush is active, then restores normal compositing.
  function withBrushMode(fn) {
    if (brush.erase) {
      const prev = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = "destination-out";
      try { fn(); } finally { ctx.globalCompositeOperation = prev; }
    } else {
      fn();
    }
  }

  function dot(p, r) {
    withBrushMode(() => {
      ctx.fillStyle = brush.erase ? "#000" : strokeColor();
      const radius = brush.erase ? size.erase * 0.7 : (r || size.paint * 0.6);
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function line(a, b) {
    withBrushMode(() => {
      if (brush.erase) {
        ctx.strokeStyle = "#000";
        ctx.lineWidth = size.erase;
      } else if (brush.hex) {
        ctx.strokeStyle = brush.hex;
        ctx.lineWidth = size.paint;
      } else {
        const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        grad.addColorStop(0, strokeColor(0));
        grad.addColorStop(1, strokeColor(20));
        ctx.strokeStyle = grad;
        ctx.lineWidth = size.paint;
      }
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    });
  }

  function stampAt(p) {
    const glyph = STAMPS[Math.floor(Math.random() * STAMPS.length)];
    ctx.save();
    ctx.font = "64px serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(glyph, p.x, p.y);
    ctx.restore();
    L.beep(500 + Math.random() * 300, 0.1, "triangle");
  }

  function onDown(e) {
    if (e && e.button != null && e.button !== 0) return;
    const hint = document.getElementById("doodleHint");
    if (hint) hint.hidden = true;
    if (e && e.preventDefault) e.preventDefault();
    if (canvas.setPointerCapture && e && e.pointerId != null) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
    // Snapshot before each new intent so undo restores pre-stroke state.
    // One snapshot per pointer-down — the whole drag is one undo unit.
    snapshot();
    drawing = true;
    last = pointIn(e);
    if (mode === "stamp") {
      stampAt(last);
      lastStampAt = Date.now();
      return;
    }
    dot(last, size.paint * 0.6);
    L.beep(300 + (hue / 360) * 400, 0.06, "sine");
  }

  function paintMove(p) {
    if (mode === "stamp") {
      const now = Date.now();
      const dx = p.x - last.x, dy = p.y - last.y;
      if (now - lastStampAt > 160 && (dx * dx + dy * dy) > 1600) {
        stampAt(p);
        lastStampAt = now;
        last = p;
      }
      return;
    }
    line(last, p);
    last = p;
    if (!brush.hex) hue = (hue + 4) % 360;
  }

  function flushMove() {
    moveFrame = 0;
    const list = pendingMove;
    pendingMove = null;
    if (!drawing || !list || !last) return;
    // One layout read for the whole frame. A fast iPad drag hands over
    // many coalesced points, and each getBoundingClientRect forces layout.
    const rect = canvas.getBoundingClientRect();
    for (let i = 0; i < list.length; i++) paintMove(pointIn(list[i], rect));
  }

  function onMove(e) {
    if (!drawing) return;
    if (e.preventDefault) e.preventDefault();
    // One draw per frame. Coalesced points fill the gaps a fast iPad drag skips.
    pendingMove = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    if (moveFrame) return;
    moveFrame = requestAnimationFrame(flushMove);
  }

  function renderSizes() {
    const row = document.getElementById("doodleSizes");
    if (!row) return;
    row.innerHTML = "";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "Brush size");
    SIZES.forEach((s) => {
      const sw = document.createElement("button");
      sw.className = "doodle-size";
      sw.title = s.name;
      sw.setAttribute("aria-label", s.name);
      sw.innerHTML = `<span class="doodle-size-dot" style="--d:${Math.round(s.paint * 1.4)}px"></span>`;
      markChoice(sw, s.name === size.name);
      L.onTap(sw, (e) => {
        if (e.stopPropagation) e.stopPropagation();
        size = s;
        row.querySelectorAll(".doodle-size").forEach((x) => markChoice(x, x === sw));
        L.beep(380 + Math.random() * 120, 0.08, "sine");
        L.say(s.name);
      });
      row.appendChild(sw);
    });
  }

  function renderBrushes() {
    const row = document.getElementById("doodleBrushes");
    if (!row) return;
    row.innerHTML = "";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "Brush");
    BRUSHES.forEach((b) => {
      const sw = document.createElement("button");
      sw.className = "doodle-brush";
      sw.dataset.name = b.name;
      sw.title = b.name;
      sw.setAttribute("aria-label", b.name);
      if (b.hex) {
        sw.style.background = b.hex;
      } else if (b.erase) {
        // White swatch with the eraser glyph so it reads as "wipe".
        sw.style.background = "#fff";
        sw.style.color = "#444";
        sw.textContent = b.label;
      } else {
        // Rainbow gradient swatch
        sw.style.background = "conic-gradient(from 0deg, #ff3b30, #ff9500, #ffd60a, #34c759, #007aff, #af52de, #ff3b30)";
        sw.textContent = b.label;
      }
      markChoice(sw, b.name === brush.name);
      L.onTap(sw, (e) => {
        if (e.stopPropagation) e.stopPropagation();
        brush = b;
        row.querySelectorAll(".doodle-brush").forEach((x) => markChoice(x, x === sw));
        L.beep(450 + Math.random() * 200, 0.08, "sine");
        L.say(b.name);
      });
      row.appendChild(sw);
    });
  }

  function onUp(e) {
    if (moveFrame) {
      cancelAnimationFrame(moveFrame);
      moveFrame = 0;
    }
    if (pendingMove) flushMove();
    if (!drawing) return;
    drawing = false;
    last = null;
    praiseFirstMark(e);
  }

  // The first mark of a visit gets a chime now and a cheer once the
  // welcome line has been heard. Later strokes stay quiet so a scribble
  // does not talk over itself.
  function praiseFirstMark(e) {
    if (praised) return;
    praised = true;
    L.happySound();
    if (e && L.sparkleAt && e.clientX != null) L.sparkleAt(e.clientX, e.clientY);
    const cheer = () => L.say("Nice drawing!");
    if (L.afterSpeech) cancelPraise = L.afterSpeech(cheer, { beatMs: 150, minMs: 400, maxMs: 3000 });
    else cheer();
  }

  function clear() {
    // Snapshot first so Clear is itself undoable — a tap that wipes
    // everything should never be a one-way trip.
    snapshot();
    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    L.happySound();
    L.say("Clean slate!");
    L.earnSticker && L.earnSticker("doodleClear");
  }

  // Export the current canvas as a PNG download. We composite the
  // strokes over a white background so the saved file looks like what
  // the kid sees on screen (the grid background is CSS-only).
  function save() {
    if (!canvas) return;
    const out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    const octx = out.getContext("2d");
    octx.fillStyle = "#fffdf5";
    octx.fillRect(0, 0, out.width, out.height);
    octx.drawImage(canvas, 0, 0);
    out.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const d = new Date();
      const z = (n) => String(n).padStart(2, "0");
      a.href = url;
      a.download = `${(window.Lawson && window.Lawson.KID_NAME) || "lawson"}-doodle-${d.getFullYear()}${z(d.getMonth()+1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}.png`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
      L.happySound();
      L.say("Saved!");
      L.earnSticker && L.earnSticker("doodleSave");
    }, "image/png");
  }

  // Brushes, sizes and Stamp are toggles. Coloring's swatches already
  // expose aria-pressed; Doodle's pickers only flipped a CSS class, so
  // a keyboard / screen-reader pass could not tell which tool was on.
  function markChoice(el, on) {
    if (!el) return;
    el.classList.toggle("active", on);
    el.setAttribute("aria-pressed", String(on));
  }

  function toggleStamp(btn) {
    const stamping = mode !== "stamp";
    mode = stamping ? "stamp" : "paint";
    markChoice(btn, stamping);
    // The name carries the next action, like Music's Play/Stop song.
    btn.setAttribute("aria-label", stamping ? "Stop stamp" : "Stamp");
    L.beep(stamping ? 700 : 400, 0.1);
    L.say(stamping ? "Stamp!" : "Draw!");
    clearTimeout(stampTimeout);
    stampTimeout = null;
    if (stamping) {
      // Auto-return to paint after 8 seconds so he doesn't get stuck.
      // Speak the same "Draw!" as a manual toggle — a silent switch
      // left toddlers (and the caption) thinking stamps were still on.
      stampTimeout = setTimeout(() => {
        mode = "paint";
        stampTimeout = null;
        markChoice(btn, false);
        btn.setAttribute("aria-label", "Stamp");
        L.beep(400, 0.1);
        L.say("Draw!");
      }, 8000);
    }
  }

  function start() {
    if (unlisten) unlisten();
    canvas = document.getElementById("doodleCanvas");
    resize();
    window.addEventListener("resize", resize);

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);

    const clearBtn = document.getElementById("doodleClear");
    const stampBtn = document.getElementById("doodleStamp");
    const saveBtn  = document.getElementById("doodleSave");
    const undoBtn  = document.getElementById("doodleUndo");
    L.onTapOnce(clearBtn, () => clear());
    L.onTapOnce(stampBtn, () => toggleStamp(stampBtn));
    L.onTapOnce(saveBtn,  () => save());
    L.onTapOnce(undoBtn,  () => undo());

    unlisten = () => {
      if (moveFrame) cancelAnimationFrame(moveFrame);
      moveFrame = 0;
      pendingMove = null;
      drawing = false;
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
    };

    mode = "paint";
    praised = false;
    clearPraise();
    brush = BRUSHES[0];
    size = SIZES[1];
    markChoice(stampBtn, false);
    stampBtn.setAttribute("aria-label", "Stamp");
    clearBtn.setAttribute("aria-label", "Clear doodle");
    undoBtn.setAttribute("aria-label", "Undo");
    saveBtn.setAttribute("aria-label", "Save doodle");
    undoStack = [];
    updateUndoBtn();
    renderBrushes();
    renderSizes();
    const hint = document.getElementById("doodleHint");
    if (hint) hint.hidden = false;
    L.say("Draw with your finger!");
  }

  function stop() {
    if (unlisten) unlisten();
    unlisten = null;
    clearPraise();
    clearTimeout(stampTimeout);
    stampTimeout = null;
    undoStack = [];
    if (ctx && canvas) {
      const rect = canvas.getBoundingClientRect();
      ctx.clearRect(0, 0, rect.width, rect.height);
    }
  }

  L.games.doodle = { screen: "doodleGame", start, stop };
})();
