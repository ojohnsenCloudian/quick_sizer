/* Cloudian Sizing Tools service worker: installable app, offline calculators, update prompts.
 *
 * - Pages: network first, so people always get the latest figures when online; the last copy is
 *   served offline, and /offline when a page was never loaded.
 * - Next.js build files (/_next/static) are content-hashed: cache first.
 * - Images, icons and fonts: served from cache, refreshed in the background.
 * - Never cached: the API (MCP, tracking), admin, analytics, sign-in and anything that isn't a GET.
 *
 * Bump VERSION when this file's caching rules change; old caches are removed on activate.
 */
const VERSION = "v2";
const STATIC_CACHE = `qs-static-${VERSION}`;
const PAGE_CACHE = `qs-pages-${VERSION}`;
const ASSET_CACHE = `qs-assets-${VERSION}`;
const CACHES = [STATIC_CACHE, PAGE_CACHE, ASSET_CACHE];

const OFFLINE_URL = "/offline";
// Loaded on install so every calculator opens offline, even ones not visited yet.
const CORE_PAGES = ["/", "/new", "/smart", "/expansion", "/throughput", "/hardwarespec", "/help"];
const CORE_ASSETS = [
  "/cloudian-logo-nav.png",
  "/cloudian-logo-nav-dark.png",
  "/icon-192.png",
  "/icon-512.png",
  "/favicon.ico",
];

// Each deploy brings new content-hashed build files; keep the newest ones so the cache can't grow forever.
const MAX_ENTRIES = { [STATIC_CACHE]: 300, [ASSET_CACHE]: 60, [PAGE_CACHE]: 40 };

const NEVER = [/^\/api\//, /^\/admin/, /^\/analytics/, /^\/oauth/, /^\/_next\/webpack-hmr/, /^\/sw\.js$/];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const pages = await caches.open(PAGE_CACHE);
      const assets = await caches.open(ASSET_CACHE);
      const statics = await caches.open(STATIC_CACHE);
      // The offline page must be there; the rest is best effort.
      await pages.add(new Request(OFFLINE_URL, { cache: "reload" }));
      await Promise.allSettled(CORE_ASSETS.map((u) => assets.add(new Request(u, { cache: "reload" }))));
      await Promise.allSettled(
        [OFFLINE_URL, ...CORE_PAGES].map(async (url) => {
          const res = await fetch(url, { cache: "reload", credentials: "same-origin" });
          if (!res.ok || res.redirected) return; // a switched-off calculator 404s; skip it
          if (url !== OFFLINE_URL) await pages.put(url, res.clone());
          // Cache the build files each page needs, so it renders and runs offline.
          const html = await res.text();
          const files = new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || []);
          await Promise.allSettled([...files].map((f) => statics.add(f)));
        })
      );
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("qs-") && !CACHES.includes(k)).map((k) => caches.delete(k)));
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })()
  );
});

// The page asks for this when someone clicks "Reload" on the update notice.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (NEVER.some((re) => re.test(url.pathname))) return;

  if (req.mode === "navigate") {
    event.respondWith(page(event));
    return;
  }
  // React Server Component payloads for in-app navigation: let them fail offline, and Next.js
  // falls back to a full page load, which the navigate branch above serves from cache.
  if (req.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(req, STATIC_CACHE));
    return;
  }
  if (["image", "font", "manifest"].includes(req.destination) || /\.(png|svg|ico|jpg|jpeg|webp|woff2?)$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(event, ASSET_CACHE));
  }
});

async function page(event) {
  const req = event.request;
  const cache = await caches.open(PAGE_CACHE);
  try {
    const preloaded = await event.preloadResponse;
    const res = preloaded || (await fetch(req));
    if (res.ok && res.type === "basic" && !res.redirected) cache.put(req, res.clone()).then(() => trim(PAGE_CACHE));
    return res;
  } catch {
    return (
      (await cache.match(req)) ||
      (await cache.match(req, { ignoreSearch: true })) || // e.g. /new?nodes=6 offline → the sizer
      (await cache.match(OFFLINE_URL)) ||
      new Response("You are offline.", { status: 503, headers: { "Content-Type": "text/plain" } })
    );
  }
}

async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone()).then(() => trim(name));
  return res;
}

/** Drops the oldest entries (caches keep insertion order) beyond the cache's limit. */
async function trim(name) {
  const cache = await caches.open(name);
  const keys = (await cache.keys()).filter((k) => new URL(k.url).pathname !== OFFLINE_URL); // never drop the fallback
  const excess = keys.length - (MAX_ENTRIES[name] || 100);
  for (let i = 0; i < excess; i++) await cache.delete(keys[i]);
}

async function staleWhileRevalidate(event, name) {
  const req = event.request;
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  const refresh = fetch(req)
    .then((res) => {
      if (res.ok) cache.put(req, res.clone()).then(() => trim(name));
      return res;
    })
    .catch(() => undefined);
  if (hit) {
    event.waitUntil(refresh);
    return hit;
  }
  return (await refresh) || new Response("", { status: 504 });
}
