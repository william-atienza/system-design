// No question stops a reader (PRD-11, PRD-12). On each published lesson and on each of its cloud
// views, a reader who presses only Play gets to the last step, and so does a reader who presses only
// Next, also while a question waits. The General pages run in full and in reduced motion. The cloud
// views have the same script: only Play runs in full motion, and only Next in reduced motion. In
<<<<<<< HEAD
// reduced motion, play stays 2 seconds on each step (A11Y-6), so that pair is slow. The General pages
// also run in the full screen view (FSV-2), in full motion.
=======
// reduced motion, play stays 2 seconds on each step (A11Y-6), so that pair is slow.
>>>>>>> origin/main
//
// The presses are clicks on the buttons. The page's own `expect` waits are slow over 3,000 steps, so
// the loop runs in the page: it presses when the player stops, and it counts the questions it saw.
import { resolve } from 'node:path';
import { expect, fast, test } from '../support/fixtures.ts';
import { builtPages } from '../support/pages.ts';

const DIST = resolve('../..', process.env['E2E_DIST'] ?? 'packages/site/dist');
const LESSONS = builtPages(DIST).filter((p) => p.startsWith('/en/lessons/'));

test('the list has the published lessons and their cloud views', () => {
  expect(LESSONS.length).toBeGreaterThan(60);
});

for (const path of LESSONS) {
  const cloud = /\/(aws|azure|gcp)\/$/.test(path);
  for (const name of ['play', 'next'] as const)
<<<<<<< HEAD
    for (const mode of ['no-preference', 'reduce', 'full screen'] as const) {
      if (cloud && mode !== (name === 'play' ? 'no-preference' : 'reduce')) continue;
      test(`only ${name} gets to the last step: ${path} ${mode}`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ reducedMotion: mode === 'reduce' ? 'reduce' : 'no-preference' });
        await page.goto(path);
        await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
        await fast(page);
        if (mode === 'full screen') {
          await page.locator('[data-control="fullscreen"]').click();
          await page.waitForFunction(() => document.fullscreenElement !== null);
        }
=======
    for (const motion of ['no-preference', 'reduce'] as const) {
      if (cloud && (name === 'play') === (motion === 'reduce')) continue;
      test(`only ${name} gets to the last step: ${path} ${motion}`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ reducedMotion: motion });
        await page.goto(path);
        await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
        await fast(page);
>>>>>>> origin/main
        const end = await page.evaluate(async (control) => {
          type Core = { status: string; position: number; stepCount: number };
          const el = document.querySelector('sd-player') as HTMLElement & { player: Core };
          const p = el.player;
          const button = el.querySelector<HTMLElement>(`[data-control="${control}"]`);
          const line = document.querySelector<HTMLElement>('[data-predict-wait]');
          let presses = 0;
          let waits = 0;
          button?.focus();
          // Each press must bring the player on, so no lesson needs more presses than it has steps.
          while (p.position < p.stepCount && presses <= p.stepCount) {
            const from = p.position;
            if (line && !line.hidden) waits++;
            button?.click();
            presses++;
            while (p.status === 'playing') await new Promise((r) => setTimeout(r, 10));
            if (p.position === from) break;
            // The line shows in the frame after the step.
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          }
          return {
            left: p.stepCount - p.position,
            status: p.status,
            waits,
            presses: control === 'play' ? presses : presses - p.stepCount,
            focus: document.activeElement === button,
          };
        }, name);
        const questions = await page.locator('[data-predict-card]').count();
        expect(end).toEqual({
          left: 0,
          status: 'finished',
          waits: questions,
          presses: name === 'play' ? questions + 1 : 0,
          focus: true,
        });
      });
    }
}
