// ---------- Speech ----------
// ElevenLabs plays the line (a pre-generated clip, then /api/tts). The
// device speech engine is the fallback when that request fails or the
// iPad is offline. Either path cancels the previous line, so taps in
// fast succession don't queue up.
const synth = window.speechSynthesis;
let preferredVoice = null;
let savedVoiceURI = "";
try { savedVoiceURI = localStorage.getItem("lawson:voice") || ""; } catch (_) {}
// Which ElevenLabs premade voice the storyteller uses. The device voice
// choice above is only the offline fallback and stays on automatic.
let _ttsVoiceKey = "sarah";
try {
  const savedTts = localStorage.getItem("lawson:ttsVoice");
  if (savedTts && typeof ttsVoiceByKey === "function" && ttsVoiceByKey(savedTts)) _ttsVoiceKey = savedTts;
} catch (_) {}
function setTtsVoice(key) {
  if (typeof ttsVoiceByKey !== "function" || !ttsVoiceByKey(key)) return;
  _ttsVoiceKey = key;
  try { localStorage.setItem("lawson:ttsVoice", key); } catch (_) {}
}
function getTtsVoice() { return _ttsVoiceKey; }
function currentTtsVoice() {
  if (typeof ttsVoiceByKey !== "function") return null;
  return ttsVoiceByKey(_ttsVoiceKey) || ttsVoiceByKey("sarah");
}
// Storyteller speed, a multiplier on every line's rate: 0.85 slower for a
// kid still learning the words, 1 normal, 1.15 faster. Saved on the device.
const SPEECH_RATES = { slower: 0.85, normal: 1, faster: 1.15 };
let _speechSpeed = "normal";
try {
  const stored = localStorage.getItem("lawson:speechSpeed");
  if (stored && SPEECH_RATES[stored]) _speechSpeed = stored;
} catch (_) {}
function setSpeechSpeed(speed) {
  if (!SPEECH_RATES[speed]) return;
  _speechSpeed = speed;
  try { localStorage.setItem("lawson:speechSpeed", speed); } catch (_) {}
}
function getSpeechSpeed() { return _speechSpeed; }
// How the storyteller says the kid's name. Speech engines mangle some
// names ("Siobhan", "Xavier", "Nguyen"); a parent can write how it
// sounds ("Shi-vawn") and every line that names the kid is spoken that
// way, while captions keep the written name. Saved on the device.
let _nameWritten = "";
let _nameSpoken = "";
try { _nameSpoken = (localStorage.getItem("lawson:nameSpoken") || "").trim(); } catch (_) {}
function setSpokenName(written, spoken) {
  _nameWritten = String(written == null ? "" : written).trim();
  _nameSpoken = String(spoken == null ? "" : spoken).trim();
  try {
    if (_nameSpoken) localStorage.setItem("lawson:nameSpoken", _nameSpoken);
    else localStorage.removeItem("lawson:nameSpoken");
  } catch (_) {}
}
function getSpokenName() { return _nameSpoken; }
// The text the engine should be given for a line: the written name swapped
// for its spoken form, whole words only ("Al" must not touch "Always").
function spokenForm(text) {
  const s = String(text);
  if (!_nameWritten || !_nameSpoken || _nameSpoken === _nameWritten) return s;
  const escaped = _nameWritten.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A replacer function: the spoken form is plain text, so a "$" in it is
  // never read as a replacement pattern ($&, $1, $`).
  return s.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu"), (_, pre) => pre + _nameSpoken);
}
function speechRateFor(rate) {
  // Engines accept 0.1–10 but sound wrong outside a narrow band; keep the
  // storyteller between "slow and clear" and "brisk".
  return Math.min(1.6, Math.max(0.6, rate * SPEECH_RATES[_speechSpeed]));
}
// A voice that couldn't speak this session: an online voice with no
// connection, or one the device has dropped. pickVoice() skips it so the
// storyteller carries on with the best local voice, until the network
// comes back, the voice list changes, or the parent picks it on purpose.
let unusableVoiceURI = "";

function availableVoices() {
  return synth ? synth.getVoices().filter(v => /^en(?:[-_]|$)/i.test(v.lang)) : [];
}
function setSpeechVoice(uri) {
  savedVoiceURI = uri;
  try { localStorage.setItem("lawson:voice", uri); } catch (_) {}
  if (uri && uri === unusableVoiceURI) unusableVoiceURI = ""; // chosen again: give it another go
  pickVoice();
}
function markVoiceUnusable(uri) {
  if (!uri || uri === unusableVoiceURI) return;
  unusableVoiceURI = uri;
  pickVoice(); // also tells Settings, via lawson:voiceschanged, that the voice swapped
}
function forgetUnusableVoice() {
  if (!unusableVoiceURI) return;
  unusableVoiceURI = "";
  pickVoice();
}
// { failed, using } while the storyteller is standing in for a voice that
// can't speak right now; null otherwise.
function speechFallback() {
  if (!unusableVoiceURI || !preferredVoice || preferredVoice.voiceURI === unusableVoiceURI) return null;
  const failed = availableVoices().find(v => v.voiceURI === unusableVoiceURI);
  return failed ? { failed, using: preferredVoice } : null;
}

// Independent mute switches for voice (TTS) and sound effects (beeps,
// chimes, piano notes). Both are persisted so settings stick across
// reloads. Parents toggle these from the Settings panel.
let _voiceMuted = false;
let _soundMuted = false;
try { _voiceMuted = localStorage.getItem("lawson:muteVoice") === "1"; } catch (_) {}
try { _soundMuted = localStorage.getItem("lawson:muteSound") === "1"; } catch (_) {}

function setVoiceMuted(v) {
  _voiceMuted = !!v;
  try { localStorage.setItem("lawson:muteVoice", _voiceMuted ? "1" : "0"); } catch (_) {}
  if (_voiceMuted) cancelSpeech();
}
function setSoundMuted(v) {
  _soundMuted = !!v;
  try { localStorage.setItem("lawson:muteSound", _soundMuted ? "1" : "0"); } catch (_) {}
}
function isVoiceMuted() { return _voiceMuted; }
function isSoundMuted() { return _soundMuted; }

// Vibration haptic. iOS Safari ignores `navigator.vibrate`; Android
// Chrome respects it. Always safe to call — failures are swallowed.
// Respects the sound-effects mute so toggling everything off really
// silences (and stills) the device.
function haptic(pattern) {
  if (_soundMuted) return;
  try {
    if (navigator && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch (_) {}
}

// ---------- Gentle ambient music ----------
// Soft pentatonic loop synthesized live with Web Audio. Pentatonic
// notes never clash with each other, sine + triangle keeps the timbre
// warm, slow envelope keeps it ambient. Tied to a setting (default
// off) so parents who don't want background music aren't surprised.
let _musicEnabled = false;
let _musicTimer = null;
try { _musicEnabled = localStorage.getItem("lawson:music") === "1"; } catch (_) {}

// One 8-second phrase. [freq, when_s, duration_s, gain]
const _MUSIC_PHRASE = [
  // Melody (sine, upper register)
  [523.25, 0.0, 1.4, 0.05],   // C5
  [659.25, 1.0, 1.4, 0.05],   // E5
  [783.99, 2.0, 1.4, 0.05],   // G5
  [659.25, 3.0, 1.4, 0.05],   // E5
  [587.33, 4.0, 1.4, 0.05],   // D5
  [698.46, 5.0, 1.4, 0.05],   // F5
  [880.00, 6.0, 1.4, 0.05],   // A5
  [783.99, 7.0, 1.4, 0.05],   // G5
];
const _MUSIC_BASS = [
  // Slow bass drone (triangle, low register)
  [130.81, 0.0, 4.2, 0.03],   // C3
  [196.00, 4.0, 4.2, 0.03],   // G3
];
const _MUSIC_LOOP_S = 8;

function _playMusicNote(freq, when, dur, gain, type) {
  try {
    const ctx = audioCtx;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.4);
    g.gain.linearRampToValueAtTime(gain * 0.7, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  } catch (_) {}
}

function _scheduleMusicBar() {
  if (!_musicEnabled || _soundMuted) return;
  _MUSIC_PHRASE.forEach(([f, w, d, g]) => _playMusicNote(f, w, d, g, "sine"));
  _MUSIC_BASS.forEach(  ([f, w, d, g]) => _playMusicNote(f, w, d, g, "triangle"));
}

function startMusic() {
  if (_musicTimer || !_musicEnabled || _soundMuted || _hidden) return;
  unlockAudio();
  _scheduleMusicBar();
  _musicTimer = setInterval(_scheduleMusicBar, _MUSIC_LOOP_S * 1000);
}
function stopMusic() {
  if (_musicTimer) clearInterval(_musicTimer);
  _musicTimer = null;
}
function setMusicEnabled(on) {
  _musicEnabled = !!on;
  try { localStorage.setItem("lawson:music", _musicEnabled ? "1" : "0"); } catch (_) {}
  if (_musicEnabled) startMusic();
  else stopMusic();
}
function isMusicEnabled() { return _musicEnabled; }

// iPad and iPhone Safari. iPadOS 13+ reports a desktop Mac user agent, so
// a Mac with more than one touch point counts too. Tests run with no
// navigator, which must stay the desktop path.
function isAppleTouch() {
  if (typeof navigator === "undefined" || !navigator) return false;
  try {
    const ua = navigator.userAgent || "";
    if (/iPad|iPhone|iPod/i.test(ua)) return true;
    return navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1;
  } catch (_) { return false; }
}
// Novelty and legacy compact voices. They are the robotic default an iPad
// speaks until a parent downloads an Enhanced or Premium voice.
const ROBOTIC_VOICE = /alex|fred|daniel|victoria|moira|fiona|tessa|veena|rishi|albert|bad news|bahh|bells|boing|bubbles|cellos|zarvox|trinoids|whisper|\bjunior\b|kathy|ralph|superstar|princess|espeak|microsoft (?:david|zira|mark|hazel)/i;
// 0 compact, 1 natural/neural, 2 enhanced, 3 premium.
function voiceQuality(name) {
  if (/premium/i.test(name)) return 3;
  if (/enhanced/i.test(name)) return 2;
  if (/natural|neural/i.test(name)) return 1;
  return 0;
}
function voiceScore(v) {
  const name = v.name || "";
  // A small local bonus keeps a downloaded voice ahead of an equal online
  // one (airplane mode), without letting a robotic local voice beat Ava
  // (Premium) or Samantha (Enhanced).
  let s = v.localService ? 20 : 0;
  s += [0, 80, 100, 120][voiceQuality(name)];
  if (/\bava\b/i.test(name)) s += 36;
  else if (/samantha/i.test(name)) s += 30;
  else if (/\bevan\b/i.test(name)) s += 24;
  else if (/\bzoe\b/i.test(name)) s += 22;
  else if (/allison|\bnicky\b|nathan/i.test(name)) s += 16;
  else if (/google/i.test(name) && /english/i.test(name)) s += 46;
  else if (/google/i.test(name)) s += 28;
  else if (/\b(?:aria|jenny|guy|michelle|ana)\b/i.test(name)) s += 26;
  // "Microsoft Aria Online (Natural)" already scored as neural plus the
  // name bonus. A plain "Natural Online" voice gets a small extra so it
  // still beats a compact voice.
  if (/online/i.test(name) && /natural|neural/i.test(name)) s += 8;
  if (/^en[-_]US$/i.test(v.lang)) s += 18;
  else if (/^en[-_]GB$/i.test(v.lang)) s += 8;
  else if (/^en/i.test(v.lang)) s += 4;
  if (ROBOTIC_VOICE.test(name)) s -= 90;
  return s;
}
// Neural, enhanced, and premium voices sound squeaky if pitch leaves 1,
// so they stay natural. Compact voices — what Safari uses until Enhanced
// or Premium is downloaded — are lowered and slowed. A higher pitch is
// what made them sound like a chipmunk to a toddler.
function voiceProsody(voice) {
  const name = (voice && voice.name) || "";
  if (!voice || voiceQuality(name) > 0) return { pitch: 1, rateScale: 1 };
  return { pitch: 0.96, rateScale: 0.88 };
}
// A pause the speech engine actually takes between sentences. One
// utterance, so a later say() still cancels the whole line.
function withPhrasePauses(text) {
  return String(text == null ? "" : text).replace(/([.!?])\s+(?=\S)/g, "$1 … ");
}
// Safari clips the last syllable. A trailing break is silent and gives the
// engine a beat to finish the word.
function utteranceText(spokenText) {
  const paused = withPhrasePauses(spokenText);
  if (!isAppleTouch() || !paused) return paused;
  return String(paused).replace(/\s+$/, "") + "\u200b ";
}
// Voice order, best first: Apple premium (Ava), Apple enhanced
// (Samantha Enhanced and the other Enhanced voices), Microsoft natural /
// Online neural voices, Google US English, then any other English voice.
// Alex, Fred, Microsoft David/Zira and the other compact novelty voices
// are scored last and are never chosen while a warmer voice is installed.
// The list often arrives late (voiceschanged, and on iOS only after the
// first tap), so pickVoice() runs again until a voice shows up. A parent
// who picked a voice in an older build keeps that choice.
function pickVoice() {
  if (!synth) return;
  const voices = availableVoices();
  const ranked = voices.slice().sort((a, b) => voiceScore(b) - voiceScore(a) || String(a.name).localeCompare(String(b.name)));
  const usable = v => v.voiceURI !== unusableVoiceURI;
  const saved = voices.find(v => v.voiceURI === savedVoiceURI);
  preferredVoice = (saved && usable(saved) ? saved : null) || ranked.find(usable) || ranked[0] || null;
  window.dispatchEvent(new Event("lawson:voiceschanged"));
}
function speechChoice() {
  if (!preferredVoice) return null;
  return {
    name: preferredVoice.name,
    lang: preferredVoice.lang,
    localService: !!preferredVoice.localService,
    voiceURI: preferredVoice.voiceURI,
  };
}
// A line that arrived before the first tap. iOS drops speak() with no
// error until a gesture has run, so it waits here instead of being lost.
let _queuedSay = null;
let _inGesture = false;
function speechNeedsGesture() {
  if (_inGesture || !isAppleTouch()) return false;
  try {
    const act = navigator.userActivation;
    if (act && typeof act.hasBeenActive === "boolean") return !act.hasBeenActive;
  } catch (_) {}
  return false;
}
if (synth) {
  pickVoice();
  // A changed voice list (a download finished, iOS finally listing them)
  // and a restored connection are both reasons to try a failed voice again.
  synth.addEventListener("voiceschanged", () => { unusableVoiceURI = ""; pickVoice(); });
  window.addEventListener("online", forgetUnusableVoice);
  // iOS Safari often returns an empty list until well after load, and
  // sometimes only after the first tap. Keep asking longer on iPad.
  let tries = 0;
  const voiceWaitMs = isAppleTouch() ? 400 : 250;
  const voiceWaitTries = isAppleTouch() ? 40 : 10;
  const tick = setInterval(() => {
    if (preferredVoice || tries++ > voiceWaitTries) return clearInterval(tick);
    pickVoice();
  }, voiceWaitMs);
  // Safari ignores speak() until a user gesture has spoken once. The first
  // tap primes the engine (silent) so a line fired just after that tap —
  // a hub intro on a short timer — is allowed to play.
  let _speechPrimed = false;
  const primeSpeechGesture = () => {
    _inGesture = true;
    try {
      pickVoice();
      // The same tap that unlocks speech has to unlock beeps too. iPad
      // leaves AudioContext suspended until resume() runs inside the gesture.
      unlockAudio();
      if (!_speechPrimed) {
        _speechPrimed = true;
        unlockSpeech();
        unlockTtsAudio();
      }
      const queued = _queuedSay;
      _queuedSay = null;
      if (queued) say(queued.text, queued.rate, queued.caption);
    } finally {
      _inGesture = false;
    }
  };
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("pointerdown", primeSpeechGesture, { capture: true, passive: true });
    document.addEventListener("touchend", primeSpeechGesture, { capture: true, passive: true });
  }
}

// On iOS the speech engine can go silent after a period of inactivity.
// Nudging it with a near-silent utterance inside a real user gesture keeps
// it alive. Safe to call on every navigation.
function unlockSpeech() {
  if (!synth || _voiceMuted || getVolume() === 0) return;
  try {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    synth.speak(u);
  } catch (_) {}
}

// The line currently being spoken, so whoever is waiting on it can be
// told when it finishes or gets cut off. Only one utterance is ever live
// because say() cancels the previous one.
let _settleSpeech = null;
// The promise of the most recent line, for code that didn't call say()
// itself but wants to wait for whatever is being said right now (e.g. a
// sticker announcement fired by a shared helper). Already resolved when
// nothing is in flight.
let _speechDone = Promise.resolve();
function speechDone() { return _speechDone; }

// ---------- Speech diagnostics ----------
// What actually happened to the last few utterances: how long the engine
// took to start, how the line ended, whether it was re-read or handed to
// a stand-in voice. This is how the watchdog and beat timings (chosen
// without an iPad to hand) get checked on the real device: Settings →
// "Listen to this voice" reports it. Ring buffer, newest last.
const SPEECH_LOG_MAX = 20;
const _speechLog = [];
let _currentEntry = null;
function _logAttempt(entry) {
  _speechLog.push(entry);
  if (_speechLog.length > SPEECH_LOG_MAX) _speechLog.shift();
  _currentEntry = entry;
}
function _finishAttempt(entry, outcome) {
  if (!entry || entry.outcome !== "pending") return;
  entry.outcome = outcome;
  entry.endMs = Date.now() - entry.t0;
}
// Entries: { text, voice, local, stage, delayMs, t0, startMs, endMs,
// outcome } with outcome one of pending | ended | cut | dropped |
// error:<code>. stage 0 first try, 1 same-voice re-read, 2 stand-in voice.
function speechLog() { return _speechLog.map(e => Object.assign({}, e)); }
function speechStats() {
  const done = _speechLog.filter(e => e.outcome !== "pending");
  const starts = done.filter(e => e.startMs != null).map(e => e.startMs).sort((a, b) => a - b);
  return {
    lines: done.length,
    started: starts.length,
    startMedianMs: starts.length ? starts[Math.floor(starts.length / 2)] : null,
    startMaxMs: starts.length ? starts[starts.length - 1] : null,
    ended: done.filter(e => e.outcome === "ended").length,
    cut: done.filter(e => e.outcome === "cut").length,
    dropped: done.filter(e => e.outcome === "dropped").length,
    errors: done.filter(e => /^error:/.test(e.outcome)).length,
    reread: done.filter(e => e.stage === 1).length,
    fallbacks: done.filter(e => e.stage === 2).length,
  };
}

// Run `fn` once the storyteller has finished whatever it is saying, plus
// a beat — the "cheer, then next round" sequencing every quiz game
// needs. Any line that starts meanwhile ("New best!", a sticker) is
// waited for too. Never sooner than `minMs` after the call, so the kid
// still sees the result with the voice muted, and never later than
// `maxMs`, so an engine that goes quiet can't stall a game. Returns a
// cancel function for the game's stop().
function afterSpeech(fn, opts) {
  const { beatMs = 500, minMs = 1200, maxMs = 6000 } = opts || {};
  const started = Date.now();
  let done = false;
  const elapsed = () => Date.now() - started;
  const ceiling = () => fire(true);
  let timer = setTimeout(ceiling, maxMs);
  // `force` is the ceiling: fire no matter what. The beat re-checks first:
  // a line that started during it (a sticker announcement, "New best!")
  // gets heard too, with the ceiling still bounding the wait.
  function fire(force) {
    if (done) return;
    if (!force && _settleSpeech) {
      clearTimeout(timer);
      timer = setTimeout(ceiling, Math.max(0, maxMs - elapsed()));
      idle().then(() => {
        if (done) return;
        clearTimeout(timer);
        timer = setTimeout(fire, Math.min(beatMs, Math.max(0, maxMs - elapsed())));
      });
      return;
    }
    done = true;
    clearTimeout(timer);
    fn();
  }
  function idle() {
    const line = _speechDone;
    return line.then(() => (_speechDone === line ? undefined : idle()));
  }
  idle().then(() => {
    if (done) return;
    clearTimeout(timer);
    timer = setTimeout(fire, Math.max(beatMs, minMs - elapsed()));
  });
  return () => { done = true; clearTimeout(timer); };
}

// ---------- Cloud storyteller ----------
// One reused element so the first tap can unlock audio for every later
// line (iPad Safari blocks play() that is not on a gesture otherwise).
const TTS_SILENT_WAV = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
const TTS_CACHE_MAX = 48;
let _ttsGen = 0;
let _ttsAudio = null;
const _ttsCache = new Map();
let _ttsManifestP = null;

function cloudTtsAvailable() {
  if (typeof fetch !== "function" || typeof Audio !== "function") return false;
  if (typeof location === "undefined" || !location) return false;
  if (location.protocol !== "http:" && location.protocol !== "https:") return false;
  if (typeof navigator !== "undefined" && navigator && navigator.onLine === false) return false;
  return true;
}
function normalizeForTts(text) {
  if (typeof normTtsText === "function") return normTtsText(text);
  return String(text == null ? "" : text).replace(/\s+/g, " ").trim();
}
function ttsPlaybackRate(rate) {
  return Math.min(1.6, Math.max(0.5, speechRateFor(rate) / 0.95));
}
function ttsAudioEl() {
  if (_ttsAudio || typeof Audio !== "function") return _ttsAudio;
  try {
    const audio = new Audio();
    audio.preload = "auto";
    audio.playsInline = true;
    audio.setAttribute("playsinline", "");
    _ttsAudio = audio;
  } catch (_) {}
  return _ttsAudio;
}
function stopTtsPlayback() {
  _ttsGen += 1;
  const audio = _ttsAudio;
  if (!audio) return;
  audio.onended = null;
  audio.onerror = null;
  try { audio.pause(); } catch (_) {}
}
function unlockTtsAudio() {
  const audio = ttsAudioEl();
  if (!audio) return;
  try {
    audio.src = TTS_SILENT_WAV;
    const played = audio.play();
    if (played && typeof played.catch === "function") played.catch(() => {});
  } catch (_) {}
}
function forgetTts(spokenText) {
  const voice = currentTtsVoice();
  if (!voice) return;
  const key = voice.id + "\n" + normalizeForTts(spokenText);
  const cached = _ttsCache.get(key);
  _ttsCache.delete(key);
  if (typeof cached === "string" && cached.startsWith("blob:") && typeof URL !== "undefined" && URL.revokeObjectURL) {
    try { URL.revokeObjectURL(cached); } catch (_) {}
  }
}
function rememberTts(key, url) {
  if (_ttsCache.has(key)) _ttsCache.delete(key);
  _ttsCache.set(key, url);
  while (_ttsCache.size > TTS_CACHE_MAX) {
    const oldest = _ttsCache.keys().next().value;
    const cached = _ttsCache.get(oldest);
    _ttsCache.delete(oldest);
    if (typeof cached === "string" && cached.startsWith("blob:") && typeof URL !== "undefined" && URL.revokeObjectURL) {
      try { URL.revokeObjectURL(cached); } catch (_) {}
    }
  }
}
function ttsManifest() {
  if (!_ttsManifestP) {
    _ttsManifestP = fetch("audio/tts/manifest.json")
      .then((res) => {
        if (!res.ok) throw new Error("manifest");
        return res.json();
      })
      .then((data) => {
        if (!data || typeof data.lines !== "object" || data.lines == null) throw new Error("manifest");
        return data;
      })
      .catch(() => {
        _ttsManifestP = null;
        return { voiceId: "", lines: {} };
      });
  }
  return _ttsManifestP;
}
function resolveTtsUrl(spokenText) {
  const voice = currentTtsVoice();
  const norm = normalizeForTts(spokenText);
  const maxChars = typeof TTS_MAX_CHARS === "number" ? TTS_MAX_CHARS : 500;
  if (!voice || !norm || norm.length > maxChars) return Promise.reject(new Error("tts"));
  const key = voice.id + "\n" + norm;
  if (_ttsCache.has(key)) {
    const hit = _ttsCache.get(key);
    _ttsCache.delete(key);
    _ttsCache.set(key, hit);
    return Promise.resolve(hit);
  }
  return ttsManifest().then((manifest) => {
    if (manifest && manifest.voiceId === voice.id && manifest.lines && manifest.lines[norm]) {
      rememberTts(key, manifest.lines[norm]);
      return manifest.lines[norm];
    }
    const params = new URLSearchParams({ v: voice.key, t: norm });
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, 8000);
    return fetch("/api/tts?" + params.toString(), ctrl ? { signal: ctrl.signal } : undefined)
      .then((res) => {
        if (!res.ok) throw new Error("tts");
        return res.blob();
      })
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        rememberTts(key, url);
        return url;
      })
      .finally(() => clearTimeout(timer));
  });
}
// Warm the next line (a hub welcome, the next story page) without playing it.
function preloadSpeech(text) {
  if (!text || !cloudTtsAvailable() || !currentTtsVoice() || _voiceMuted || getVolume() === 0 || _hidden) return;
  resolveTtsUrl(spokenForm(text)).catch(() => {});
}
// Play `spokenText` on the shared element. `fallback` is the device voice.
function playCloudLine(spokenText, logText, rate, delayMs, settle, fallback) {
  const gen = _ttsGen;
  const voice = currentTtsVoice();
  const entry = {
    text: logText, voice: voice ? voice.name : "", local: false, stage: 0,
    delayMs: delayMs || 0, t0: Date.now(), startMs: null, endMs: null, outcome: "pending",
  };
  _logAttempt(entry);
  let handed = false;
  let endWatch = null;
  const clearEndWatch = () => {
    if (endWatch != null) { clearTimeout(endWatch); endWatch = null; }
  };
  const alive = () => gen === _ttsGen && _settleSpeech === settle;
  const giveUp = () => {
    if (handed || !alive()) return;
    handed = true;
    clearEndWatch();
    _finishAttempt(entry, "error:cloud");
    forgetTts(spokenText);
    const audio = _ttsAudio;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      try { audio.pause(); } catch (_) {}
    }
    fallback();
  };
  resolveTtsUrl(spokenText).then((url) => {
    if (!alive()) return;
    const audio = ttsAudioEl();
    if (!audio) return giveUp();
    // iPad sometimes never fires `ended` after a clip starts. Without a
    // stand-in, the line's promise stays open and the next page waits
    // on it until the game's own ceiling. When the length is known, settle
    // just after the clip should have finished. When it isn't, wait a
    // while and then let the next line through.
    const finishEnded = () => {
      if (!alive() || handed) return;
      handed = true;
      clearEndWatch();
      _finishAttempt(entry, "ended");
      try { audio.pause(); } catch (_) {}
      settle();
    };
    const armEndWatch = () => {
      clearEndWatch();
      const dur = Number(audio.duration);
      const playback = Number(audio.playbackRate) > 0 ? Number(audio.playbackRate) : 1;
      const known = Number.isFinite(dur) && dur > 0.05 && dur < 120;
      const ms = known ? Math.min(120000, Math.ceil((dur / playback) * 1000) + 700) : 20000;
      endWatch = setTimeout(() => {
        endWatch = null;
        if (!alive() || handed) return;
        if (!known) {
          const later = Number(audio.duration);
          if (Number.isFinite(later) && later > 0.05 && later < 120) { armEndWatch(); return; }
        }
        finishEnded();
      }, ms);
    };
    audio.onended = () => finishEnded();
    audio.onerror = () => giveUp();
    try {
      audio.src = url;
      audio.volume = getVolume();
      audio.playbackRate = ttsPlaybackRate(rate);
    } catch (_) { return giveUp(); }
    const go = () => {
      if (!alive() || handed) return;
      let played;
      try { played = audio.play(); } catch (_) { return giveUp(); }
      entry.startMs = Date.now() - entry.t0;
      const started = played && typeof played.then === "function" ? played : Promise.resolve();
      started.then(() => { if (alive() && !handed) armEndWatch(); }, () => giveUp());
    };
    if (delayMs) setTimeout(go, delayMs); else go();
  }).catch(() => giveUp());
}

// Stop whatever is being said and release anyone awaiting it. Browsers
// usually fire `end`/`error` on cancel, but iOS sometimes fires nothing,
// so the waiter is settled here explicitly.
function cancelSpeech() {
  _queuedSay = null;
  cancelPromptRepeat();
  stopTtsPlayback();
  if (synth) synth.cancel();
  const settle = _settleSpeech;
  _settleSpeech = null;
  if (settle) settle();
  _finishAttempt(_currentEntry, "cut"); // in case the engine reports nothing for the cancel
}

// Speak `text`, cutting off anything still being said. Returns a promise
// that resolves once the line has actually been spoken — or straight
// away when nothing will be spoken (no engine, voice muted, volume 0) —
// and also when a later say() or cancelSpeech() interrupts it, so a game
// pacing itself on narration never stalls.
// Utterance errors that mean "this voice can't speak right now", as
// opposed to "the line was cut off" (interrupted, canceled) or "the line
// itself was bad" (text-too-long, invalid-argument, not-allowed). An
// online voice on an offline iPad reports `network` — when it reports
// anything at all: often it just never starts, hence the watchdog.
const RETRYABLE_SPEECH_ERRORS =
  /^(network|synthesis-failed|synthesis-unavailable|voice-unavailable|language-unavailable|audio-busy|audio-hardware)$/;
const SPEECH_START_TIMEOUT_MS = 4000;       // remote voice: a network round trip
const LOCAL_START_TIMEOUT_MS = 2500;        // local voice: iOS warms the engine up in ~1 s
// iOS Safari and Android Chrome sometimes swallow an utterance that is
// spoken in the same tick as cancel() — no start, no error, nothing.
// Giving the engine a moment after a cut-off avoids most of it; the
// start watchdog above catches the rest.
const SPEAK_AFTER_CANCEL_MS = 60;
const SPEAK_AFTER_EFFECT_MAX_MS = 500;
// When the most recent beep/chime finishes (Date.now() ms). Set by beep(),
// which every chime helper is built from.
let _effectUntil = 0;

// `caption` is the written form when `text` is spelled for the speech
// engine (e.g. "en" so iOS says the letter N) — captions show "N".
function say(text, rate = 0.95, caption) {
  // Anything new being said means the kid is busy or the round moved on:
  // a pending prompt reminder is no longer wanted.
  cancelPromptRepeat();
  if (_hidden) return Promise.resolve();
  // What the engine is given: the kid's name in its spoken form, if the
  // parent set one. Captions show the written line.
  const spokenText = spokenForm(text);
  // Tell the app what's about to be said (captions + screen-reader live
  // region) even when the voice is muted — that's when text matters most.
  if (typeof CustomEvent === "function") {
    window.dispatchEvent(new CustomEvent("lawson:say", {
      detail: { text: String(caption != null ? caption : text), spoken: spokenText, rate: speechRateFor(rate) },
    }));
  }
  const useCloud = cloudTtsAvailable() && !!currentTtsVoice();
  if ((!synth && !useCloud) || _voiceMuted || getVolume() === 0) return Promise.resolve();
  if (speechNeedsGesture()) {
    _queuedSay = { text, rate, caption };
    return Promise.resolve();
  }
  // Cutting off a line that is still being said is exactly when the
  // engine may swallow the next one; give it a beat in that case.
  const ttsBusy = !!(_ttsAudio && !_ttsAudio.paused && _ttsAudio.currentTime > 0);
  const busy = !!_settleSpeech || ttsBusy || !!(synth && (synth.speaking || synth.pending));
  // A chime that has just been triggered (happySound() before a cheer,
  // buzzSound() before "try again") would mask the first word; start the
  // line as the effect rings out instead. Capped so a long effect can
  // never hold a line back noticeably.
  const effectMs = Math.min(SPEAK_AFTER_EFFECT_MAX_MS, Math.max(0, _effectUntil - Date.now()));
  cancelSpeech();
  recoverSpeech();
  _speechDone = new Promise((resolve) => {
    let watchdog = null;
    let attempt = 0;
    const settle = () => {
      clearTimeout(watchdog);
      watchdog = null;
      if (_settleSpeech === settle) _settleSpeech = null;
      _duckMusic(false);
      resolve();
    };
    _settleSpeech = settle;
    _duckMusic(true);

    // Speak the line with `voice`. Stages: 0 first try, 1 the same voice
    // again after the engine swallowed the utterance, 2 the fallback
    // voice after the voice itself failed. A retryable error marks the
    // voice unusable and moves to whatever pickVoice() now prefers. A
    // local voice that never starts is read again with the same voice
    // once (the engine hiccupped, not the voice); a remote one that
    // never starts goes straight to the fallback (#15). Events from an
    // attempt that has been superseded — or from a line that a later
    // say() cut off — are ignored, so a hung utterance being cancelled
    // can't end the retry.
    const speakWith = (voice, stage, delayMs) => {
      const mine = ++attempt;
      const prosody = voiceProsody(voice);
      const u = new SpeechSynthesisUtterance(utteranceText(spokenText));
      u.rate = speechRateFor(rate) * prosody.rateScale;
      u.pitch = prosody.pitch;
      u.volume = getVolume();
      u.lang = voice ? voice.lang : "en-US";
      if (voice) u.voice = voice;
      const fail = (code) => {
        if (mine !== attempt) return;
        clearTimeout(watchdog);
        watchdog = null;
        if (_settleSpeech !== settle) return settle();
        let next = null;
        if (voice && stage < 2) {
          if (code === "dropped" && voice.localService) {
            if (stage === 0) next = voice;
          } else if (code === "dropped" || RETRYABLE_SPEECH_ERRORS.test(code)) {
            markVoiceUnusable(voice.voiceURI);
            if (preferredVoice && preferredVoice.voiceURI !== voice.voiceURI) next = preferredVoice;
          }
        }
        if (next) {
          attempt += 1; // this attempt is over: cancel() may echo an "interrupted" error at once
          try { synth.cancel(); } catch (_) {} // clear the hung/failed utterance
          return speakWith(next, next === voice ? 1 : 2, SPEAK_AFTER_CANCEL_MS);
        }
        settle();
      };
      const entry = { text, voice: voice ? voice.name : "", local: voice ? !!voice.localService : null,
        stage, delayMs: delayMs || 0, t0: 0, startMs: null, endMs: null, outcome: "pending" };
      u.onstart = () => {
        if (mine !== attempt) return;
        clearTimeout(watchdog);
        watchdog = null;
        entry.startMs = Date.now() - entry.t0;
      };
      u.onend = () => { if (mine === attempt) { _finishAttempt(entry, "ended"); settle(); } };
      u.onerror = (e) => {
        const code = e && e.error;
        _finishAttempt(entry, code === "interrupted" || code === "canceled" ? "cut" : "error:" + code);
        fail(code);
      };
      const go = () => {
        if (mine !== attempt || _settleSpeech !== settle) return; // superseded or cut off meanwhile
        // iPad often lists voices only after the line was queued. Pick up
        // the voice that arrived during the wait instead of the robotic default.
        if (!u.voice && preferredVoice) {
          const late = voiceProsody(preferredVoice);
          u.voice = preferredVoice;
          u.lang = preferredVoice.lang;
          u.pitch = late.pitch;
          u.rate = speechRateFor(rate) * late.rateScale;
          entry.voice = preferredVoice.name;
          entry.local = !!preferredVoice.localService;
        }
        entry.t0 = Date.now();
        _logAttempt(entry);
        // Armed even with no voice to name (no English voice installed):
        // nothing to retry with then, but the line must still settle.
        watchdog = setTimeout(() => { _finishAttempt(entry, "dropped"); fail("dropped"); },
          voice && !voice.localService ? SPEECH_START_TIMEOUT_MS : LOCAL_START_TIMEOUT_MS);
        synth.speak(u);
      };
      if (delayMs) setTimeout(go, delayMs); else go();
    };
    const startSynth = () => {
      if (!synth) { settle(); return; }
      // Safari's voice list is often empty for the first second. Hold the
      // first line briefly so it can be spoken by Ava/Samantha rather than
      // whatever compact voice the engine defaults to.
      const appleVoiceWait = (isAppleTouch() && !preferredVoice && availableVoices().length === 0) ? 700 : 0;
      speakWith(preferredVoice, 0, Math.max(busy ? SPEAK_AFTER_CANCEL_MS : 0, effectMs, appleVoiceWait));
    };
    // Fetch the clip now so the chime beat overlaps the network. Only
    // play() waits. A failed request falls through to the device voice.
    if (useCloud) playCloudLine(spokenText, text, rate, Math.max(busy ? SPEAK_AFTER_CANCEL_MS : 0, effectMs), settle, startSynth);
    else startSynth();
  });
  return _speechDone;
}

// ---------- Prompts that repeat once ----------
// A quiz prompt ("Find the cow!") is said once and then the game waits.
// A toddler who looked away mid-round hears nothing more. sayPrompt()
// says the line and, if nothing else has been said for a while, says it
// once more. Any later say() — the kid answered, a new round, a poke —
// drops the reminder, as does leaving the screen, a screen lock, or a
// muted voice.
const PROMPT_REPEAT_MS = 12000;
let _promptRepeat = null;
function sayPrompt(text, rate, caption, repeatMs = PROMPT_REPEAT_MS) {
  const spoken = say(text, rate, caption);   // say() drops any older reminder
  const mine = { timer: null };
  _promptRepeat = mine;
  mine.timer = setTimeout(() => {
    if (_promptRepeat !== mine) return;
    _promptRepeat = null;
    if (_hidden || _voiceMuted || getVolume() === 0 || _settleSpeech) return;
    say(text, rate, caption);
  }, repeatMs);
  return spoken;
}
function cancelPromptRepeat() {
  if (!_promptRepeat) return;
  clearTimeout(_promptRepeat.timer);
  _promptRepeat = null;
}

// ---------- Simple sounds via Web Audio ----------
const AudioCtx = window.AudioContext || window.webkitAudioContext;
const audioCtx = new AudioCtx();

// Master gain: every sound (beeps, ambient music, piano) routes through
// this single node before the speakers, so the Settings volume slider is
// one knob for the whole app. 0..1; default 1 (unchanged loudness).
const masterGain = audioCtx.createGain();
let _volume = 1;
try {
  const stored = localStorage.getItem("lawson:volume");
  const n = parseFloat(stored);
  // A corrupt saved value keeps the default rather than muting.
  if (Number.isFinite(n)) _volume = Math.max(0, Math.min(1, n));
} catch (_) {}
masterGain.gain.value = _volume;
masterGain.connect(audioCtx.destination);

// Music bus: the menu loop goes through its own gain on the way to the
// master, so the storyteller can duck it. A hub welcome, a Bobo tickle
// or the Settings voice preview is said over the loop, and at full level
// the melody sits on the words. While a line is in flight the music
// drops to a third of its level; once the line has ended (or been cut
// off) it eases back up. Ramps are scheduled on the audio clock, so a
// cut-off followed at once by the next line never flickers.
const MUSIC_DUCK = 0.3;
const DUCK_DOWN_S = 0.15;
const DUCK_UP_S = 0.6;
const musicGain = audioCtx.createGain();
musicGain.connect(masterGain);
let _musicDucked = false;
function _duckMusic(on) {
  on = !!on;
  if (on === _musicDucked) return;
  _musicDucked = on;
  const target = on ? MUSIC_DUCK : 1;
  const g = musicGain.gain;
  try {
    const t = audioCtx.currentTime || 0;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(target, t + (on ? DUCK_DOWN_S : DUCK_UP_S));
  } catch (_) {
    try { g.value = target; } catch (_) {}
  }
}
function isMusicDucked() { return _musicDucked; }

function setVolume(v) {
  _volume = Math.max(0, Math.min(1, Number(v) || 0));
  if (_volume === 0) cancelSpeech();
  try { masterGain.gain.value = _volume; } catch (_) {}
  try { localStorage.setItem("lawson:volume", String(_volume)); } catch (_) {}
}
function getVolume() { return _volume; }

// The context starts "suspended" until the first user gesture, and on
// iOS goes "interrupted" after a phone call, Siri, an alarm or a screen
// lock. Either way every beep is silently dropped until resume() is
// called, so wake it from any state that isn't running. A one-sample
// silent buffer started inside that same gesture is what actually opens
// the iOS output; resume() alone can leave the first tap quiet.
let _outputPrimed = false;
function primeAudioOutput() {
  if (_outputPrimed || !audioCtx || audioCtx.state === "closed") return;
  try {
    const rate = audioCtx.sampleRate || 22050;
    const buffer = audioCtx.createBuffer(1, 1, rate);
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    const silent = audioCtx.createGain();
    silent.gain.value = 0;
    src.connect(silent);
    silent.connect(masterGain);
    src.start(0);
    _outputPrimed = true;
  } catch (_) {}
}
function unlockAudio() {
  if (!audioCtx || audioCtx.state === "closed") return;
  if (audioCtx.state !== "running") {
    _outputPrimed = false;
    try {
      const p = audioCtx.resume();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch (_) {}
  }
  primeAudioOutput();
}

// ---------- App lifecycle ----------
// Hidden (home button, app switch, screen lock): go quiet. The storyteller
// must not keep narrating behind a locked screen, and the menu music loop
// would otherwise keep scheduling notes into a frozen tab. Visible again:
// recover the engines. iOS leaves speechSynthesis stuck `paused` after a
// lock or an interruption — every later speak() then queues silently —
// and leaves the AudioContext "interrupted". Games that care (Story
// Time) listen for the two lawson:audio* events.
let _hidden = typeof document !== "undefined" && !!document.hidden;
let _musicWasPlaying = false;
function isAudioHidden() { return _hidden; }

// A speech engine left paused swallows everything. Only ever resumes;
// pausing is never something this app does.
function recoverSpeech() {
  if (!synth || !synth.paused) return;
  try { synth.resume(); } catch (_) {}
}

function _audioHidden() {
  if (_hidden) return;
  _hidden = true;
  _musicWasPlaying = !!_musicTimer;
  cancelSpeech();
  stopMusic();
  window.dispatchEvent(new Event("lawson:audiohidden"));
}
function _audioVisible() {
  if (!_hidden) return;
  _hidden = false;
  recoverSpeech();
  unlockAudio();
  if (_musicWasPlaying) startMusic();
  _musicWasPlaying = false;
  window.dispatchEvent(new Event("lawson:audiovisible"));
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) _audioHidden(); else _audioVisible();
  });
  // Older iOS fires pagehide/pageshow for the app switcher and screen
  // lock more reliably than visibilitychange; the _hidden flag makes
  // the pair idempotent when both arrive.
  window.addEventListener("pagehide", _audioHidden);
  window.addEventListener("pageshow", _audioVisible);
}

// A second tap within 300ms is what iPad uses to zoom the page. Stopping
// that default keeps the picture still. The tap itself still reaches the
// button: this does not stop the event.
let _lastTapEnd = 0;
function guardDoubleTapZoom(e) {
  const now = Date.now();
  if (_lastTapEnd && now - _lastTapEnd < 300 && e.cancelable) e.preventDefault();
  _lastTapEnd = now;
}

// The element that saw pointerdown. A finger that slides off it, or a
// system gesture that cancels the touch, never delivers pointerup there,
// so a drag stays stuck. Hand that event back to the original element.
const _pointerOrigin = new Map();
function rememberPointer(e) {
  if (!e || e.pointerId == null || !e.target) return;
  _pointerOrigin.set(e.pointerId, e.target);
}
function releasePointer(e) {
  if (!e || e.pointerId == null) return;
  const origin = _pointerOrigin.get(e.pointerId);
  _pointerOrigin.delete(e.pointerId);
  if (!origin || origin === e.target) return;
  if (e.target && origin.contains && origin.contains(e.target)) return;
  if (origin.isConnected === false || typeof origin.dispatchEvent !== "function") return;
  let copy;
  try {
    if (typeof PointerEvent === "function") {
      copy = new PointerEvent(e.type, {
        bubbles: true, cancelable: true,
        clientX: e.clientX || 0, clientY: e.clientY || 0,
        pointerId: e.pointerId, pointerType: e.pointerType || "touch",
        button: e.button || 0,
      });
    } else {
      copy = new Event(e.type, { bubbles: true, cancelable: true });
    }
    origin.dispatchEvent(copy);
  } catch (_) {}
}
function cancelStuckPointers() {
  const stuck = [..._pointerOrigin.keys()];
  stuck.forEach((id) => releasePointer({
    pointerId: id, target: null, type: "pointercancel", clientX: 0, clientY: 0, button: 0,
  }));
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("touchend", guardDoubleTapZoom, { capture: true, passive: false });
  document.addEventListener("pointerdown", rememberPointer, true);
  document.addEventListener("pointerup", releasePointer, true);
  document.addEventListener("pointercancel", releasePointer, true);
  window.addEventListener("blur", cancelStuckPointers);
}

// Soft, short tone. Peak stays well under the old 0.25 click so a chime
// never shouts. Square (drums, a "not quite") becomes a rounded knock
// instead of a buzzer. Timing is the caller's `when + dur`: speech waits
// on that, so the envelope must not run longer than `dur`.
function beep(freq = 440, dur = 0.15, type = "sine", when = 0) {
  if (_soundMuted) return;
  unlockAudio();
  _effectUntil = Math.max(_effectUntil, Date.now() + Math.round((when + dur) * 1000));
  try {
    const t = (audioCtx.currentTime || 0) + when;
    const knock = type === "square" || type === "sawtooth";
    const voice = knock ? "triangle" : (type || "sine");
    const peak = knock ? 0.09 : (voice === "sine" ? 0.1 : 0.12);
    const attack = Math.min(0.035, Math.max(0.012, dur * 0.28));
    const play = (frequency, gainPeak, oscType, glide) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = oscType;
      const startFreq = glide ? frequency * 1.35 : frequency;
      if (o.frequency.setValueAtTime) o.frequency.setValueAtTime(startFreq, t);
      else o.frequency.value = startFreq;
      if (glide && o.frequency.exponentialRampToValueAtTime) {
        o.frequency.exponentialRampToValueAtTime(Math.max(48, frequency * 0.72), t + dur);
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainPeak), t + Math.min(attack, dur * 0.45));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(masterGain);
      o.start(t);
      o.stop(t + dur + 0.03);
    };
    play(freq, peak, voice, knock);
    // A quiet lower partial rounds chimes. Low knocks skip it so a miss
    // or a drum stays a soft tap instead of a boom.
    if (!knock && freq >= 320) play(freq * 0.5, peak * 0.22, "sine", false);
  } catch (_) {}
}

// Warm ascending chime (C-E-G). Same 0.4 s span as before: notes at
// 0, 0.1 and 0.2 s, the last one 0.2 s long, so a cheer still waits
// until the chime has finished.
function happySound() {
  beep(523.25, 0.12, "sine", 0);
  beep(659.25, 0.12, "sine", 0.1);
  beep(783.99, 0.2,  "sine", 0.2);
  haptic(15);
}

// Gentle descending "not quite" — a soft knock, not a buzzer.
// 0.18 s, then 0.22 s at 0.1 s, so the speech wait stays 0.32 s.
function buzzSound() {
  beep(196, 0.18, "triangle", 0);
  beep(164.81, 0.22, "triangle", 0.1);
  haptic([12, 30, 12]);
}

// Sticker unlock riff — distinct from happySound. Four notes up to C6,
// ending at 0.46 s, so it reads as "you earned something".
function stickerJingle() {
  beep(523.25, 0.10, "sine", 0);     // C5
  beep(659.25, 0.10, "sine", 0.08);  // E5
  beep(783.99, 0.12, "sine", 0.16);  // G5
  beep(1046.50, 0.22, "sine", 0.24); // C6
  haptic([10, 30, 10, 30, 20]);
}
