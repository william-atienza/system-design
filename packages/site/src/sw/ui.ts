// Browser wiring of the offline indicator and the update prompt (P0-33). Components call these;
// the logic that needs tests sits in register.ts.
import { SW_POLICY, swScriptUrlGuard } from '../security/trusted-types.ts';
import { isKilled, register, retire, shouldRegister, type ContainerLike } from './register.ts';

interface Online {
  readonly navigator: { readonly onLine: boolean };
  addEventListener(type: 'online' | 'offline', listener: () => void): void;
}

/** Calls `show(online)` now and on every change. */
export function watchOnline(win: Online, show: (online: boolean) => void): void {
  show(win.navigator.onLine);
  win.addEventListener('online', () => {
    show(true);
  });
  win.addEventListener('offline', () => {
    show(false);
  });
}

interface TrustedTypesApi {
  createPolicy(
    name: string,
    rules: { createScriptURL: (input: string) => string },
  ): { createScriptURL(input: string): unknown };
}

let policy: { createScriptURL(input: string): unknown } | undefined;

/**
 * The worker URL as register() takes it. Chromium treats register() as a Trusted Types sink, so
 * under the page's policy the URL must come from the `sda-sw` policy, which accepts one exact URL.
 * A browser without Trusted Types takes the plain string.
 */
function workerUrl(win: Window, url: string): string {
  const api = (win as unknown as { trustedTypes?: TrustedTypesApi }).trustedTypes;
  if (api === undefined) return url;
  policy ??= api.createPolicy(SW_POLICY, {
    createScriptURL: swScriptUrlGuard(url, win.location.href),
  });
  return policy.createScriptURL(url) as string;
}

/**
 * Registers the worker for a page, unless it is embedded, framed or in a lab. First it reads
 * version.json: on the kill value it registers nothing and removes any registration and cache.
 */
export async function startServiceWorker(win: Window, prompt: HTMLElement): Promise<void> {
  const { swUrl: url, swScope: scope, swVersion: version } = prompt.dataset;
  if (url === undefined || scope === undefined || version === undefined) return;
  const supported = 'serviceWorker' in win.navigator;
  const allowed = shouldRegister({
    pathname: win.location.pathname,
    base: scope,
    framed: win.self !== win.top,
    secure: win.isSecureContext,
    supported,
  });
  if (!allowed) return;
  const button = prompt.querySelector<HTMLButtonElement>('[data-update-confirm]');
  if (button === null) return;
  const container = win.navigator.serviceWorker as unknown as ContainerLike;
  if (await isKilled((u, init) => win.fetch(u, init), version)) {
    await retire(() => win.navigator.serviceWorker.getRegistrations(), win.caches, scope);
    return;
  }
  await register(container, workerUrl(win, url), scope, {
    onUpdateReady: (confirm) => {
      prompt.hidden = false;
      button.addEventListener('click', () => {
        button.disabled = true;
        confirm();
      });
    },
    reload: () => {
      win.location.reload();
    },
  });
}
