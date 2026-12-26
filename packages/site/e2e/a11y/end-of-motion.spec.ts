// What fades out leaves the scene when its motion ends (P1-148, PERF-1): an old row, an old chip, a
// packet that has arrived, and each arrival ring. A step in motion then has 400 elements or fewer, on
// the General page and on each cloud page. A screen reader finds each row once while a step plays,
// and a seek, a pause or the end of a step always gives the frame of a seek.
import type { Page } from '@playwright/test';
import type { SdPlayerElement } from '@sda/player/element';
import { expect, test } from '../support/fixtures.ts';
import { setCompare } from '../support/more.ts';

const B1 = 'b1-idempotency-keys/';
/** Row `p-1` of the ledger is `pending` in step 4, and `captured` 2.7 s later. */
const ROW = 'row:ledger/payments/p-1';
const PAGES = ['', 'aws/', 'azure/', 'gcp/'] as const;

type Host = SdPlayerElement & HTMLElement;

async function open(page: Page, path: string): Promise<void> {
  await page.goto(`/en/lessons/${path}`);
  await page.locator('[data-player-mount][data-state="ready"]').first().waitFor();
}

for (const [name, lesson, at] of [
  ['E5 step 1', 'e5-stand-in-processing/', 0],
  ['D2 step 17', 'd2-queues-and-logs/', 16],
] as const)
  for (const cloud of PAGES)
    test(`${name} has 400 elements or fewer while it plays (${cloud || 'general'})`, async ({
      page,
    }) => {
      await open(page, lesson + cloud);
      const seen = await page.evaluate(async (position) => {
        const el = document.querySelector('sd-player') as unknown as Host;
        const scene = el.querySelector('.ls-scene') as Element;
        el.seek(position);
        el.player.setSpeed(2);
        const most = { elements: 0, old: 0, rings: 0, gone: 0 };
        void el.step();
        while (el.player.status === 'playing') {
          await new Promise(requestAnimationFrame);
          const count = (selector: string) => scene.querySelectorAll(selector).length;
          most.elements = Math.max(most.elements, count('*') + 1);
          most.old = Math.max(most.old, count('[data-id^="old:"]'));
          most.rings = Math.max(most.rings, count('.ls-ring'));
          // A fade that has ended at 0 has no element in the scene.
          const gone = el
            .getAnimations({ subtree: true })
            .filter(
              (a) =>
                a.playState === 'finished' &&
                (a.effect as KeyframeEffect).getKeyframes().at(-1)?.['opacity'] === '0' &&
                scene.contains((a.effect as KeyframeEffect).target),
            );
          most.gone = Math.max(most.gone, gone.length);
        }
        return most;
      }, at);
      test.info().annotations.push({ type: 'most elements', description: String(seen.elements) });
      expect(seen.elements).toBeLessThanOrEqual(400);
      expect(seen.old, 'the step has old rows').toBeGreaterThan(0);
      expect(seen.rings, 'a ring leaves when it ends').toBeGreaterThan(0);
      expect(seen.rings, 'a ring leaves when it ends').toBeLessThanOrEqual(3);
      expect(seen.gone).toBe(0);
    });

/** Play the step after position `at` to a moment where the row shows its old value, and pause. */
async function pauseWithOldRow(page: Page, at: number): Promise<void> {
  await page.evaluate(
    async ([position, id]) => {
      const el = document.querySelector('sd-player') as unknown as Host;
      el.seek(position);
      void el.play();
      const whole = () => {
        const old = el.querySelector(`[data-id="old:${id}"]`);
        return old !== null && getComputedStyle(old).opacity === '1';
      };
      while (!whole()) await new Promise(requestAnimationFrame);
      el.pause();
    },
    [at, ROW] as const,
  );
}

for (const reducedMotion of ['no-preference', 'reduce'] as const)
  test(`in the middle of a step a screen reader finds a row once (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await open(page, B1);
    await pauseWithOldRow(page, 3);
    // The page shows the old row, and has the new one under it.
    await expect(page.locator(`.ls-scene [data-id$="${ROW}"]`)).toHaveCount(2);
    const session = await page.context().newCDPSession(page);
    const { nodes } = await session.send('Accessibility.getFullAXTree');
    const names = nodes
      .filter((n) => !n.ignored)
      .map((n) => String(n.name?.value ?? ''))
      .filter((n) => n.startsWith('p-1, '));
    expect(names).toHaveLength(1);
    expect(names[0]).toContain('status captured');
  });

for (const reducedMotion of ['no-preference', 'reduce'] as const)
  test(`the end of a step, a seek and a step back give one frame (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await open(page, B1);
    const same = await page.evaluate(async (id) => {
      const el = document.querySelector('sd-player') as unknown as Host;
      const copy = () => (el.querySelector('.ls-scene') as Element).cloneNode(true);
      const frame = () => new Promise(requestAnimationFrame);
      /** The next moment when the old row has left, or has not come yet. */
      const old = async (there: boolean) => {
        while ((el.querySelector(`[data-id="old:${id}"]`) !== null) !== there) await frame();
      };
      const still = [3, 4].map((p) => {
        el.seek(p);
        return copy();
      });
      const is = (n: 0 | 1) => copy().isEqualNode(still[n] as Node);
      el.seek(3);
      // The old row leaves in the step, and a pause and a change of speed do not bring it back.
      void el.step();
      await old(true);
      await old(false);
      el.pause();
      el.player.setSpeed(2);
      await frame();
      await frame();
      const back = el.querySelector(`[data-id="old:${id}"]`) !== null;
      const step = el.player.status;
      // A step back from there, then a seek forward.
      el.seek(3);
      const before = is(0);
      void el.step();
      await old(true);
      await old(false);
      el.seek(4);
      const forward = is(1);
      // The step again, to its end, with the row drawn once more.
      el.seek(3);
      void el.step();
      await old(true);
      while (el.player.status === 'playing') await frame();
      await frame();
      return { back, step, before, forward, end: is(1) };
    }, ROW);
    expect(same).toEqual({ back: false, step: 'paused', before: true, forward: true, end: true });
  });

test('a change of width in a step brings back nothing that has left', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await open(page, B1);
  const ids = () =>
    page.evaluate(async () => {
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
      return [...document.querySelectorAll('.ls-scene [data-id]')].map((e) =>
        e.getAttribute('data-id'),
      );
    });
  await page.evaluate(async (id) => {
    const el = document.querySelector('sd-player') as unknown as Host;
    el.seek(3);
    void el.step();
    // Pause after the old row has left, before the end of the step.
    for (const there of [true, false])
      while ((el.querySelector(`[data-id="old:${id}"]`) !== null) !== there)
        await new Promise(requestAnimationFrame);
    el.pause();
  }, ROW);
  const before = await ids();
  await page.setViewportSize({ width: 800, height: 900 });
  expect(await ids()).toEqual(before);
  // The step ends on the frame of a seek at the new width.
  const same = await page.evaluate(async () => {
    const el = document.querySelector('sd-player') as unknown as Host;
    const copy = () => (el.querySelector('.ls-scene') as Element).cloneNode(true);
    void el.step();
    while (el.player.status === 'playing') await new Promise(requestAnimationFrame);
    const [at, end] = [el.player.position, copy()];
    el.seek(0);
    el.seek(at);
    return end.isEqualNode(copy());
  });
  expect(same).toBe(true);
});

test('in compare mode the old rows leave on each side, and each side ends on its frame', async ({
  page,
}) => {
  await open(page, B1);
  await setCompare(page);
  const seen = await page.evaluate(async () => {
    const el = document.querySelector('sd-player') as unknown as Host;
    const scenes = () => [...el.querySelectorAll('.ls-scene')];
    const frame = () => new Promise(requestAnimationFrame);
    const old = () => scenes().map((s) => s.querySelectorAll('[data-id^="old:row:"]').length);
    // Each side changes the row of the payment in step 3.
    el.seek(3);
    await frame();
    const still = scenes().map((s) => s.cloneNode(true));
    el.seek(2);
    await frame();
    void el.step();
    const most = [0, 0];
    let last = most;
    while (el.player.status === 'playing') {
      last = old();
      last.forEach((n, i) => (most[i] = Math.max(most[i] ?? 0, n)));
      await frame();
    }
    // Side B can end its step after side A.
    while (el.getAnimations({ subtree: true }).some((a) => a.playState === 'running'))
      await frame();
    await frame();
    return {
      most,
      last: last[0],
      same: scenes().map((s, i) => s.isEqualNode(still[i] as Node)),
    };
  });
  for (const n of seen.most) expect(n, 'the side has an old row').toBeGreaterThan(0);
  expect(seen.last, 'it left before the end of the step').toBe(0);
  expect(seen.same).toEqual([true, true]);
});
