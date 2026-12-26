// Service worker for offline play.
//
// Update strategy (no hand-bumped cache name):
//   - Navigations (index.html) are network-first with the cached shell as
//     the offline fallback, so a deploy is picked up on the next open.
//   - Every other same-origin asset is served from the cache immediately
//     and refreshed in the background (stale-while-revalidate), so new
//     code lands on the second load and offline play keeps working.
// Add new files to ASSETS so the first install precaches them; nothing
// else in this file needs to change for a deploy.
const CACHE = "lawson-static";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
  "./icon.svg",
  "./apple-touch-icon.png",
  "./assets/art/home-sky.webp",
  "./assets/art/dollhouse-facade.webp",
  "./assets/art/room-kitchen.webp",
  "./assets/art/room-garden.webp",
  "./assets/art/room-bedroom.webp",
  "./assets/art/room-bathroom.webp",
  "./assets/art/room-music.webp",
  "./assets/art/room-craft.webp",
  "./assets/art/room-playroom.webp",
  "./assets/art/card-pop.webp",
  "./assets/art/card-whack.webp",
  "./assets/art/card-find.webp",
  "./assets/art/card-cook.webp",
  "./assets/art/card-dino.webp",
  "./assets/art/card-garden.webp",
  "./assets/art/card-stickers.webp",
  "./assets/art/card-more.webp",
  "./assets/art/card-animal-train.webp",
  "./assets/art/stage-animal-train.webp",
  "./assets/art/card-ocean-friends.webp",
  "./assets/art/stage-ocean-friends.webp",
  "./lib/tts-voices.js",
  "./lib/audio.js",
  "./lib/storage.js",
  "./lib/achievements.js",
  "./lib/tutorial.js",
  "./lib/playlog.js",
  "./lib/play-sync.js",
  "./lib/pokemon.js",
  "./games/pop.js",
  "./games/piano.js",
  "./games/whack.js",
  "./games/doodle.js",
  "./games/color.js",
  "./games/match.js",
  "./games/count.js",
  "./games/memory.js",
  "./games/dots.js",
  "./games/listen.js",
  "./games/pattern.js",
  "./games/find.js",
  "./games/story.js",
  "./games/peekaboo.js",
  "./games/howmany.js",
  "./games/socks.js",
  "./games/shadows.js",
  "./games/sky.js",
  "./games/blocks.js",
  "./games/picnic.js",
  "./games/hats.js",
  "./games/zoo.js",
  "./games/boats.js",
  "./games/mail.js",
  "./games/kites.js",
  "./games/balloons.js",
  "./games/cupcakes.js",
  "./games/pokequiz.js",
  "./games/pokerace.js",
  "./games/mix.js",
  "./games/cook.js",
  "./games/dino.js",
  "./games/garden.js",
  "./lib/dollhouse-art.js",
  "./games/dollhouse.js",
  "./fonts/fredoka-700.woff2",
  "./games/scene.js",
  "./games/farm.js",
  "./games/icecream.js",
  "./games/train.js",
  "./games/animaltrain.js",
  "./games/oceanfriends.js",
  "./games/music.js",
  "./games/stickers.js",
  "./audio/tts/manifest.json",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // Bypass the HTTP cache so the precache is what the server has now.
      .then((c) => c.addAll(ASSETS.map((a) => new Request(a, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function cacheable(res) {
  return res && res.status === 200 && res.type === "basic";
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Query-string audio (/api/tts?t=...) must skip the cache. ignoreSearch
  // would replay the first clip for every later line.
  if (url.pathname.startsWith("/api/")) return;

  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = await cache.match(req, { ignoreSearch: true });
    // Fetch by URL: re-wrapping a navigate/no-cors Request with init options
    // throws, which would silently turn every refresh into a cache hit.
    const refresh = fetch(url.href, { cache: "no-cache", credentials: "same-origin" })
      .then((res) => {
        // Quota errors must not reject the refresh: a full cache still
        // has to serve the live response, and an unhandled rejection
        // would surface as a worker error on the iPad.
        if (cacheable(res)) cache.put(req, res.clone()).catch(() => {});
        return res;
      })
      .catch(() => null);

    if (req.mode === "navigate") {
      // Fresh page when online; the cached shell when not.
      const fresh = await refresh;
      return fresh || cached || cache.match("./index.html") || Response.error();
    }
    if (cached) {
      e.waitUntil(refresh);
      return cached;
    }
    const fresh = await refresh;
    return fresh || Response.error();
  }));
});
