// A state shows at its event (P1-144, P1-22). The outline and the name of a node, a check of the
// invariant bar and the screen of the phone each change when their event occurs in the step, and not
// at its start. In reduced motion the end of the step shows at once.
import type { Page } from '@playwright/test';
import type { SdPlayerElement } from '@sda/player/element';
import { expect, test } from '../support/fixtures.ts';

const C4 = 'c4-caching-what-must-never-be-cached/';
const D4 = 'd4-inbox-idempotent-consumer/';

type Host = SdPlayerElement & HTMLElement;

async function open(page: Page, lesson: string, reduce = false): Promise<void> {
  await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await page.goto(`/en/lessons/${lesson}`);
  await page.locator('[data-player-mount][data-state="ready"]').first().waitFor();
}

/**
 * Play the step `index` (from 1) and pause at the event `seq` of the kinds `kind`, counted from the
 * end, `by` ms after it. The step has a clock, so the pause is at the same place on each machine.
 */
async function pauseAt(page: Page, index: number, kind: string, by: number): Promise<void> {
  await page.evaluate(
    async ([at, name, ms]) => {
      const el = document.querySelector('sd-player') as unknown as Host;
      const { player } = el;
      player.hold = null;
      el.seek(at - 1);
      const event = player
        .timelineAt(at - 1)
        ?.steps[at - 1]?.intents.findLast((i) => new RegExp(name).test(`${i.kind} ${i.target}`));
      if (!event) throw new Error('no such event');
      el.addEventListener(
        'sd-step-start',
        () => {
          player.at(event.start + ms, () => {
            el.pause();
          });
        },
        { once: true },
      );
      void el.step();
      while (player.status === 'playing') await new Promise(requestAnimationFrame);
      if (player.position !== at - 1) throw new Error('the step has ended');
    },
    [index, kind, by] as const,
  );
}

/** Start the step `index` (from 1), and pause in the same task. */
const pauseAtStart = (page: Page, index: number) =>
  page.evaluate((at) => {
    const el = document.querySelector('sd-player') as unknown as Host;
    el.player.hold = null;
    el.seek(at - 1);
    void el.step();
    el.pause();
    if (el.player.position !== at - 1) throw new Error('the step has ended');
  }, index);

const resume = (page: Page) =>
  page.evaluate(async () => {
    const el = document.querySelector('sd-player') as unknown as Host;
    await el.step();
  });

/** What a screen reader gets of the scene: each name and each text. */
async function read(page: Page): Promise<string[]> {
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');
  await session.detach();
  return nodes.filter((n) => !n.ignored).map((n) => String(n.name?.value ?? ''));
}

const box = (page: Page, id: string) => page.locator(`.ls-scene [data-id="node:${id}"]`);
const dash = (page: Page, id: string) =>
  box(page, id)
    .locator('.ls-node__box')
    .evaluate((el) => getComputedStyle(el).strokeDasharray);

for (const [name, lesson, step, node, word, role] of [
  ['D4 step 11', D4, 11, 'wallet', 'crashed', 'failed'],
  ['C4 step 14', C4, 14, 'app', 'unknown', 'unknown'],
] as const)
  test(`${name}: the box gets its border and its name when its state changes`, async ({ page }) => {
    await open(page, lesson);
    await pauseAt(page, step, `^chip node:${node}`, -60);
    const own = new RegExp(`state: ${word}`);
    await expect(box(page, node)).not.toHaveClass(new RegExp(`ls-role--${role}`));
    const before = await dash(page, node);
    // The word is in the scene already, with no opacity. A screen reader does not get it yet.
    const early = await read(page);
    expect(early.filter((n) => own.test(n))).toEqual([]);
    expect(early).not.toContain(word.toUpperCase());

    await pauseAt(page, step, `^chip node:${node}`, 60);
    await expect(box(page, node)).toHaveClass(new RegExp(`ls-role--${role}`));
    const names = await read(page);
    expect(names.filter((n) => own.test(n))).toHaveLength(1);
    const after = await dash(page, node);
    if (role === 'unknown') expect(after).not.toBe(before);

    await resume(page);
    await expect(box(page, node)).toHaveClass(new RegExp(`ls-role--${role}`));
    expect((await read(page)).filter((n) => own.test(n))).toHaveLength(1);
    await page.evaluate((at) => {
      (document.querySelector('sd-player') as unknown as Host).seek(at - 1);
    }, step);
    await expect(box(page, node)).not.toHaveClass(new RegExp(`ls-role--${role}`));
  });

test('C4 step 13: the number of the check changes at its event, before the line gets longer', async ({
  page,
}) => {
  await open(page, C4);
  await pauseAt(page, 13, '^invariant', -60);
  const before = await page.locator('.ls-inv-bar').innerText();
  await pauseAt(page, 13, '^invariant', 60);
  const at = await page.locator('.ls-inv-bar').innerText();
  expect(at).not.toBe(before);
  expect(at).toContain('Violated');
  // Later in the step the ledger says IN LINE, and the check stays.
  await pauseAt(page, 13, '^chip node:ledger', 60);
  expect(await page.locator('.ls-inv-bar').innerText()).toBe(at);
  await resume(page);
  expect(await page.locator('.ls-inv-bar').innerText()).toBe(at);
});

test('C4 step 14: the phone says that it checks the payment at the timeout of the app', async ({
  page,
}) => {
  await open(page, C4);
  const phone = page.locator('.app-view[data-on]');
  const live = page.locator('[data-app-live]');
  await pauseAt(page, 14, '^timeout', -60);
  await expect(phone).not.toContainText('Checking your payment');
  await expect(live).not.toContainText('Checking your payment');
  await pauseAt(page, 14, '^timeout', 60);
  await expect(phone).toContainText('Checking your payment');
  await expect(live).toContainText('Checking your payment');
});

test('reduced motion: the box, the check and the phone have the end of the step at once', async ({
  page,
}) => {
  await open(page, C4, true);
  await pauseAtStart(page, 14);
  await expect(box(page, 'app')).toHaveClass(/ls-role--unknown/);
  await expect(page.locator('.app-view[data-on]')).toContainText('Checking your payment');
  await open(page, C4, true);
  await pauseAtStart(page, 13);
  await expect(page.locator('.ls-inv-bar')).toContainText('Violated');
});
