// Page side of the service worker (P0-33): when to register, and the update flow. A new worker
// waits; the learner is prompted; on confirm the waiting worker is told to skip waiting and the
// page reloads once the new worker controls it, so a page never mixes old and new assets.

/** Where the page runs, for the rules on when a worker may register. */
export interface Environment {
  readonly pathname: string;
  /** The base path with a leading and a trailing slash. */
  readonly base: string;
  readonly framed: boolean;
  readonly secure: boolean;
  readonly supported: boolean;
}

const EXCLUDED = /^([a-z]{2}(-[A-Z]{2})?\/)?(embed|labs)(\/|$)/;

/** No worker in an embed, a lab, any frame, an insecure context or a browser without support. */
export function shouldRegister(env: Environment): boolean {
  if (!env.supported || !env.secure || env.framed) return false;
  if (!env.pathname.startsWith(env.base)) return false;
  return !EXCLUDED.test(env.pathname.slice(env.base.length));
}

interface WorkerLike {
  readonly state: string;
  addEventListener(type: 'statechange', listener: () => void): void;
  postMessage(message: unknown): void;
}
interface RegistrationLike {
  readonly installing: WorkerLike | null;
  readonly waiting: WorkerLike | null;
  addEventListener(type: 'updatefound', listener: () => void): void;
}
export interface ContainerLike {
  readonly controller: unknown;
  register(url: string, options: { scope: string }): Promise<RegistrationLike>;
  addEventListener(type: 'controllerchange', listener: () => void): void;
}

/**
 * Whether version.json carries the kill value. Read with no-store before any registration, so a
 * killed site never registers again. Offline or unreadable: false.
 */
export async function isKilled(
  load: (
    url: string,
    init: { cache: 'no-store' },
  ) => Promise<{ ok: boolean; json(): Promise<unknown> }>,
  url: string,
): Promise<boolean> {
  try {
    const response = await load(url, { cache: 'no-store' });
    if (!response.ok) return false;
    const data = await response.json();
    return typeof data === 'object' && data !== null && (data as { kill?: unknown }).kill === true;
  } catch {
    return false;
  }
}

/**
 * Removes the registrations whose scope is this site's (`scope`, a path with a trailing slash) and
 * every `sda-` cache. The origin may be shared (github.io), so another site's worker stays.
 */
export async function retire(
  registrations: () => Promise<readonly { scope: string; unregister(): Promise<boolean> }[]>,
  caches: { keys(): Promise<string[]>; delete(name: string): Promise<boolean> },
  scope: string,
): Promise<void> {
  for (const registration of await registrations()) {
    if (new URL(registration.scope, 'https://site.invalid').pathname === scope) {
      await registration.unregister();
    }
  }
  for (const name of await caches.keys()) if (name.startsWith('sda-')) await caches.delete(name);
}

export interface UpdateFlow {
  /** Called when a new worker waits and the learner should be asked. */
  readonly onUpdateReady: (confirm: () => void) => void;
  readonly reload: () => void;
}

/** Registers the worker and wires the update flow. Resolves when registered. */
export async function register(
  container: ContainerLike,
  url: string,
  scope: string,
  flow: UpdateFlow,
): Promise<void> {
  const registration = await container.register(url, { scope });
  let confirmed = false;
  container.addEventListener('controllerchange', () => {
    // The first claim has no confirmation and must not reload the page.
    if (confirmed) flow.reload();
  });
  const offer = (worker: WorkerLike): void => {
    flow.onUpdateReady(() => {
      confirmed = true;
      worker.postMessage({ type: 'skip-waiting' });
    });
  };
  // A worker that waited before this page loaded.
  if (registration.waiting !== null && container.controller !== null) offer(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    if (worker === null) return;
    worker.addEventListener('statechange', () => {
      // "installed" with a controller means an older worker still runs: this one waits.
      if (worker.state === 'installed' && container.controller !== null) offer(worker);
    });
  });
}
