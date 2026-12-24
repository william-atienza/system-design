// The reader moves the scene by hand (P1-147 slice 2; CAM-8, CAM-15, A11Y-20, A11Y-26, A11Y-28).
// One finger or the mouse drags it, Shift and an arrow key pan it, and four buttons do the same
// with no drag (WCAG 2.5.7). A finger that goes up or down still scrolls the page. The touches go
// through the browser's own input, so `touch-action` is part of what these tests check.
import type { CDPSession, Page } from '@playwright/test';
import type { SdPlayerElement } from '@sda/player/element';
import { expect, test } from '../support/fixtures.ts';
import { openMore, pressCompare } from '../support/more.ts';

const A2 = '/en/lessons/a2-timeouts-retries-unknown-outcome/';
const B1 = '/en/lessons/b1-idempotency-keys/';
const WIDTHS = [375, 768] as const;

type Host = SdPlayerElement & HTMLElement;
type Point = readonly [x: number, y: number];

test.use({ hasTouch: true });

async function open(page: Page, url: string, width: number, at = 1): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(url);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await page.evaluate((p) => {
    (document.querySelector('sd-player') as unknown as Host).seek(p);
  }, at);
  await page.locator('.ls-scene-scroll').scrollIntoViewIfNeeded();
}

const rest = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));

const view = (page: Page) =>
  page.evaluate(() => {
    const m = new DOMMatrix(
      getComputedStyle(document.querySelector('sd-player .ls-scene') as Element).transform,
    );
    return { zoom: m.a, x: m.e, y: m.f };
  });

const position = (page: Page) =>
  page.evaluate(() => (document.querySelector('sd-player') as unknown as Host).player.position);

const nodes = (page: Page) =>
  page
    .locator('sd-player .ls-scene [data-id^="node:"]')
    .evaluateAll((all) => all.map((n) => (n.getAttribute('data-id') as string).slice(5)));

/** How far the middle of the node is from the middle of the viewport, and how much of it is out. */
const place = (page: Page, id: string) =>
  page.evaluate((node) => {
    const box = document
      .querySelector(`sd-player .ls-scene [data-id="node:${node}"] .ls-node__box`)
      ?.getBoundingClientRect();
    const frame = document.querySelector('sd-player .ls-scene-scroll')?.getBoundingClientRect();
    if (!box || !frame) throw new Error(`no node ${node}`);
    return {
      x: (box.left + box.right - frame.left - frame.right) / 2,
      y: (box.top + box.bottom - frame.top - frame.bottom) / 2,
      out: Math.max(
        0,
        frame.left - box.left,
        box.right - frame.right,
        frame.top - box.top,
        box.bottom - frame.bottom,
      ),
    };
  }, id);

/** A point of the viewport: 0 to 1 from its left and its top. */
async function point(page: Page, x: number, y: number): Promise<Point> {
  const box = await page.locator('.ls-scene-scroll').boundingBox();
  if (!box) throw new Error('no viewport');
  return [box.x + box.width * x, box.y + box.height * y];
}

/** One finger goes through the points, in real touches of the browser. */
async function swipe(page: Page, points: readonly Point[], lift = true): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: Point) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at ? [{ x: at[0], y: at[1] }] : [],
    });
  let [from] = points as [Point];
  await send('touchStart', from);
  for (const to of points.slice(1)) {
    for (let i = 1; i <= 8; i += 1)
      await send('touchMove', [
        from[0] + ((to[0] - from[0]) * i) / 8,
        from[1] + ((to[1] - from[1]) * i) / 8,
      ]);
    from = to;
  }
  if (lift) await send('touchEnd');
  return cdp;
}

const follow = (page: Page) => page.locator('sd-player .ls-controls [data-view="follow"]');
const entry = (page: Page) => page.locator('sd-player .ls-menu [data-view="pan"]');
const row = (page: Page) => page.getByRole('group', { name: 'Move the view' });
const button = (page: Page, name: string) => row(page).getByRole('button', { name, exact: true });
const next = (page: Page) => page.locator('[data-control="next"]');

async function showButtons(page: Page): Promise<void> {
  await openMore(page);
  await entry(page).click();
  await expect(row(page)).toBeVisible();
}

for (const width of WIDTHS) {
  test(`at ${String(width)} px a finger drags the scene, and Follow brings the view back`, async ({
    page,
  }) => {
    await open(page, B1, width, 2);
    const start = await view(page);
    // At 768 px the window starts at the left side of the scene, so the finger goes the other way.
    const way = width === 768 ? -1 : 1;
    const wide = await page.locator('.ls-scene-scroll').evaluate((e) => {
      return (e.querySelector('.ls-scene') as Element).clientWidth - e.clientWidth;
    });
    if (way > 0) expect(start.x, 'there is more scene at the left').toBeLessThan(-60);
    else expect(wide + start.x, 'there is more scene at the right').toBeGreaterThan(60);
    const scroll = await page.evaluate(() => scrollY);
    const [x, y] = await point(page, 0.3, 0.5);
    // It starts sideways, so the finger then has both ways.
    await swipe(page, [
      [x, y],
      [x + 60 * way, y],
      [x + 60 * way, y + 20],
    ]);
    const now = await view(page);
    expect((now.x - start.x) * way, 'the scene goes with the finger').toBeGreaterThan(35);
    expect((now.x - start.x) * way).toBeLessThanOrEqual(60);
    expect(await page.evaluate(() => scrollY), 'the page stays').toBe(scroll);
    await expect(follow(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => localStorage.getItem('sda-follow')), 'not kept').toBeNull();

    await follow(page).click();
    await rest(page);
    await expect(follow(page)).toHaveAttribute('aria-pressed', 'true');
    expect(await view(page)).toEqual(start);
  });

  test(`at ${String(width)} px a finger that goes up or down scrolls the page`, async ({
    page,
  }) => {
    await open(page, B1, width, 2);
    const start = await view(page);
    const scroll = await page.evaluate(() => scrollY);
    const [x, y] = await point(page, 0.5, 0.8);
    await swipe(page, [
      [x, y],
      [x + 6, y - 180],
    ]);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scroll + 60);
    expect(await view(page)).toEqual(start);
    await expect(follow(page)).toHaveAttribute('aria-pressed', 'true');
  });

  test(`at ${String(width)} px the mouse drags the scene both ways, and a click does not`, async ({
    page,
  }) => {
    await open(page, B1, width, 2);
    const start = await view(page);
    const [x, y] = await point(page, 0.5, 0.95);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 3, y);
    await page.mouse.up();
    await page.mouse.move(x + 80, y - 80);
    await rest(page);
    expect(await view(page), 'a click, then a move with no button').toEqual(start);

    // At zoom 1.25 there is scene on each side.
    await next(page).focus();
    await page.keyboard.press('+');
    await rest(page);
    const zoomed = await view(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 10, y);
    await page.mouse.move(x + 50, y - 30, { steps: 4 });
    const now = await view(page);
    expect(now.zoom, 'the zoom stays').toBe(1.25);
    expect(Math.round(now.x - zoomed.x)).toBe(40);
    expect(Math.round(now.y - zoomed.y)).toBe(-30);
    // CAM-4: no space outside the scene, however far the pointer goes.
    await page.mouse.move(x + 3000, y + 3000, { steps: 4 });
    expect(await view(page)).toEqual({ zoom: 1.25, x: 0, y: 0 });
    await page.mouse.up();
    await page.mouse.move(x, y);
    expect(await view(page), 'the button is up').toEqual({ zoom: 1.25, x: 0, y: 0 });
  });

  test(`at ${String(width)} px Shift and an arrow pan by a quarter, and no step changes`, async ({
    page,
  }) => {
    await open(page, B1, width, 0);
    // A quarter of the viewport, or as far as the scene goes: at 768 px, 130 px more are at the right.
    const [across, down] = await page.locator('.ls-scene-scroll').evaluate((e) => {
      const scene = e.querySelector('.ls-scene') as Element;
      const far = (all: number, part: number) => Math.min(part / 4, all - part);
      return [
        far(scene.clientWidth, e.clientWidth),
        far(scene.clientHeight, e.clientHeight),
      ] as const;
    });
    expect(across).toBeGreaterThan(40);
    // RSP-3: at 768 px the window has the full height of the scene.
    if (width === 768) expect(down).toBeLessThanOrEqual(1);
    else expect(down).toBeGreaterThan(40);
    await next(page).focus();
    await page.keyboard.press('Shift+ArrowRight');
    await rest(page);
    expect(Math.abs((await view(page)).x + across)).toBeLessThanOrEqual(1);
    await expect(follow(page)).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Shift+ArrowDown');
    await rest(page);
    expect(Math.abs((await view(page)).y + down)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('Shift+ArrowLeft');
    await rest(page);
    expect(await view(page)).toEqual({ zoom: 1, x: 0, y: 0 });
    expect(await position(page)).toBe(0);

    // The arrows alone are still the step keys, and the slider keeps its own (A11Y-23).
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => position(page)).toBe(1);
    await rest(page);
    const held = await view(page);
    await page.locator('.ls-scrubber').focus();
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(() => position(page), 'the slider moves').toBe(2);
    await page.keyboard.press('Shift+ArrowLeft');
    await expect.poll(() => position(page)).toBe(1);
    await rest(page);
    expect(await view(page), 'the view of step 1').toEqual(held);
  });

  test(`at ${String(width)} px the buttons pan with no drag (A11Y-28)`, async ({ page }) => {
    await open(page, B1, width, 0);
    await expect(row(page)).toBeHidden();
    await showButtons(page);
    await expect(page.locator('[data-control="more"]')).toHaveAttribute('aria-expanded', 'false');
    await expect(entry(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(button(page, 'Left')).toBeFocused();
    for (const name of ['Left', 'Up', 'Down', 'Right']) {
      const box = await button(page, name).boundingBox();
      expect(box?.width, name).toBeGreaterThanOrEqual(44);
      expect(box?.height, name).toBeGreaterThanOrEqual(44);
    }
    // The view is at the top left, so two of them do nothing now, and say so. At 768 px the window
    // has the full height of the scene (RSP-3), so "Down" does nothing too.
    for (const [name, off] of [
      ['Left', 'true'],
      ['Up', 'true'],
      ['Down', String(width === 768)],
      ['Right', 'false'],
    ] as const)
      await expect(button(page, name), name).toHaveAttribute('aria-disabled', off);
    await button(page, 'Right').tap();
    await rest(page);
    expect((await view(page)).x).toBeLessThan(-60);
    await expect(button(page, 'Left')).toHaveAttribute('aria-disabled', 'false');
    await expect(follow(page)).toHaveAttribute('aria-pressed', 'false');
    for (let i = 0; i < 12; i += 1) await button(page, 'Right').press('Enter');
    await rest(page);
    await expect(button(page, 'Right')).toHaveAttribute('aria-disabled', 'true');
    await expect(button(page, 'Right'), 'it keeps the focus').toBeFocused();
    await openMore(page);
    await entry(page).click();
    await expect(row(page)).toBeHidden();
  });
}

for (const url of [A2, B1]) {
  test(`at 375 px a finger can bring each node of ${url} into the window`, async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, url, 375, 0);
    for (const id of await nodes(page)) {
      for (let i = 0; i < 12 && (await place(page, id)).out > 0.5; i += 1) {
        const at = await place(page, id);
        const by = (d: number, most: number) => Math.max(-most, Math.min(most, -d));
        const [x, y] = await point(page, at.x > 0 ? 0.85 : 0.15, at.y > 0 ? 0.8 : 0.2);
        const side = at.x > 0 ? -1 : 1;
        await swipe(page, [
          [x, y],
          [x + side * 40, y],
          [x + by(at.x, 200), y + by(at.y, 150)],
        ]);
      }
      expect((await place(page, id)).out, id).toBeLessThanOrEqual(0.5);
    }
  });

  test(`at 375 px the four buttons can bring each node of ${url} into the window`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await open(page, url, 375, 0);
    await showButtons(page);
    for (const id of await nodes(page)) {
      for (let i = 0; i < 20; i += 1) {
        const at = await place(page, id);
        if (at.out <= 0.5) break;
        // The way that is the farthest and that can still move.
        const ways = [at.x > 0 ? 'Right' : 'Left', at.y > 0 ? 'Down' : 'Up'];
        if (Math.abs(at.y) > Math.abs(at.x)) ways.reverse();
        for (const name of ways)
          if ((await button(page, name).getAttribute('aria-disabled')) === 'false') {
            await button(page, name).tap();
            break;
          }
        await rest(page);
      }
      expect((await place(page, id)).out, id).toBeLessThanOrEqual(0.5);
    }
  });
}

test('the node with the focus stays whole while the reader pans (A11Y-26, CAM-9)', async ({
  page,
}) => {
  await open(page, B1, 375, 0);
  await page.locator('.ls-scene [data-id="node:gateway"]').focus();
  for (const key of ['Right', 'Right', 'Right', 'Down', 'Down', 'Down', 'Left', 'Up']) {
    await page.keyboard.press(`Shift+Arrow${key}`);
    await rest(page);
    expect((await place(page, 'gateway')).out, key).toBeLessThanOrEqual(0.5);
  }
});

test('a view set by hand holds until the next step, which shows its own node (CAM-6)', async ({
  page,
}) => {
  await open(page, B1, 375, 1);
  await next(page).focus();
  for (let i = 0; i < 6; i += 1) await page.keyboard.press('Shift+ArrowLeft');
  await rest(page);
  const held = await view(page);
  await page.waitForTimeout(400);
  expect(await view(page)).toEqual(held);
  await page.evaluate(async () => {
    const { player } = document.querySelector('sd-player') as unknown as Host;
    player.hold = null;
    await player.step();
  });
  await rest(page);
  expect((await place(page, 'core-banking')).out).toBeLessThanOrEqual(0.5);
});

test('a drag in the middle of a step takes the scene, and holds it to the end', async ({
  page,
}) => {
  await open(page, B1, 375, 1);
  await page.evaluate(() => {
    void (document.querySelector('sd-player') as unknown as Host).step();
  });
  await page.waitForTimeout(500);
  const [x, y] = await point(page, 0.4, 0.95);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 10, y);
  const taken = await view(page);
  await page.mouse.move(x + 40, y);
  const now = await view(page);
  expect(Math.abs(now.x - taken.x), 'no jump').toBeLessThanOrEqual(45);
  await page.waitForFunction(
    () => (document.querySelector('sd-player') as unknown as Host).player.status !== 'playing',
  );
  await rest(page);
  expect(await view(page)).toEqual(now);
  await page.mouse.up();
});

test('at 1280 px the whole scene has no pan, and a zoomed scene has one', async ({ page }) => {
  await open(page, B1, 1280, 0);
  const viewport = page.locator('.ls-scene-scroll');
  await expect(viewport).not.toHaveAttribute('data-pan');
  const [x, y] = await point(page, 0.5, 0.95);
  const drag = async () => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 10, y);
    await page.mouse.move(x - 60, y - 20, { steps: 3 });
    await page.mouse.up();
  };
  await drag();
  await next(page).focus();
  await page.keyboard.press('Shift+ArrowRight');
  expect(await view(page)).toEqual({ zoom: 1, x: 0, y: 0 });
  await expect(follow(page)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('+');
  await rest(page);
  await expect(viewport).toHaveAttribute('data-pan');
  const before = await view(page);
  await drag();
  expect(Math.round((await view(page)).x - before.x)).toBe(-70);
  await expect(follow(page)).toHaveAttribute('aria-pressed', 'false');
});

for (const width of WIDTHS)
  test(`at ${String(width)} px a pan is a cut in reduced motion, and "Fit view" goes back`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, B1, width, 2);
    const start = await view(page);
    await next(page).focus();
    // At 768 px the window is at the left side of the scene (RSP-3), so it pans to the right.
    const way = width === 768 ? -1 : 1;
    await page.keyboard.press(way > 0 ? 'Shift+ArrowLeft' : 'Shift+ArrowRight');
    const running = await page.evaluate(
      () =>
        (document.querySelector('.ls-scene') as Element)
          .getAnimations()
          .filter((a) => a.playState === 'running').length,
    );
    expect(running).toBe(0);
    expect(((await view(page)).x - start.x) * way).toBeGreaterThan(50);
    // Follow does nothing in reduced motion, so its setting stays (CAM-10).
    await expect(follow(page)).toHaveAttribute('aria-pressed', 'true');
    const [x, y] = await point(page, 0.6, 0.5);
    await swipe(page, [
      [x, y],
      [x - 50, y],
    ]);
    await page.keyboard.press('0');
    expect(await view(page)).toEqual(start);
  });

test('a finger that rests on the scene costs no frame (MOT-7, PERF-5)', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { asked: number };
    w.asked = 0;
    for (const name of ['requestAnimationFrame', 'setTimeout', 'setInterval'] as const) {
      const real = window[name].bind(window) as (...a: unknown[]) => number;
      (window as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => {
        w.asked += 1;
        return real(...a);
      };
    }
  });
  await open(page, B1, 375, 2);
  const [x, y] = await point(page, 0.3, 0.5);
  const quiet = () =>
    page.evaluate(async () => {
      const w = window as unknown as { asked: number };
      const scene = document.querySelector('sd-player .ls-scene') as Element;
      // The wait is this test's own timer.
      w.asked = -1;
      await new Promise((resolve) => setTimeout(resolve, 600));
      return {
        asked: w.asked,
        live: document.getAnimations().filter((a) => a.playState !== 'finished').length,
        held: scene.getAnimations().length,
        styled: document.querySelectorAll('sd-player [style]').length,
      };
    });
  const cdp = await swipe(
    page,
    [
      [x, y],
      [x + 60, y],
    ],
    false,
  );
  const still = { asked: 0, live: 0, held: 1, styled: 0 };
  expect(await quiet(), 'the finger is down').toEqual(still);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  expect(await quiet(), 'the finger is up').toEqual(still);
});

test('compare mode: a pan moves the two scenes as one (CAM-12)', async ({ page }) => {
  // At 1024 px a side is a window on its scene. From 1240 px it shows the whole scene (CMP-2).
  await open(page, B1, 1024, 2);
  await pressCompare(page);
  await expect(page.locator('sd-player [data-pan]')).toHaveCount(2);
  await rest(page);
  const both = () =>
    page
      .locator('sd-player .ls-scene')
      .evaluateAll((all) => all.map((scene) => new DOMMatrix(getComputedStyle(scene).transform).e));
  const [start] = await both();
  // A drag on the second scene.
  const box = await page.locator('.ls-scene-scroll').nth(1).boundingBox();
  if (!box) throw new Error('no second viewport');
  const [x, y] = [box.x + box.width * 0.6, box.y + box.height * 0.5];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y, { steps: 4 });
  await page.mouse.move(x + 60, y, { steps: 4 });
  await page.mouse.up();
  const dragged = await both();
  expect(dragged[0]).toBe(dragged[1]);
  expect(dragged[0]).not.toBe(start);
  await expect(follow(page)).toHaveAttribute('aria-pressed', 'false');
  // The buttons, and Shift with an arrow key.
  await showButtons(page);
  const way = (dragged[0] ?? 0) > (start ?? 0) ? 'Right' : 'Left';
  await button(page, way).click();
  await rest(page);
  const moved = await both();
  expect(moved[0]).toBe(moved[1]);
  expect(moved[0]).not.toBe(dragged[0]);
  await next(page).focus();
  await page.keyboard.press(`Shift+Arrow${way === 'Right' ? 'Left' : 'Right'}`);
  await rest(page);
  const back = await both();
  expect(back[0]).toBe(back[1]);
  expect(back[0]).not.toBe(moved[0]);
  // Follow brings the window of the step back, for the two.
  await follow(page).click();
  await rest(page);
  expect(await both()).toEqual([start, start]);
});

test('compare mode below 768 px: the camera goes with the design that shows (CAM-12)', async ({
  page,
}) => {
  await open(page, B1, 375, 2);
  const alone = await view(page);
  await pressCompare(page);
  await expect(page.locator('sd-player')).toHaveAttribute('data-compare', 'tabs');
  await rest(page);
  // The first tab shows the naive design, which the page showed at this step.
  expect(await view(page)).toEqual(alone);
  await page.getByRole('button', { name: 'Fixed design', exact: true }).click();
  await expect(page.locator('.ls-scene-scroll:visible')).toHaveCount(1);
  const shown = await page.locator('.ls-scene-scroll:visible').evaluate((box) => ({
    wide: box.scrollWidth > box.clientWidth && getComputedStyle(box).overflowX !== 'clip',
    pan: box.hasAttribute('data-pan'),
  }));
  expect(shown).toEqual({ wide: false, pan: true });
});

test('the hero of the home page has no drag (HOME-3)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/en/');
  await expect(page.locator('.hero-view[data-camera]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('[data-pan]')).toHaveCount(0);
});

test('the key list names the pan keys', async ({ page }) => {
  await open(page, B1, 375, 0);
  await next(page).focus();
  await page.keyboard.press('?');
  const list = page.getByRole('dialog').getByRole('row').filter({ hasText: 'Shift + arrow keys' });
  await expect(list).toContainText('Move the view');
});
