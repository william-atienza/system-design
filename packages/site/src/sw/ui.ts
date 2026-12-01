// Browser wiring of the offline indicator and the update prompt (P0-33). Components call these;
// the logic that needs tests sits in register.ts.
import { register, shouldRegister, type ContainerLike } from './register.ts';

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

/** Registers the worker for a page, unless it is embedded, framed or in a lab. */
export function startServiceWorker(win: Window, prompt: HTMLElement): void {
  const url = prompt.dataset.swUrl;
  const scope = prompt.dataset.swScope;
  if (url === undefined || scope === undefined) return;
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
  register(container, url, scope, {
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
  }).catch(() => {
    // Registration can fail (private mode, blocked storage). The site works without it.
  });
}
