// A step shows each value of a row and of a chip in order (NEP-9, NEP-14), on the B1 page. In step
// 4 the ledger gets a payment with the status `pending`, and changes it to `captured` 2.7 s later.
// Before the change, the page must not show `captured`. In step 10 one chip changes three times.
import type { Page } from '@playwright/test';
import type { SdPlayerElement } from '@sda/player/element';
import { expect, test } from '../support/fixtures.ts';

type Host = SdPlayerElement & HTMLElement;

/** Play the step after position `at`: the texts that `id` shows whole, in order, and the sum of their opacities. */
async function values(page: Page, at: number, id: string, part: string) {
  return page.evaluate(
    async ([position, target, selector]) => {
      const el = document.querySelector('sd-player') as unknown as Host;
      el.seek(position);
      const seen: string[] = [];
      let most = 0;
      let least = 1;
      void el.step();
      // `step` plays one step, then pauses.
      while (el.player.status === 'playing') {
        await new Promise(requestAnimationFrame);
        let sum = 0;
        for (const g of el.querySelectorAll<SVGElement>(`.ls-scene [data-id$="${target}"]`)) {
          const opacity = g.checkVisibility() ? Number(getComputedStyle(g).opacity) : 0;
          sum += opacity;
          const text = g.querySelector(selector)?.textContent ?? '';
          if (opacity === 1 && seen.at(-1) !== text) seen.push(text);
        }
        most = Math.max(most, sum);
        // From its first value, a row or a chip is always there.
        if (seen.length > 0) least = Math.min(least, sum);
      }
      return { seen, most, least };
    },
    [at, id, part] as const,
  );
}

for (const reducedMotion of ['no-preference', 'reduce'] as const)
  test(`a step shows each value of a row and a chip in order (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/en/lessons/b1-idempotency-keys/');
    await page.locator('[data-player-mount][data-state="ready"]').first().waitFor();
    const status = '.ls-table__cell:not(.ls-amount):nth-of-type(2)';
    const row = await values(page, 3, 'row:ledger/payments/p-1', status);
    expect(row.seen).toEqual(['pending', 'captured']);
    expect(row.most, 'two values are never whole together').toBeLessThan(1.01);
    expect(row.least, 'the row does not go away').toBeGreaterThan(0.9);
    const chip = await values(page, 9, 'chip:app', '.ls-chip__word');
    expect(chip.seen.slice(-3)).toEqual(['WAITING', 'TIMEOUT', 'REJECTED']);
    expect(chip.most).toBeLessThan(1.01);
    expect(chip.least).toBeGreaterThan(0.9);
  });
