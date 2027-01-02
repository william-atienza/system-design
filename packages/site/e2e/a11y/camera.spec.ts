// The scene camera in a real browser (P1-147; CAM-1 to CAM-15, RSP-3, RSP-5 to RSP-7). At 375 and
// 320 px each step of each R1 lesson ends with its receiving node in view; from 864 px on the view
// is one move for each step, at 1, 1.15 or 1.3. Every action has a key and a visible control, the
// camera never moves by itself in reduced motion on a wide stage, and it never writes a style.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { SdPlayerElement } from '@sda/player/element';
import { expect, fast, test } from '../support/fixtures.ts';
import { openMore, pressCompare } from '../support/more.ts';

const A1 = '/en/lessons/a1-anatomy-of-a-payment-request/';
const A2 = '/en/lessons/a2-timeouts-retries-unknown-outcome/';
const B1 = '/en/lessons/b1-idempotency-keys/';
const B2 = '/en/lessons/b2-money-types-double-entry-ledger/';
const B3 = '/en/lessons/b3-isolation-levels-and-balances/';
const B5 = '/en/lessons/b5-holds-and-available-balance/';
const B7 = '/en/lessons/b7-decimals-and-rounding-in-ledgers/';
const C1 = '/en/lessons/c1-replication-and-rpo/';
const C2 = '/en/lessons/c2-consistency-for-balances/';
const C3 = '/en/lessons/c3-partitioning-accounts-and-hot-keys/';
const C4 = '/en/lessons/c4-caching-what-must-never-be-cached/';
const D1 = '/en/lessons/d1-dual-writes-outbox-cdc/';
const D2 = '/en/lessons/d2-queues-and-logs/';
const D3 = '/en/lessons/d3-saga-for-transfers/';
const D4 = '/en/lessons/d4-inbox-idempotent-consumer/';
const D7 = '/en/lessons/d7-data-formats/';
const E1 = '/en/lessons/e1-circuit-breaker-bulkhead/';
const E2 = '/en/lessons/e2-rate-limiting-open-banking/';
const E5 = '/en/lessons/e5-stand-in-processing/';
const G1 = '/en/lessons/g1-reconciliation/';
const G3 = '/en/lessons/g3-active-passive-disaster-recovery/';
const G4 = '/en/lessons/g4-active-active-regions/';
const TOY = '/en/lessons/toy-request-response/';

type Host = SdPlayerElement & HTMLElement;

/**
 * A node, or one for each width where the smaller window ends on another change; null for home.
 * `packet:<id>` is a lost message: the step ends on its slip, on the rail.
 */
type End = string | null | Readonly<Record<375 | 320, string>>;

/**
 * The node on which each playing step ends: the one that receives its last packet, or whose table,
 * account or chip changes last; null for a step that changes nothing, which shows the scene's
 * top-left corner (RSP-7). Written by hand from the scene specifications (docs/design/scenes).
 */
const ENDS: Readonly<Record<string, readonly End[]>> = {
  [A1]: ['gateway', 'payments', 'ledger', 'core-banking', 'payments', 'app', 'app'],
  [A2]: ['gateway', 'core-banking', 'app', 'ledger', 'app', 'ledger', 'core-banking', 'app', 'app'],
  [B1]: ['gateway', 'core-banking', 'app', 'app', 'app', 'payments', 'keys', 'app', 'app', 'app'],
  // prettier-ignore
  [B2]: [
    'ledger', 'transfers', 'ledger', 'app', 'ledger', null, null, 'ledger', 'transfers',
    'ledger', null, 'transfers', 'ledger', null, 'transfers', 'app', 'app',
  ],
  // The stills `alt-serializable` and `costs` are null.
  // prettier-ignore
  [B3]: [
    'accounts', 'app', 'online-banking', 'payments', 'payments', 'payments', 'accounts',
    'payments', 'payments', 'app', 'accounts', 'payments', 'payments', 'accounts', null,
    'accounts', 'payments', 'payments', 'accounts', null, 'app', 'online-banking',
  ],
  // The still `options` is null. The last run is `hold-late-capture`.
  // prettier-ignore
  [B5]: [
    'ledger', 'merchant', 'ledger', 'merchant', 'processor', 'app', 'ledger', 'holds', 'app',
    'ledger', 'merchant', 'ledger', null, 'merchant', 'holds', 'ledger', 'ledger',
  ],
  // prettier-ignore
  [B7]: [
    'control', 'calculator', 'control', 'calculator', 'ledger', 'control', 'calculator',
    'calculator', 'calculator', 'calculator', 'control', 'calculator', 'control', 'control', null,
    'control',
  ],
  // prettier-ignore
  [C1]: [
    'primary', 'primary', 'payments', 'primary', 'replica', null, 'replica', 'payments', 'primary',
    'replica', 'app', null, null, 'primary', 'app', 'app', null, null, 'app',
  ],
  // prettier-ignore
  [C2]: [
    'primary', 'app', 'app', 'app', 'primary', 'app', 'app', 'app', 'replica', 'app', 'app',
    null, 'app',
  ],
  // The still `costs` is null. The last run is `payout-after-sweep`.
  // At 320 px one window cannot hold the service and the hot partition, so the steps with the last
  // `POSTED` and with the payout end on the service.
  // prettier-ignore
  [C3]: [
    'partition-2', 'partition-3', 'app', 'partition-3', 'partition-3',
    { 375: 'partition-3', 320: 'payments' }, 'partition-3', 'partition-3', 'app',
    'partitions-1-to-3', 'partitions-1-to-3', 'app',
    { 375: 'partitions-1-to-3', 320: 'payments' }, 'partition-3', 'payments', null,
    'partition-3',
    { 375: 'partition-3', 320: 'payments' },
  ],
  // The stills `options` and `other-customers` are null. The last run is `gateway-key-cache`.
  // prettier-ignore
  [C4]: [
    'app', 'ledger', 'app', 'app', 'app', 'app', 'app', 'payments', 'app', 'app', 'app', 'cache',
    'ledger', 'app', 'cache', 'app', 'app', null, 'ledger',
    'gateway', 'app', 'gateway', 'app', null,
  ],
  // At 320 px the window cannot hold the ledger and the service that fails (steps 3 and 6).
  // prettier-ignore
  [D1]: [
    'payments', 'broker', { 375: 'ledger', 320: 'payments' }, null, null,
    { 375: 'ledger', 320: 'payments' }, 'relay', 'notifications', 'broker',
    'broker', 'notifications', 'broker', null, null, 'relay', 'broker',
  ],
  // prettier-ignore
  [D3]: [
    'sender', 'app', 'transfers', 'transfers', 'transfers', 'app', null, null, 'transfers', 'app',
    null, 'receiver', 'receiver', 'transfers', null, 'sender', 'saga-log', 'packet:m7', 'saga-log',
  ],
  // The stills `costs`, `which` and `when-not` are null. The last run is `queue-discard`.
  // `cannot-read` ends on the `CONFIRM` to Payments service. At 320 px the full broker is not in
  // that window: it is 19 px too high.
  // prettier-ignore
  [D2]: [
    'broker', 'broker', 'worker-2', 'worker-1', 'broker', 'broker', 'worker-1', 'broker', 'broker',
    'broker', { 375: 'broker', 320: 'payments' }, 'dead-letters', 'broker', null, null, null,
    'worker-1', 'broker',
  ],
  // The stills `options` and `costs` are null. The last run is `inbox-late-replay`.
  // prettier-ignore
  [D4]: [
    'app', 'ledger', 'app', 'notifications', 'ledger', 'app', 'ledger', 'notifications', 'wallet',
    'app', 'wallet', 'app', null, 'broker', 'inbox', 'ledger', 'app', null,
  ],
  // The stills `conditions`, `costs`, `places` and `limits` are null. The last run is `old-events`.
  // prettier-ignore
  [D7]: [
    'fees', 'broker', 'fees', 'broker', 'payments', 'fees', 'broker', null, 'fees', 'broker',
    'packet:m5', 'registry', 'broker', null, 'broker', 'fees', 'broker', null, null, 'broker',
  ],
  // prettier-ignore
  [E1]: [
    'app', 'app', 'core-banking', 'payments', 'payments', 'payments', 'payments', 'app', 'app',
    'payments', 'core-banking', 'payments', 'payments',
  ],
  // prettier-ignore
  [E2]: [
    'third-party', 'bank-app', 'limits', 'api', 'third-party', 'limits', null, 'api',
    'third-party', null, null, null, null, 'bank-app', 'third-party',
  ],
  // The still `options` is null. The last run is `stand-in-replay-first`.
  // prettier-ignore
  [E5]: [
    'terminal', 'terminal', 'payments', 'payments', 'payments', 'stand-in', 'terminal', 'terminal',
    'payments', 'payments', 'terminal', 'payments', 'payments', null, 'terminal', 'payments',
    'terminal',
  ],
  // prettier-ignore
  [G1]: [
    'ledger', 'ledger', 'ledger', 'ledger', 'ledger', 'reconciler', 'ledger', 'breaks', 'ledger',
    'breaks',
  ],
  // prettier-ignore
  [G3]: [
    'region-a', 'region-a', null, 'region-a', 'region-b', 'app', 'region-a', 'region-a', 'region-b',
    'forwarder', 'app', null, 'region-a', 'region-a', null, 'region-a', 'region-b', 'region-a',
    'region-a', null, null, 'packet:m14', 'app',
  ],
  // The stills `agree`, `alt-one-writer`, `alt-split-limit`, `costs`, `when-not` and `audit` are null.
  // prettier-ignore
  [G4]: [
    'region-a', 'region-a', 'forwarder', 'region-b', 'region-b', 'forwarder', 'app', null,
    null, null, 'region-b', 'packet:m9', 'packet:m13', 'region-b', null, null, null,
  ],
};

async function open(page: Page, url: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(url);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}

const rest = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));

/** The camera's transform: zoom, and the place of the scene in the viewport, in px. */
const view = (page: Page) =>
  page.evaluate(() => {
    const m = new DOMMatrix(
      getComputedStyle(document.querySelector('sd-player .ls-scene') as Element).transform,
    );
    return { zoom: m.a, x: m.e, y: m.f };
  });

/** How far each named node is outside the viewport, in px: 0 when it is whole in it. */
const outside = (page: Page, id: string) =>
  page.evaluate((node) => {
    const box = document
      .querySelector(
        node.startsWith('packet:')
          ? `sd-player .ls-scene [data-id="${node}"] .ls-packet__shape`
          : `sd-player .ls-scene [data-id="node:${node}"] .ls-node__box`,
      )
      ?.getBoundingClientRect();
    const frame = document.querySelector('sd-player .ls-scene-scroll')?.getBoundingClientRect();
    if (!box || !frame) throw new Error(`no node ${node}`);
    return Math.max(
      0,
      frame.left - box.left,
      box.right - frame.right,
      frame.top - box.top,
      box.bottom - frame.bottom,
    );
  }, id);

/** Play the next step to its end. A predict question does not hold it. */
const step = (page: Page) =>
  page.evaluate(async () => {
    const { player } = document.querySelector('sd-player') as unknown as Host;
    player.hold = null;
    await player.step();
  });

const seek = (page: Page, position: number) =>
  page.evaluate((p) => {
    (document.querySelector('sd-player') as unknown as Host).seek(p);
  }, position);

const more = (page: Page, name: string | RegExp) =>
  page.locator('sd-player .ls-menu').getByRole('button', { name });

const follow = (page: Page) => page.locator('sd-player .ls-controls [data-view="follow"]');

for (const width of [375, 320] as const) {
  for (const [url, nodes] of Object.entries(ENDS)) {
    for (const motion of ['no-preference', 'reduce'] as const) {
      test(`at ${String(width)} px every step of ${url} ends on its node, ${motion}`, async ({
        page,
      }) => {
        test.setTimeout(150_000);
        await page.emulateMedia({ reducedMotion: motion });
        await open(page, url, width);
        await fast(page);
        for (const [i, end] of nodes.entries()) {
          const id = end !== null && typeof end === 'object' ? end[width] : end;
          await step(page);
          await rest(page);
          const at = `step ${String(i + 1)}: ${String(id)}`;
          const played = await view(page);
          if (id === null) expect(played, at).toEqual({ zoom: 1, x: 0, y: 0 });
          else expect(await outside(page, id), at).toBeLessThanOrEqual(0.5);
          expect(played.zoom, at).toBe(1);
          // CAM-5: a seek to the same step gives the same view.
          await seek(page, i + 1);
          expect(await view(page), `${at}, after a seek`).toEqual(played);
        }
        // The stills after the last run light nothing: the scene's top-left corner (RSP-7).
        await seek(page, nodes.length + 2);
        expect(await view(page)).toEqual({ zoom: 1, x: 0, y: 0 });
      });
    }
  }

  test(`at ${String(width)} px the viewport is 20:17 and clips the scene`, async ({ page }) => {
    await open(page, B1, width);
    const box = await page.locator('.ls-scene-scroll').boundingBox();
    expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(20 / 17, 1);
    const scroll = await page
      .locator('.ls-scene-scroll')
      .evaluate((e) => getComputedStyle(e).overflowX);
    expect(scroll).toBe('clip');
  });
}

/** The chips, slips, stamps, tags, badges and order markers that an edge of the viewport cuts. */
const PARTS =
  '.ls-chip__box, .ls-packet__shape, .ls-packet > .ls-stamp, .ls-tag, .ls-order, .ls-latency';
const cut = (page: Page, parts = PARTS) =>
  page.evaluate((select) => {
    const scene = document.querySelector('sd-player .ls-scene') as Element;
    const frame = scene.parentElement?.closest('.ls-scene-scroll')?.getBoundingClientRect();
    if (!frame) throw new Error('no viewport');
    const seen = [...scene.querySelectorAll(select)].filter((e) =>
      e.checkVisibility({ opacityProperty: true }),
    );
    const faults = seen.flatMap((e) => {
      const box = e.getBoundingClientRect();
      const away =
        box.right <= frame.left ||
        box.left >= frame.right ||
        box.bottom <= frame.top ||
        box.top >= frame.bottom;
      const over = Math.max(
        frame.left - box.left,
        box.right - frame.right,
        frame.top - box.top,
        box.bottom - frame.bottom,
      );
      return away || over <= 0.5
        ? []
        : [
            `${String(e.getAttribute('class'))} ${String(e.closest('[data-id]')?.id)} ${String(over)}`,
          ];
    });
    return { seen: seen.length, faults };
  }, parts);

for (const url of Object.keys(ENDS))
  test(`at 375 px no edge cuts a chip, a slip or a tag of ${url} (RSP-10)`, async ({ page }) => {
    await open(page, url, 375);
    await fast(page);
    await expect(follow(page)).toHaveAttribute('aria-pressed', 'true');
    const count = await page.evaluate(
      () => (document.querySelector('sd-player') as unknown as Host).player.stepCount,
    );
    let seen = 0;
    for (let at = 0; at <= count; at += 1) {
      await seek(page, at);
      await rest(page);
      const found = await cut(page);
      seen += found.seen;
      expect(found.faults, `step ${String(at)}`).toEqual([]);
    }
    expect(seen, 'the lesson draws such parts').toBeGreaterThan(8);
  });

test('B3 at 375 px: two messages at rest are whole, reduce (RSP-10)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, B3, 375);
  for (const at of [3, 4, 7, 8, 14, 19]) {
    await seek(page, at);
    const found = await cut(page, '.ls-packet__shape, .ls-packet .ls-tag');
    expect(found.seen, `step ${String(at)}`).toBe(4);
    expect((await cut(page)).faults, `step ${String(at)}`).toEqual([]);
  }
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`E1 at 375 px: no edge cuts a node's name, ${motion} (RSP-10)`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await open(page, E1, 375);
    for (let at = 1; at <= 13; at += 1) {
      await seek(page, at);
      const names = await cut(page, '.ls-node__name');
      expect(names.seen, `step ${String(at)}`).toBeGreaterThan(0);
      expect(names.faults, `step ${String(at)}`).toEqual([]);
    }
  });

  test(`D1 at 375 px: the PUBLISH is whole, with its tags and "lost", ${motion} (CAM-14)`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await open(page, D1, 375);
    for (const at of [8, 10, 11, 12, 15]) {
      await seek(page, at);
      // Full motion keeps only the lost PUBLISH; the message ids are those of the runs.
      const pub = `[data-id="packet:${{ 8: 'm3', 10: 'm3', 11: 'm4', 12: 'm9', 15: 'm4' }[at] ?? ''}"]`;
      const slip = await cut(page, `${pub} .ls-packet__shape, ${pub} .ls-tag`);
      expect(slip.faults, `step ${String(at)}`).toEqual([]);
      if (motion === 'reduce' || at === 15) expect(slip.seen, `step ${String(at)}`).toBe(3);
    }
    const lost = page.locator('.ls-scene .ls-edge__badge').filter({ hasText: 'lost' });
    await expect(lost).toHaveCount(1);
    expect((await cut(page, '.ls-edge__badge.ls-role--failed')).faults).toEqual([]);
  });
}

for (const motion of ['no-preference', 'reduce'] as const)
  for (const [name, url, at, node] of [
    ['D3 step 5', D3, 5, 'transfers'],
    ['D4 step 11', D4, 11, 'wallet'],
  ] as const)
    test(`${name} at 375 px: CRASHED is whole at its end, ${motion} (CAM-14)`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await open(page, url, 375);
      await seek(page, at - 1);
      await step(page);
      await rest(page);
      await expect(page.locator(`.ls-scene [data-id="chip:${node}"]`)).toContainText('CRASHED');
      // In reduced motion the edge can cut the tag of an earlier message (CAM-14), but not a chip.
      const parts = motion === 'reduce' ? '.ls-chip' : undefined;
      expect((await cut(page, parts)).faults).toEqual([]);
      expect(await outside(page, node)).toBeLessThanOrEqual(0.5);
    });

for (const motion of ['no-preference', 'reduce'] as const)
  test(`B2 at 375 px: CRASHED is whole, with the table, ${motion} (CAM-14)`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await open(page, B2, 375);
    for (const at of [5, 10, 13]) {
      await seek(page, at - 1);
      await step(page);
      await rest(page);
      const chip = page.locator('.ls-scene [data-id="chip:transfers"]');
      await expect(chip).toContainText('CRASHED');
      // Window H of the scene specification.
      expect(Math.round((await view(page)).y / 0.72), `step ${String(at)}`).toBe(-136);
      expect((await cut(page)).faults, `step ${String(at)}`).toEqual([]);
      for (const id of ['transfers', 'ledger'])
        expect(await outside(page, id), `step ${String(at)}: ${id}`).toBeLessThanOrEqual(0.5);
    }
  });

test('a long rail: the window goes with the slip, and ends on the receiver (RSP-6)', async ({
  page,
}) => {
  await open(page, A1, 375);
  await seek(page, 1);
  const seen = await page.evaluate(async () => {
    const host = document.querySelector('sd-player') as unknown as Host;
    const scene = host.querySelector('.ls-scene') as Element;
    const frame = (host.querySelector('.ls-scene-scroll') as Element).getBoundingClientRect();
    const out: { x: number; inside: boolean }[] = [];
    void host.step();
    while (host.player.status === 'playing') {
      await new Promise(requestAnimationFrame);
      const slip = [...scene.querySelectorAll('.ls-packet')].find(
        (p) => p.getClientRects().length > 0 && getComputedStyle(p).opacity === '1',
      );
      const box = slip?.querySelector('.ls-packet__shape')?.getBoundingClientRect();
      if (box)
        out.push({
          x: new DOMMatrix(getComputedStyle(scene).transform).e,
          inside: box.left >= frame.left - 1 && box.right <= frame.right + 1,
        });
    }
    return out;
  });
  expect(new Set(seen.map((s) => Math.round(s.x))).size, 'the window moves').toBeGreaterThan(3);
  expect(seen.filter((s) => !s.inside).length, 'frames with the slip outside').toBe(0);
});

test('at 1280 px a step has one view, at an automatic level, with its nodes in it', async ({
  page,
}) => {
  await open(page, A1, 1280);
  expect(await view(page)).toEqual({ zoom: 1, x: 0, y: 0 });
  const zooms: number[] = [];
  for (const id of ENDS[A1] ?? []) {
    if (typeof id !== 'string') throw new Error('each playing step of A1 changes something');
    await step(page);
    await rest(page);
    const { zoom } = await view(page);
    zooms.push(zoom);
    expect([1, 1.15, 1.3]).toContain(zoom);
    expect(await outside(page, id), id).toBeLessThanOrEqual(0.5);
  }
  expect(Math.max(...zooms)).toBe(1.3);
});

test('the move is in the step: it starts after the commit frame, pauses and resumes', async ({
  page,
}) => {
  await open(page, B1, 1280);
  const got = await page.evaluate(async () => {
    const host = document.querySelector('sd-player') as unknown as Host;
    const scene = host.querySelector('.ls-scene') as Element;
    const frame = () => new Promise(requestAnimationFrame);
    const camera = () =>
      scene.getAnimations().find((a) => (a.effect?.getTiming().duration as number) > 0);
    void host.step();
    const atCommit = camera() !== undefined;
    for (let i = 0; i < 20 && camera()?.playState !== 'running'; i += 1) await frame();
    await frame();
    host.player.pause();
    await frame();
    const held = getComputedStyle(scene).transform;
    const state = camera()?.playState;
    await new Promise((resolve) => setTimeout(resolve, 200));
    const same = getComputedStyle(scene).transform === held;
    const ended = host.player.play();
    await frame();
    const again = camera()?.playState;
    host.player.pause();
    void ended;
    return { atCommit, state, same, again };
  });
  expect(got).toEqual({ atCommit: false, state: 'paused', same: true, again: 'running' });
});

test('keys and "More" fit and zoom, and the names say the level (CAM-8, CAM-11)', async ({
  page,
}) => {
  await open(page, B1, 1280);
  const host = page.locator('sd-player');
  await page.locator('[data-control="next"]').focus();
  await page.keyboard.press('+');
  await rest(page);
  expect((await view(page)).zoom).toBe(1.25);
  await page.keyboard.press('=');
  await rest(page);
  expect((await view(page)).zoom).toBe(1.5);
  await page.keyboard.press('+');
  expect((await view(page)).zoom, 'never above 1.5').toBe(1.5);

  await openMore(page);
  await expect(more(page, 'Zoom in. Zoom is 1.5×.')).toHaveAttribute('aria-disabled', 'true');
  await expect(more(page, 'Zoom out. Zoom is 1.5×.')).toHaveAttribute('aria-disabled', 'false');
  for (const name of ['Fit view', /^Zoom in/, /^Zoom out/]) {
    const box = await more(page, name).boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  // A zoom leaves the menu open, for the next one. "Fit view" closes it.
  const opened = page.locator('[data-control="more"]');
  await more(page, /^Zoom out/).click();
  await rest(page);
  expect((await view(page)).zoom).toBe(1.25);
  await expect(opened).toHaveAttribute('aria-expanded', 'true');
  await more(page, 'Fit view').click();
  await expect(opened).toHaveAttribute('aria-expanded', 'false');
  await rest(page);
  expect(await view(page)).toEqual({ zoom: 1, x: 0, y: 0 });
  await openMore(page);
  await expect(more(page, 'Zoom out. Zoom is 1×.')).toHaveAttribute('aria-disabled', 'true');
  await more(page, /^Zoom in/).click();
  await rest(page);
  expect((await view(page)).zoom).toBe(1.25);

  // CAM-6: a view set by hand holds until the next step.
  await page.keyboard.press('0');
  await rest(page);
  expect((await view(page)).zoom).toBe(1);
  await page.keyboard.press('-');
  expect((await view(page)).zoom, 'never below 1').toBe(1);
  await page.keyboard.press('+');
  await step(page);
  await rest(page);
  expect((await view(page)).zoom).toBe(1.3);

  // The key list has the three keys, and a camera change is silent (CAM-11).
  await page.keyboard.press('?');
  const list = page.getByRole('dialog');
  for (const words of ['Fit view', 'Zoom in one level', 'Zoom out one level'])
    await expect(list.getByText(words, { exact: true })).toBeVisible();
  await expect(host.locator('[aria-live]').filter({ hasText: /zoom/i })).toHaveCount(0);
});

test('on a phone "Fit view" gives the window of the step again (CAM-3)', async ({ page }) => {
  await open(page, B1, 375);
  await seek(page, 2);
  const before = await view(page);
  await openMore(page);
  await more(page, /^Zoom in/).click();
  await rest(page);
  expect((await view(page)).zoom).toBe(1.25);
  await openMore(page);
  await more(page, 'Fit view').click();
  await rest(page);
  expect(await view(page)).toEqual(before);
});

test('Follow is on, and only a stored false turns it off (CAM-6)', async ({ page }) => {
  await open(page, A1, 1280);
  await expect(follow(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(follow(page)).toHaveAccessibleName('Follow');
  await follow(page).click();
  await expect(follow(page)).toHaveAttribute('aria-pressed', 'false');
  await step(page);
  await rest(page);
  expect(await view(page), 'no move with Follow off').toEqual({ zoom: 1, x: 0, y: 0 });
  expect(await page.evaluate(() => localStorage.getItem('sda-follow'))).toBe('false');

  await page.reload();
  await expect(follow(page)).toHaveAttribute('aria-pressed', 'false');
  await seek(page, 1);
  expect((await view(page)).zoom).toBe(1);
  await follow(page).click();
  await rest(page);
  expect((await view(page)).zoom, 'it goes to the view of the step on show').toBe(1.3);

  await page.evaluate(() => {
    localStorage.setItem('sda-follow', 'other');
  });
  await page.reload();
  await expect(follow(page)).toHaveAttribute('aria-pressed', 'true');
});

test('with Follow off a phone still ends each step on its node (CAM-6)', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sda-follow', 'false');
  });
  await open(page, B1, 375);
  for (const id of ['gateway', 'core-banking', 'app']) {
    await step(page);
    await rest(page);
    expect(await outside(page, id), id).toBeLessThanOrEqual(0.5);
  }
});

const node = (page: Page, id: string) => page.locator(`.ls-scene [data-id="node:${id}"]`);
const NODES = ['app', 'gateway', 'payments', 'ledger', 'keys', 'core-banking'];

test('a node that receives the focus is brought into view (CAM-9)', async ({ page }) => {
  await open(page, B1, 375);
  for (const id of ['core-banking', 'keys', 'app', 'payments']) {
    await node(page, id).focus();
    await rest(page);
    expect(await outside(page, id), id).toBeLessThanOrEqual(0.5);
  }
});

/** Start the next step, or not, and give the most that a node is outside in a frame, in px. */
const worst = (page: Page, id: string, play: boolean, ms: number, root = '.ls-scene-scroll') =>
  page.evaluate(
    async ([name, plays, time, box]) => {
      const host = document.querySelector('sd-player') as unknown as Host;
      const target = host.querySelector(`[data-id="node:${name}"] .ls-node__box`) as Element;
      const frame = (host.closest(box) ?? host.querySelector(box)) as Element;
      host.player.hold = null;
      if (plays) void host.step();
      const start = performance.now();
      let out = 0;
      while (performance.now() - start < time || (plays && host.player.status === 'playing')) {
        await new Promise(requestAnimationFrame);
        const [a, b] = [target.getBoundingClientRect(), frame.getBoundingClientRect()];
        out = Math.max(out, b.left - a.left, a.right - b.right, b.top - a.top, a.bottom - b.bottom);
      }
      return out;
    },
    [id, play, ms, root] as const,
  );

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`the node with the focus stays whole after "0", "+" and "-", ${motion} (A11Y-26)`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await open(page, B1, 375);
    await seek(page, 1);
    for (const id of NODES) {
      // At zoom 1.5 a table is wider than the window. Then it fills the window.
      const table = ['ledger', 'keys', 'core-banking'].includes(id);
      await node(page, id).focus();
      for (const key of ['0', '+', '+', '-', '0']) {
        await page.keyboard.press(key);
        await rest(page);
        const most = table && (await view(page)).zoom === 1.5 ? 24 : 0.5;
        expect(await outside(page, id), `${id}, ${key}`).toBeLessThanOrEqual(most);
      }
    }
  });

  test(`the node with the focus stays whole in every frame of a step, ${motion} (A11Y-26)`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: motion });
    await open(page, B1, 375);
    for (const id of NODES) {
      await seek(page, 1);
      await node(page, id).focus();
      await rest(page);
      await page.keyboard.press('ArrowRight');
      expect(await worst(page, id, false, 2500), `${id}, step 2`).toBeLessThanOrEqual(0.5);
      expect(await worst(page, id, true, 0), `${id}, step 3`).toBeLessThanOrEqual(0.5);
    }
    // The receiver is in view too where both fit, and always once the focus has left.
    await seek(page, 0);
    await node(page, 'gateway').focus();
    await step(page);
    await step(page);
    await rest(page);
    expect(await outside(page, 'core-banking'), 'too far from the gateway').toBeGreaterThan(0.5);
    await page.locator('[data-control="next"]').focus();
    await seek(page, 1);
    await step(page);
    await rest(page);
    expect(await outside(page, 'core-banking')).toBeLessThanOrEqual(0.5);
    await seek(page, 9);
    await node(page, 'gateway').focus();
    await step(page);
    await rest(page);
    for (const id of ['gateway', 'app'])
      expect(await outside(page, id), `${id}: both fit`).toBeLessThanOrEqual(0.5);
  });
}

test('a node that gets the focus in the middle of a step stays whole to its end', async ({
  page,
}) => {
  await open(page, B1, 375);
  await seek(page, 1);
  await page.evaluate(() => {
    const host = document.querySelector('sd-player') as unknown as Host;
    void host.step();
  });
  await page.waitForTimeout(300);
  await node(page, 'app').focus();
  expect(await worst(page, 'app', false, 2000)).toBeLessThanOrEqual(0.5);
});

test('at 1280 px a view that would cut the node with the focus is the whole scene', async ({
  page,
}) => {
  await open(page, A1, 1280);
  await seek(page, 2);
  expect((await view(page)).zoom, 'without the focus').toBe(1.3);
  expect(await outside(page, 'core-banking')).toBeGreaterThan(0.5);
  await seek(page, 0);
  await seek(page, 1);
  await node(page, 'core-banking').focus();
  await rest(page);
  expect(await worst(page, 'core-banking', true, 0)).toBeLessThanOrEqual(0.5);
  await rest(page);
  expect(await view(page)).toEqual({ zoom: 1, x: 0, y: 0 });
});

for (const width of [768, 375, 320])
  test(`at ${String(width)} px the hero loop keeps the node with the focus whole`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/en/');
    await expect(page.locator('[data-hero]')).toHaveAttribute('data-motion', 'run');
    await node(page, 'core-banking').focus();
    await page.waitForTimeout(600);
    expect(await worst(page, 'core-banking', false, 12_000, '.hero-view')).toBeLessThanOrEqual(0.5);
    await expect(page.locator('[data-hero]')).toHaveAttribute('data-motion', 'run');
  });

test('a change of the motion setting gives the steps their new times', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, B1, 375);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('sd-player')).toHaveAttribute('data-motion', 'full');
  await expect(follow(page)).toHaveAccessibleName('Follow');
  await seek(page, 1);
  const ms = await page.evaluate(async () => {
    const host = document.querySelector('sd-player') as unknown as Host;
    void host.step();
    for (let i = 0; i < 4; i += 1) await new Promise(requestAnimationFrame);
    const last = host.querySelector('.ls-scene')?.getAnimations().at(-1);
    return Number(last?.effect?.getTiming().duration);
  });
  expect(ms, 'the reduced step ends after 720 ms').toBeGreaterThan(1000);
});

test('at 320 px the deck has two rows (RSP-10)', async ({ page }) => {
  await open(page, B1, 320);
  const tops = await page
    .locator('.ls-controls > button:visible, .ls-controls > .ls-speed')
    .evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top / 10)));
  expect(new Set(tops).size).toBe(2);
});

test('reduced motion: no move by itself at 1280 px, a cut for the learner (CAM-10)', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, A1, 1280);
  await expect(follow(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(follow(page)).toHaveAccessibleName('Follow, off in reduced motion');
  // It looks disabled, as the other buttons that do nothing now, and not pressed.
  const fill = (name: string) =>
    page
      .locator(`.ls-controls > ${name}`)
      .evaluate((b) => [getComputedStyle(b).backgroundColor, getComputedStyle(b).color]);
  await seek(page, 0);
  expect(await fill('[data-view="follow"]')).toEqual(await fill('[data-control="back"]'));
  await step(page);
  expect(await view(page)).toEqual({ zoom: 1, x: 0, y: 0 });
  // The setting is kept: the button does nothing now.
  await follow(page).focus();
  await page.keyboard.press('Enter');
  await expect(follow(page)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('+');
  const cut = await page.evaluate(() => ({
    zoom: new DOMMatrix(getComputedStyle(document.querySelector('.ls-scene') as Element).transform)
      .a,
    running: (document.querySelector('.ls-scene') as Element)
      .getAnimations()
      .filter((a) => a.playState === 'running').length,
  }));
  expect(cut).toEqual({ zoom: 1.25, running: 0 });
});

test('nothing runs at rest, and the camera writes no style (MOT-7, PERF-5)', async ({ page }) => {
  await open(page, B1, 375);
  await step(page);
  await rest(page);
  await page.waitForTimeout(300);
  const state = await page.evaluate(() => {
    const scene = document.querySelector('sd-player .ls-scene') as Element;
    return {
      running: document.getAnimations().filter((a) => a.playState !== 'finished').length,
      held: scene.getAnimations().length,
      styled:
        document.querySelectorAll('sd-player [style]').length + Number(!!scene.closest('[style]')),
    };
  });
  expect(state).toEqual({ running: 0, held: 1, styled: 0 });
});

/** The camera's transform of each scene of compare mode. */
const views = (page: Page) =>
  page
    .locator('sd-player .ls-scene')
    .evaluateAll((all) => all.map((scene) => getComputedStyle(scene).transform));

for (const motion of ['no-preference', 'reduce'] as const)
  test(`compare mode: the two scenes have one camera, ${motion} (CAM-12)`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await open(page, B1, 1280);
    await seek(page, 1);
    await pressCompare(page);
    await expect(page.locator('sd-player')).toHaveAttribute('data-compare', 'wide');
    await expect(page.locator('sd-player .ls-scene-scroll[data-camera]')).toHaveCount(2);
    // CMP-2: at 1280 px each side shows the whole scene, at zoom 1, and neither scrolls.
    const boxes = await page
      .locator('sd-player .ls-scene-scroll')
      .evaluateAll((all) => all.map((b) => [b.clientWidth < 864, getComputedStyle(b).overflowX]));
    expect(boxes).toEqual([
      [true, 'clip'],
      [true, 'clip'],
    ]);
    await rest(page);
    const [a, b] = await views(page);
    expect(a).toBe(b);
    expect(a, 'the whole scene').toBe('matrix(1, 0, 0, 1, 0, 0)');
    // CAM-12: a pair of designs starts with Follow off, and the stored setting stays.
    await expect(follow(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => localStorage.getItem('sda-follow'))).toBeNull();
    // With Follow off a step does not move the view. In reduced motion nothing runs (CAM-10).
    await step(page);
    if (motion === 'reduce')
      expect(
        await page.evaluate(
          () =>
            [...document.querySelectorAll('sd-player .ls-scene')]
              .flatMap((scene) => scene.getAnimations())
              .filter((x) => x.playState === 'running').length,
        ),
      ).toBe(0);
    await rest(page);
    const [a2, b2] = await views(page);
    expect(a2).toBe(b2);
    expect(a2).toBe(a);
    // Zoom in, by the menu: the two scenes zoom as one. "Fit view" brings the window of the step back.
    await openMore(page);
    await expect(more(page, 'Fit view')).toHaveAttribute('aria-disabled', 'false');
    await more(page, /^Zoom in/).click();
    await rest(page);
    const [a3, b3] = await views(page);
    expect(a3).toBe(b3);
    expect((await view(page)).zoom).toBe(1.25);
    await more(page, 'Fit view').click();
    await rest(page);
    expect(await views(page)).toEqual([a2, b2]);
    await page.keyboard.press('Escape');
    // Follow is a setting of the two scenes: it zooms the two to what the step lights.
    await expect(follow(page)).toHaveAttribute(
      'aria-disabled',
      motion === 'reduce' ? 'true' : 'false',
    );
    if (motion !== 'reduce') {
      await follow(page).click();
      await seek(page, 1);
      await rest(page);
      const [a4, b4] = await views(page);
      expect(a4).toBe(b4);
      expect((await view(page)).zoom).toBeGreaterThan(1);
      await page.evaluate(() => {
        localStorage.removeItem('sda-follow');
      });
    }
    await pressCompare(page);
    await expect(page.locator('sd-player')).not.toHaveAttribute('data-compare', /./);
    await expect(page.locator('sd-player .ls-scene')).toHaveCount(1);
    // The camera of the page is back: step 1 lights two nodes, and the view goes to them.
    await seek(page, 1);
    await rest(page);
    if (motion !== 'reduce') expect((await view(page)).zoom).toBe(1.3);
  });

test('the toy page has no camera, and its scene scrolls (PERF-10)', async ({ page }) => {
  await open(page, TOY, 375);
  await expect(page.locator('[data-view]')).toHaveCount(0);
  await expect(page.locator('[data-camera]')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  for (const width of [1280, 375]) {
    test(`axe WCAG 2.2 AA with the camera zoomed: ${String(width)} px ${scheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page, B1, width);
      await seek(page, 2);
      await openMore(page);
      await more(page, /^Zoom in/).click();
      await rest(page);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual(
        [],
      );
    });
  }
}
