// The one module script of the page shell (P0-84): the theme switch, the offline indicator and the
// update prompt with the service worker registration. It was three scripts and a shared chunk;
// one file is smaller once gzipped (the size budget counts each file on its own). Each part finds
// its own element, so a page without it does nothing. `theme-init.js` stays a classic script in
// <head>, so a stored theme applies before first paint.
import './theme-switch.ts';
import { startServiceWorker, watchOnline } from '../sw/ui.ts';

for (const el of document.querySelectorAll<HTMLElement>('[data-offline-indicator]')) {
  watchOnline(window, (online) => {
    el.hidden = online;
  });
}
for (const el of document.querySelectorAll<HTMLElement>('[data-update-prompt]')) {
  startServiceWorker(window, el).catch((error: unknown) => {
    // Registration can fail (private mode, blocked storage). The site works without it, but the
    // failure is logged so it is not silent.
    console.error('service worker:', error);
  });
}
