// Test fixture: the page may only talk to the local server (P0-43, S8). Any other request is
// aborted and recorded, and `external` lists them so a spec can assert it is empty.
import { test as base, expect, type Page } from '@playwright/test';

export const test = base.extend<{ external: string[] }>({
  external: [
    async ({ context, baseURL }, use) => {
      const origin = new URL(baseURL ?? 'http://127.0.0.1').origin;
      const seen: string[] = [];
      await context.route('**/*', async (route) => {
        const url = route.request().url();
        if (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) {
          await route.continue();
          return;
        }
        seen.push(url);
        await route.abort();
      });
      // WebSockets bypass context.route; close every one and record the off-origin ones.
      await context.routeWebSocket(/.*/, async (ws) => {
        if (new URL(ws.url()).host !== new URL(origin).host) seen.push(ws.url());
        await ws.close();
      });
      await use(seen);
    },
    { auto: true },
  ],
});

/**
 * Run the clock of the page's animations ten times faster, after `goto`. It is for a test that
 * looks at frames at rest: each step plays in full, in the same order, and ends on the same frame.
 * A test of times, or of frames in the middle of a step, must not use it.
 */
export async function fast(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send('Animation.enable');
  await session.send('Animation.setPlaybackRate', { playbackRate: 10 });
}

export { expect };
