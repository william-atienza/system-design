// The motion accents in a real browser (P1-148), on the B1 page and in the hero of the home page: dashes flow on a rail only while
// its packet travels and the transport plays; paused or at rest no animation runs (MOT-7a); a new
// row rises; reduced motion shows the same facts with static chevrons (MOT-24). Only transform and
// opacity move, no element has a style attribute, and the scene stays under 400 elements.
import type { Page } from '@playwright/test';
import type { SdPlayerElement } from '@sda/player/element';
import { expect, test } from '../support/fixtures.ts';

const B1 = '/en/lessons/b1-idempotency-keys/';

type Host = SdPlayerElement & HTMLElement;

async function open(page: Page): Promise<void> {
  await page.goto(B1);
  await page.locator('[data-player-mount][data-state="ready"]').first().waitFor();
}

interface Sample {
  /** The rails whose dashes show now, and those whose packet travels now. */
  readonly flowing: string[];
  readonly travelling: number;
  readonly rings: number;
  readonly rising: number;
  readonly animating: number;
  readonly elements: number;
  readonly styled: number;
  readonly properties: string[];
  readonly chevrons: number;
}

/** Play the step after position `at` and read the scene on every frame. */
async function samples(page: Page, at: number): Promise<Sample[]> {
  return page.evaluate(async (position) => {
    const el = document.querySelector('sd-player') as unknown as Host;
    el.seek(position);
    const out: Sample[] = [];
    void el.step();
    // `step` plays one step, then pauses.
    while (el.player.status === 'playing') {
      await new Promise(requestAnimationFrame);
      const active = el
        .getAnimations({ subtree: true })
        .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().progress !== null)
        .map((a) => a.effect as KeyframeEffect)
        .filter((e) => {
          const t = e.getComputedTiming();
          const now = Number(t.localTime);
          return now >= Number(t.delay) && now < Number(t.endTime) && e.target;
        });
      const has = (e: KeyframeEffect, name: string) => e.target?.classList.contains(name) === true;
      const moves = (e: KeyframeEffect) => e.getKeyframes().some((k) => 'transform' in k);
      const scene = el.querySelector('.ls-scene');
      out.push({
        flowing: active
          .filter((e) => has(e, 'ls-flow'))
          .map((e) => e.target?.closest('.ls-edge')?.getAttribute('data-id') ?? ''),
        travelling: active.filter((e) => has(e, 'ls-packet') && moves(e)).length,
        rings: active.filter((e) => has(e, 'ls-ring')).length,
        rising: active.filter((e) => has(e, 'ls-row') && moves(e)).length,
        animating: new Set(active.filter((e) => scene?.contains(e.target)).map((e) => e.target))
          .size,
        elements: scene?.querySelectorAll('*').length ?? 0,
        styled: scene?.querySelectorAll('[style]').length ?? 0,
        properties: active
          .filter((e) => scene?.contains(e.target))
          .flatMap((e) => e.getKeyframes().flatMap((k) => Object.keys(k))),
        chevrons: [...el.querySelectorAll('.ls-edge__chevrons')].filter(
          (c) => c.getClientRects().length > 0,
        ).length,
      });
    }
    return out;
  }, at);
}

test('dashes flow only on a rail whose packet travels, and every accent plays', async ({
  page,
}) => {
  await open(page);
  // Step 3 of the page: two requests, a row, two postings, two replies and a lost reply.
  const seen = await samples(page, 3);
  const flowing = seen.filter((s) => s.flowing.length > 0);
  expect(flowing.length).toBeGreaterThan(5);
  for (const s of flowing) {
    expect(s.travelling).toBeGreaterThan(0);
    expect(s.flowing.length).toBe(1);
  }
  expect(seen.some((s) => s.travelling === 0 && s.flowing.length === 0)).toBe(true);
  expect(seen.some((s) => s.rings > 0)).toBe(true);
  expect(seen.some((s) => s.rising > 0)).toBe(true);
  for (const s of seen) {
    expect(s.animating).toBeLessThanOrEqual(12);
    expect(s.elements).toBeLessThanOrEqual(400);
    expect(s.styled).toBe(0);
    expect(s.chevrons, 'no chevrons in full motion').toBe(0);
  }
  const allowed = ['transform', 'opacity', 'offset', 'computedOffset', 'easing', 'composite'];
  expect(
    [...new Set(seen.flatMap((s) => s.properties))].filter((k) => !allowed.includes(k)),
  ).toEqual([]);
});

test('paused in the middle of a travel, and at rest after a step, no animation runs', async ({
  page,
}) => {
  await open(page);
  const paused = await page.evaluate(async () => {
    const el = document.querySelector('sd-player') as unknown as Host;
    el.seek(5);
    void el.play();
    const shown = () =>
      document
        .getAnimations()
        .some(
          (a) =>
            (a.effect as KeyframeEffect | null)?.target?.classList.contains('ls-flow') === true &&
            a.effect?.getComputedTiming().progress !== null,
        );
    while (!shown()) await new Promise(requestAnimationFrame);
    el.pause();
    // The card's and the route's own changes of this step end first.
    await new Promise((resolve) => setTimeout(resolve, 700));
    return {
      running: document.getAnimations().filter((a) => a.playState === 'running').length,
      held: document.getAnimations().filter((a) => a.playState === 'paused').length,
      dashes: el.querySelectorAll('.ls-flow').length,
    };
  });
  expect(paused.running).toBe(0);
  expect(paused.held).toBeGreaterThan(0);
  expect(paused.dashes).toBeGreaterThan(0);

  await samples(page, 3);
  await page.waitForTimeout(700);
  const rest = await page.evaluate(() => ({
    // The scene camera holds its view with an animation that has ended (P1-147).
    animations: document
      .getAnimations()
      .filter(
        (a) =>
          a.playState !== 'finished' ||
          !(a.effect as KeyframeEffect | null)?.target?.matches('.ls-scene'),
      ).length,
    left: document.querySelectorAll('.ls-flow, .ls-ring, .ls-scene [clip-path], .ls-scene clipPath')
      .length,
    badges: [...document.querySelectorAll('.ls-latency__text')].map((t) => t.textContent),
  }));
  expect(rest.animations).toBe(0);
  expect(rest.left).toBe(0);
  expect(rest.badges).toEqual(['5 ms', '5 ms', '30 ms', '30 ms']);
});

test('resume carries on: a packet that has gone does not come back', async ({ page }) => {
  await open(page);
  const shown = await page.evaluate(async () => {
    const el = document.querySelector('sd-player') as unknown as Host;
    el.seek(3);
    void el.play();
    const first = () => el.querySelector('[data-id="packet:m1"]');
    const gone = () => {
      const p = first();
      return p !== null && getComputedStyle(p).opacity === '0';
    };
    // It fades in first.
    while (gone() || first() === null) await new Promise(requestAnimationFrame);
    while (!gone()) await new Promise(requestAnimationFrame);
    el.pause();
    void el.play();
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const p = first();
    const opacity = p === null ? '0' : getComputedStyle(p).opacity;
    el.pause();
    return opacity;
  });
  expect(shown).toBe('0');
});

test('compare mode has the badges on both sides and no accent moves', async ({ page }) => {
  await open(page);
  await page.locator('[data-compare-toggle]:not([disabled])').first().waitFor();
  const seen = await page.evaluate(async () => {
    const el = document.querySelector('sd-player') as unknown as Host & {
      compare: { toggle(on: boolean): boolean };
    };
    const on = el.compare.toggle(true);
    /** Play step 3, and count the most elements that the accents have in the scenes at once. */
    const play = async () => {
      el.seek(3);
      void el.step();
      let most = 0;
      while (el.player.status === 'playing') {
        await new Promise(requestAnimationFrame);
        const made = el.querySelectorAll('.ls-flow, .ls-ring, .ls-scene clipPath').length;
        most = Math.max(most, made);
      }
      return most;
    };
    const most = await play();
    // The two sides play at their own pace: a seek puts both at the same place.
    el.seek(5);
    await new Promise(requestAnimationFrame);
    const badges = [...el.querySelectorAll('.ls-scene')].map(
      (s) => s.querySelectorAll('.ls-latency__text').length,
    );
    el.compare.toggle(false);
    const after = await play();
    return { on, most, badges, after };
  });
  expect(seen.on).toBe(true);
  expect(seen.most).toBe(0);
  expect(seen.badges).toHaveLength(2);
  for (const n of seen.badges) expect(n).toBeGreaterThan(0);
  expect(seen.after, 'one scene again: the accents are back').toBeGreaterThan(0);
});

test('reduced motion: nothing moves, the lit rail has its chevrons, and the badges say the same', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const seen = await samples(page, 3);
  for (const s of seen) {
    expect(s.flowing).toEqual([]);
    expect(s.rings).toBe(0);
    expect(s.rising).toBe(0);
    expect(s.properties).not.toContain('transform');
  }
  expect(seen.at(-1)?.chevrons).toBeGreaterThan(0);
  await expect(page.locator('.ls-latency__text')).toHaveText(['5 ms', '5 ms', '30 ms', '30 ms']);
});

test('the hero of the home page has the accents, and Pause stops them', async ({ page }) => {
  await page.goto('/en/');
  const pause = page.locator('[data-hero-toggle]');
  await expect(pause).toBeVisible();
  const count = (selector: string) => page.locator(`.hero-view ${selector}`).count();
  await expect.poll(() => count('.ls-flow'), { intervals: [30] }).toBeGreaterThan(0);
  await pause.click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .querySelector('sd-player')
            ?.getAnimations({ subtree: true })
            .filter((a) => a.playState === 'running').length,
      ),
    )
    .toBe(0);
  expect(await count('.ls-flow'), 'the dashes hold their place').toBeGreaterThan(0);
  await pause.click();
  await expect.poll(() => count('.ls-ring'), { intervals: [30] }).toBeGreaterThan(0);
  await expect.poll(() => count('.ls-latency__text')).toBeGreaterThan(0);
});
