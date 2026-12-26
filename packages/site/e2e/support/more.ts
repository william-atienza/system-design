// The "More" menu of the deck (LSN-6): what the default view no longer shows is one press away.
import type { Page } from '@playwright/test';
import { expect } from './fixtures.ts';

/** Opens the "More" menu, or leaves it open. It moves in: a box read on the way is not exact. */
export async function openMore(page: Page): Promise<void> {
  const more = page.locator('sd-player [data-control="more"]');
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  const menu = page.locator('sd-player .ls-menu');
  await expect.poll(() => menu.evaluate((el) => el.getAnimations().length)).toBe(0);
}

/** Presses Compare: in the deck, or in "More" below 640 px, where the deck has no room for it. */
export async function pressCompare(page: Page): Promise<void> {
  if ((page.viewportSize()?.width ?? 1280) < 640) await openMore(page);
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
}

/**
 * Turns Compare mode on or off as key C does, and waits for it. The first press loads the script of
 * the mode (ADR-014), so `el.compare` is there only after it.
 */
export async function setCompare(page: Page, on = true): Promise<void> {
  type Host = { compare: { on: boolean } | null; onCompareKey: (() => boolean) | null };
  await page.waitForFunction(
    () => (document.querySelector('sd-player') as unknown as Host | null)?.onCompareKey,
  );
  await page.evaluate((to) => {
    const el = document.querySelector('sd-player') as unknown as Host;
    if ((el.compare?.on ?? false) !== to) el.onCompareKey?.();
  }, on);
  await page.waitForFunction(
    (to) => ((document.querySelector('sd-player') as unknown as Host).compare?.on ?? false) === to,
    on,
  );
}
