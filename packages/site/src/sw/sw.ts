// The service worker (P0-33), hand-written, with no dependency. The build (sw/integration.ts)
// strips the types, fills in CONFIG between its markers and writes dist/sw.js. This file must
// stay one self-contained script with no import, so the stripped text runs as a classic worker.
//
// Rules (plan S7, "Stale or poisoned offline cache"):
//  - Only same-origin GET responses with status 200 and type "basic" are ever cached. No opaque or
//    cross-origin response, no query string, no version.json, no embed or lab route.
//  - Hashed files (_astro/x.HASH.js) and the provider icons are cache-first. HTML pages are network-first, with the cache
//    as the offline fallback. The shell is precached at install.
//  - skipWaiting runs only when a page sends {type:"skip-waiting"} after the learner confirmed, so
//    a page never mixes old and new assets. The first install claims open pages, since no older
//    worker's assets exist to mix with.
//  - Cache names carry the build id. Activate deletes every other "sda-" cache.
//  - Each start, and every page request, fetches version.json with cache "no-store". {kill:true}
//    unregisters this worker, clears its caches and stops it from handling or storing anything; a different build id asks the browser to look for a new worker. The
//    format of version.json is frozen from here on: {"schema":1,"build":string,"kill":boolean}.
//  - No timer, no background sync, no push: the worker does nothing while idle.

interface Config {
  readonly build: string;
  /** The base path with a leading and a trailing slash. */
  readonly base: string;
  /** Paths (with base) of the shell: pages and hashed files fetched at install. */
  readonly precache: readonly string[];
}

// The build replaces everything between the two markers with a JSON object.
const CONFIG: Config = /*CONFIG*/ { build: 'dev', base: '/', precache: [] }; /*END*/

interface Waitable {
  waitUntil(promise: Promise<unknown>): void;
}
interface FetchLike extends Waitable {
  readonly request: Request;
  respondWith(response: Promise<Response> | Response): void;
}
interface MessageLike extends Waitable {
  readonly data: unknown;
  /** The origin of the sending client. */
  readonly origin: string;
  /** The sending client, or null when the sender is unknown. */
  readonly source: { readonly url?: string } | null;
}
interface Scope {
  readonly location: { readonly origin: string };
  readonly clients: {
    claim(): Promise<void>;
    matchAll(): Promise<readonly { postMessage(message: unknown): void }[]>;
  };
  readonly registration: { unregister(): Promise<boolean>; update(): Promise<unknown> };
  skipWaiting(): Promise<void>;
  addEventListener(type: string, listener: (event: never) => void): void;
}
declare const self: Scope;

const PREFIX = 'sda-';
const SHELL = `${PREFIX}shell-${CONFIG.build}`;
const RUNTIME = `${PREFIX}runtime-${CONFIG.build}`;
const HASHED = /\.[A-Za-z0-9_-]{8,}\.(js|css|wasm|json|svg|woff2|bin)$/;
// The provider icons of the cloud views (ADR-018). Their names have no hash, but the build id covers
// their bytes, so a changed icon gets a new cache.
const ICON = /^cloud-icons\/[a-z0-9-]+\.png$/;
// Routes that never go through the cache: embeds (no storage, by the embed contract) and labs.
const EXCLUDED = /^([a-z]{2}(-[A-Z]{2})?\/)?(embed|labs)(\/|$)/;

type Kind = 'asset' | 'page' | 'skip';

/** What to do with a request: a hashed file, a page or nothing. */
function classify(request: Request): Kind {
  if (request.method !== 'GET') return 'skip';
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.search !== '') return 'skip';
  if (!url.pathname.startsWith(CONFIG.base)) return 'skip';
  const rel = url.pathname.slice(CONFIG.base.length);
  if (rel === 'version.json' || rel === 'sw.js' || EXCLUDED.test(rel)) return 'skip';
  if (HASHED.test(rel) || ICON.test(rel) || CONFIG.precache.includes(url.pathname)) {
    return request.mode === 'navigate' ? 'page' : 'asset';
  }
  if (request.mode === 'navigate' && (rel === '' || rel.endsWith('/') || rel.endsWith('.html'))) {
    return 'page';
  }
  return 'skip';
}

/** A response that may be stored: same-origin, plain 200, never opaque. */
function storable(response: Response): boolean {
  return response.status === 200 && response.type === 'basic';
}

async function precache(): Promise<void> {
  const cache = await caches.open(SHELL);
  for (const path of CONFIG.precache) {
    const response = await fetch(new Request(path, { cache: 'reload' }));
    if (!storable(response)) throw new Error(`precache: ${path} is not cacheable`);
    await cache.put(path, response);
  }
}

async function cleanOld(): Promise<boolean> {
  const stale = (await caches.keys()).filter(
    (name) => name.startsWith(PREFIX) && name !== SHELL && name !== RUNTIME,
  );
  await Promise.all(stale.map((name) => caches.delete(name)));
  return stale.length > 0;
}

async function killSwitch(): Promise<void> {
  killed = true;
  const names = (await caches.keys()).filter((name) => name.startsWith(PREFIX));
  await Promise.all(names.map((name) => caches.delete(name)));
  await self.registration.unregister();
  for (const client of await self.clients.matchAll()) client.postMessage({ type: 'killed' });
}

// Set once version.json carries the kill value. From then on the worker handles no request and
// writes no cache, whatever else is still in flight.
let killed = false;
let versionCheck: Promise<void> | undefined;

/**
 * Reads version.json: at each start and on every page request, never memoized beyond the read in
 * flight, so a kill switch set later still reaches a running worker. Offline or unreadable: does
 * nothing.
 */
function checkVersion(): Promise<void> {
  if (versionCheck !== undefined) return versionCheck;
  versionCheck = (async () => {
    try {
      const response = await fetch(`${CONFIG.base}version.json`, { cache: 'no-store' });
      if (!response.ok) return;
      const data: unknown = await response.json();
      if (typeof data !== 'object' || data === null) return;
      const { kill, build } = data as { kill?: unknown; build?: unknown };
      if (kill === true) await killSwitch();
      else if (typeof build === 'string' && build !== CONFIG.build) {
        await self.registration.update();
      }
    } catch {
      // No network, or a bad file: keep the current worker.
    } finally {
      versionCheck = undefined;
    }
  })();
  return versionCheck;
}

/** A stored response from this build's two caches only, never another cache of the origin. */
async function lookup(url: string): Promise<Response | undefined> {
  for (const name of [RUNTIME, SHELL]) {
    const hit = await (await caches.open(name)).match(url);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

async function pageResponse(request: Request): Promise<Response> {
  try {
    const response = await fetch(request);
    const html = response.headers.get('content-type')?.includes('text/html') === true;
    if (!killed && storable(response) && html) {
      const cache = await caches.open(RUNTIME);
      await cache.put(request.url, response.clone());
    }
    return response;
  } catch {
    const home = CONFIG.precache.find((path) => path.endsWith('/'));
    const hit = (await lookup(request.url)) ?? (await lookup(CONFIG.base));
    const fallback = hit ?? (home === undefined ? undefined : await lookup(home));
    return fallback ?? new Response('Offline', { status: 503, statusText: 'Offline' });
  }
}

async function assetResponse(request: Request): Promise<Response> {
  const hit = await lookup(request.url);
  if (hit !== undefined) return hit;
  const response = await fetch(request);
  if (!killed && storable(response)) {
    const cache = await caches.open(RUNTIME);
    await cache.put(request.url, response.clone());
  }
  return response;
}

self.addEventListener('install', (event: Waitable) => {
  // No skipWaiting here: the learner confirms an update first.
  event.waitUntil(precache());
});

self.addEventListener('activate', (event: Waitable) => {
  event.waitUntil(
    (async () => {
      const hadOlder = await cleanOld();
      if (!hadOlder) await self.clients.claim();
      await checkVersion();
    })(),
  );
});

self.addEventListener('fetch', (event: FetchLike) => {
  if (killed) return;
  const kind = classify(event.request);
  if (kind === 'skip') return;
  if (kind === 'page') event.waitUntil(checkVersion());
  event.respondWith(kind === 'page' ? pageResponse(event.request) : assetResponse(event.request));
});

self.addEventListener('message', (event: MessageLike) => {
  // Only a page of this origin may send a command. Check the sender before the content.
  if (event.origin !== self.location.origin || event.source === null) return;
  if (event.source.url !== undefined && new URL(event.source.url).origin !== self.location.origin) {
    return;
  }
  const data = event.data as { type?: unknown } | null;
  if (data !== null && typeof data === 'object' && data.type === 'skip-waiting') {
    event.waitUntil(self.skipWaiting());
  }
});
