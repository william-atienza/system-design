// Target size and focus of the deck on A1 and B1 at 375 px (P1-18, #241, #237). The step card was a
// sticky bottom sheet that could cover a focused control; it is in the page's flow now (RSP-9), so
// nothing may cover one (WCAG 2.4.11, 2.5.8). The test reaches each control of the deck the way a
// keyboard does: `focus()` scrolls it into view. It then checks that the card is not over it and
// runs axe's target-size rule on it.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const LESSONS = ['a1-anatomy-of-a-payment-request', 'b1-idempotency-keys'] as const;
const THEMES = ['sheet', 'vault'] as const;
const MOTION = ['no-preference', 'reduce'] as const;
const HEIGHTS = [568, 667] as const;

async function open(page: Page, lesson: string, theme: (typeof THEMES)[number]): Promise<void> {
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, theme);
  await page.emulateMedia({ colorScheme: theme === 'vault' ? 'dark' : 'light' });
  await page.goto(`/en/lessons/${lesson}/`);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}

for (const lesson of LESSONS) {
  for (const theme of THEMES) {
    for (const motion of MOTION) {
      for (const height of HEIGHTS) {
        test(`a focused control is clear of the step card: ${lesson.slice(0, 2)} 375x${String(height)} ${theme} ${motion}`, async ({
          page,
        }) => {
          await page.setViewportSize({ width: 375, height });
          await page.emulateMedia({ reducedMotion: motion });
          await open(page, lesson, theme);
          const controls = page.locator('sd-player [data-control]:visible');
          const count = await controls.count();
          expect(count).toBeGreaterThanOrEqual(8);
          for (let i = 0; i < count; i += 1) {
            const control = controls.nth(i);
            await control.focus();
            const name = await control.getAttribute('data-control');
            const gap = await control.evaluate((el) => {
              const panel = document.querySelector('.ls-card-panel');
              const r = el.getBoundingClientRect();
              // Distance from the control's bottom edge to the card's top edge: negative when the
              // card covers part of it.
              return panel ? panel.getBoundingClientRect().top - r.bottom : 0;
            });
            const covered = await control.evaluate((el) => {
              const panel = document.querySelector('.ls-card-panel');
              const r = el.getBoundingClientRect();
              const p = panel?.getBoundingClientRect();
              return p ? r.bottom > p.top && r.top < p.bottom : false;
            });
            expect(covered, `${String(name)} is under the card (gap ${String(gap)})`).toBe(false);
            const results = await new AxeBuilder({ page })
              .withRules(['target-size'])
              .include(`[data-control="${String(name)}"]`)
              .analyze();
            expect(
              results.violations.map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.target) })),
              `target size of ${String(name)}`,
            ).toEqual([]);
          }
        });
      }
    }
  }
}
