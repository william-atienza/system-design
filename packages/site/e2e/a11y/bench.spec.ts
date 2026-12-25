// The lesson bench (P1-152; LSN-1 to LSN-12) in real Chromium, on the three published lessons and
// the toy: the scene is whole beside the rail at 1280 px, one column below 1000 px with no sideways
// scroll outside the scene and the route; the deck's controls are 44 px high; "More" opens and
// closes from the keyboard and gives focus back; the first-frame button goes with the first play;
// the route is one slider; without script the page holds the whole lesson.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';
import { openMore } from '../support/more.ts';

const TOY = '/en/lessons/toy-request-response/';
const B1 = '/en/lessons/b1-idempotency-keys/';
const LESSONS = {
  toy: TOY,
  a1: '/en/lessons/a1-anatomy-of-a-payment-request/',
  a2: '/en/lessons/a2-timeouts-retries-unknown-outcome/',
  b1: B1,
} as const;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function open(page: Page, url: string, width = 1280): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(url);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
}

const first = (page: Page) => page.getByRole('button', { name: 'Play the lesson' });
const control = (page: Page, name: string) => page.locator(`sd-player [data-control="${name}"]`);

for (const [name, url] of Object.entries(LESSONS)) {
  test(`${name} at 1280 px: the scene is whole at scale 0.72 or more, beside the rail`, async ({
    page,
  }) => {
    await open(page, url);
    const box = await page.evaluate(() => {
      const rect = (s: string): DOMRect =>
        (document.querySelector(s) as Element).getBoundingClientRect();
      const scroll = document.querySelector('.ls-scene-scroll') as Element;
      return {
        clipped: scroll.scrollWidth - scroll.clientWidth,
        scale: scroll.clientWidth / 1200,
        gap: rect('.ls-card-panel').left - rect('.ls-stage').right,
        rail: rect('.ls-card-panel').width,
        level: rect('.ls-card-panel').top - rect('.ls-stage').top,
      };
    });
    expect(box.clipped).toBe(0);
    expect(box.scale).toBeGreaterThanOrEqual(0.72);
    expect(box.gap).toBeCloseTo(24, 0);
    expect(box.rail).toBeGreaterThanOrEqual(320);
    expect(box.level).toBeCloseTo(0, 0);
  });

  for (const width of [768, 375]) {
    test(`${name} at ${String(width)} px: one column, and only the scene and the route scroll sideways`, async ({
      page,
    }) => {
      await open(page, url, width);
      const box = await page.evaluate(() => {
        const rect = (s: string): DOMRect =>
          (document.querySelector(s) as Element).getBoundingClientRect();
        return {
          under: rect('.ls-card-panel').top - rect('.ls-stage').bottom,
          over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          wide: [...document.querySelectorAll('.lesson *')]
            .filter(
              (e) =>
                e.scrollWidth > e.clientWidth + 1 &&
                ['auto', 'scroll'].includes(getComputedStyle(e).overflowX),
            )
            .map((e) => e.className)
            .filter((c) => !/ls-scene-scroll|ls-route|table-wrap/.test(c)),
        };
      });
      expect(box.under).toBeGreaterThan(0);
      expect(box.over).toBe(0);
      expect(box.wide).toEqual([]);
    });
  }
}

for (const [name, url] of Object.entries(LESSONS)) {
  test(`${name} at 1280 by 800 px: the head, the scene and the deck fit the window`, async ({
    page,
  }) => {
    await open(page, url);
    const box = await page.locator('.ls-controls').boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(800);
  });
}

for (const [name, url] of Object.entries(LESSONS)) {
  test(`${name} at 768 px: the route is whole, with no part name cut (RSP-10)`, async ({
    page,
  }) => {
    await open(page, url, 768);
    const over = await page.locator('.ls-route').evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(over).toBe(0);
  });
}

for (const width of [1280, 768, 375]) {
  test(`every control of the deck and of "More" is 44 px high at ${String(width)} px`, async ({
    page,
  }) => {
    await open(page, TOY, width);
    await openMore(page);
    // A button that rises on hover has a rounded box on the way: measure it at rest.
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.playState !== 'running'),
    );
    const small = await page
      .locator('.ls-transport :is(button, input:not(.ls-scrubber))')
      .evaluateAll((all) =>
        all
          .map((e) => ({ name: e.textContent, box: e.getBoundingClientRect() }))
          .filter(({ box }) => box.height > 0 && (box.height < 44 || box.width < 44))
          .map(({ name }) => name),
      );
    expect(small).toEqual([]);
    // The stops are the exception of A11Y-27: 28 by 24 px, with no overlap.
    const stops = await page.locator('.ls-stop').evaluateAll((all) =>
      all.map((e) => {
        const r = e.getBoundingClientRect();
        return { w: r.width, h: r.height, x: r.left, r: r.right };
      }),
    );
    stops.forEach((s, i) => {
      expect(s.w).toBeGreaterThanOrEqual(28);
      expect(s.h).toBeGreaterThanOrEqual(24);
      expect(s.x).toBeGreaterThanOrEqual((stops[i - 1]?.r ?? -1) - 0.01);
    });
  });

  test(`axe with "More" open at ${String(width)} px`, async ({ page }) => {
    await open(page, TOY, width);
    await openMore(page);
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.playState !== 'running'),
    );
    const axe = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(
      axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    ).toEqual([]);
  });
}

test('"More" opens and closes from the keyboard and gives focus back', async ({ page }) => {
  await open(page, B1);
  const more = control(page, 'more');
  const menu = page.getByRole('group', { name: 'More controls' });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.closest('.ls-menu') !== null)).toBe(
    true,
  );
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(more).toBeFocused();
  // The key list opens over the page and gives focus back to "More" too.
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('dialog.ls-key-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  // Focus that leaves the menu closes it.
  await page.keyboard.press('Enter');
  await control(page, 'next').focus();
  await expect(menu).toBeHidden();
});

test('"Play the lesson" is the first stop after the head, plays, and hands focus to Pause', async ({
  page,
}) => {
  await open(page, B1);
  await page.locator('.back-link').focus();
  // The head ends with the four links of the cloud control (CLD-4).
  for (const name of ['General', 'AWS', 'Azure', 'Google Cloud']) {
    await page.keyboard.press('Tab');
    await expect(page.locator('.cloud-nav').getByRole('link', { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press('Tab');
  await expect(first(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(first(page)).toHaveCount(0);
  await expect(control(page, 'play')).toBeFocused();
  await expect(control(page, 'play')).toHaveText('Pause');
});

test('the first play by any other means removes the button and leaves focus where it is', async ({
  page,
}) => {
  await open(page, B1);
  await expect(first(page)).toBeVisible();
  await control(page, 'speed-2').focus();
  await page.keyboard.press('p');
  await expect(first(page)).toHaveCount(0);
  await expect(control(page, 'speed-2')).toBeFocused();
});

test('the route is one slider: its keys, its value text and nothing else to focus', async ({
  page,
}) => {
  await open(page, B1);
  const slider = page.getByRole('slider', { name: 'Position' });
  await expect(page.locator('sd-player').getByRole('slider')).toHaveCount(1);
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveAttribute(
    'aria-valuetext',
    'Step 1 of 19: One lost reply, two charges',
  );
  await page.keyboard.press('End');
  await expect(slider).toHaveAttribute('aria-valuetext', /^Step 19 of 19: /);
  await page.keyboard.press('Home');
  expect(await page.locator('.ls-route-parts :is(button, a, [tabindex])').count()).toBe(0);
});

test('an icon-only button shows its name on focus, and Escape puts it away (A11Y-14)', async ({
  page,
}) => {
  await open(page, B1, 375);
  const label = control(page, 'next').locator('.ls-label');
  const shown = () => label.evaluate((e) => getComputedStyle(e).clipPath);
  expect(await shown()).not.toBe('none');
  await control(page, 'play').focus();
  await page.keyboard.press('Tab');
  await expect(control(page, 'next')).toBeFocused();
  expect(await shown()).toBe('none');
  await page.keyboard.press('Escape');
  expect(await shown()).not.toBe('none');
  await expect(control(page, 'next')).toHaveAccessibleName('Next');
});

test('a title of the script seeks to its step, and the step is marked in the list', async ({
  page,
}) => {
  await open(page, B1);
  const title = page.locator('#step-charged-twice').getByRole('button');
  expect((await title.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await title.click();
  await expect(page.locator('#step-charged-twice')).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('[aria-current="step"]')).toHaveCount(1);
  await expect(page.locator('sd-player .ls-card-title')).toHaveText(
    (await title.textContent()) ?? '',
  );
  await expect(page.locator('.ls-stage')).toBeInViewport();
  // CARD-7: the outcomes are at the end of the script and tick as their steps complete.
  await page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { stepCount: number };
      seek(p: number): void;
    };
    el.seek(el.player.stepCount);
  });
  const boxes = page.locator('.lesson-steps').getByRole('checkbox');
  await expect(boxes).not.toHaveCount(0);
  await expect(page.locator('.lesson-steps [aria-checked="false"]')).toHaveCount(0);
});

test('without script the page holds the whole lesson: steps, outcomes and the model sentence', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    ...(baseURL ? { baseURL } : {}),
  });
  const page = await context.newPage();
  await page.goto(B1);
  await expect(page.locator('.lesson-steps .step')).toHaveCount(19);
  // The order of COM-5 in an item: step label, card type, title, body, app sentence, question.
  const order = await page
    .locator('#step-reply-lost :is(.step-label, .card-type, h4, .prose, .app-text, .predict-text)')
    .evaluateAll((all) => all.map((e) => (e.tagName === 'H4' ? 'title' : e.getAttribute('class'))));
  expect(order.slice(0, 4)).toEqual(['step-label', 'card-type', 'title', 'prose']);
  await expect(page.locator('.lesson-steps .outcome')).not.toHaveCount(0);
  await expect(page.locator('.model-note')).toBeVisible();
  await expect(page.locator('.lesson button:visible, .lesson input:visible')).toHaveCount(0);
  await context.close();
});

for (const name of ['a1', 'a2'] as const) {
  test(`${name}: the two invariants stand side by side at 1280 and 1000 px (INV-2)`, async ({
    page,
  }) => {
    for (const width of [1280, 1000, 999]) {
      await open(page, LESSONS[name], width);
      const [a, b] = await page
        .locator('.ls-inv')
        .evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().toJSON() as DOMRect));
      expect(b?.x, String(width)).toBe(width >= 1000 ? a?.right : a?.x);
      expect(b?.y, String(width)).toBe(width >= 1000 ? a?.y : a?.bottom);
    }
    await expect(page.locator('.ls-gauge-word').last()).toHaveText('limit');
  });
}

for (const [name, url] of Object.entries(LESSONS)) {
  test(`${name} at 375 px: a script title of two lines does not touch the text`, async ({
    page,
  }) => {
    await open(page, url, 375);
    const gaps = await page.locator('.lesson-steps .step').evaluateAll((steps) =>
      steps.map((step) => {
        const range = document.createRange();
        // The words themselves: the 44 px target around them may reach over the gap.
        const title = step.querySelector('[data-step-title]') as Element;
        range.selectNodeContents(title.querySelector('button') ?? title);
        // What follows the title: the prose, or the panel of parts 6 to 8 (LSN-13).
        const body = title.nextElementSibling as Element;
        return body.getBoundingClientRect().top - range.getBoundingClientRect().bottom;
      }),
    );
    expect(gaps.length).toBeGreaterThan(0);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(4);
  });
}

test('b1: a step of another run does not keep the violation of the last run', async ({ page }) => {
  await open(page, B1);
  const statuses = await page.evaluate(async () => {
    const { player } = document.querySelector('sd-player') as unknown as {
      player: { seek(p: number): void; step(): Promise<void>; readonly status: string };
    };
    const status = () => document.querySelector('.ls-inv')?.getAttribute('data-status');
    player.seek(5);
    const before = status();
    void player.step();
    // Wait for the new state itself. The end of the step also redraws the bar, so it is the limit.
    while (status() === before && player.status === 'playing')
      await new Promise((done) => requestAnimationFrame(done));
    return [before, status(), player.status];
  });
  expect(statuses[0]).toBe('violated');
  expect(statuses[1]).not.toBe('violated');
  expect(statuses[2]).toBe('playing');
});

test('b1: the gauge shows its empty track and its labels from the first frame (INV-12)', async ({
  page,
}) => {
  for (const width of [1280, 375]) {
    await open(page, B1, width);
    await expect(page.locator('.ls-inv')).toHaveAttribute('data-status', 'unknown');
    await expect(page.locator('.ls-gauge-track')).toBeVisible();
    await expect(page.locator('.ls-gauge')).toHaveText('0expected2\u00d7');
  }
});

test('"Play the lesson" leaves at compare mode and at a seek, and hands its focus to Play', async ({
  page,
}) => {
  await open(page, B1);
  await first(page).focus();
  await page.keyboard.press('c');
  await expect(page.locator('sd-player')).toHaveAttribute('data-compare', 'wide');
  await expect(first(page)).toHaveCount(0);
  await expect(control(page, 'play')).toBeFocused();
  await open(page, B1);
  await expect(first(page)).toBeVisible();
  // A learner who chose another step has started the lesson (LSN-11).
  await page.locator('#step-charged-twice').getByRole('button').click();
  await expect(first(page)).toHaveCount(0);
});

test('Escape closes "More" while its button holds focus', async ({ page }) => {
  await open(page, B1);
  const more = control(page, 'more');
  await more.click();
  await more.focus();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(more).toBeFocused();
});

test('in forced colours the strike of a touched row and the glyph of a failure stay readable', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await open(page, B1);
  const paint = await page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { stepCount: number };
      seek(p: number): void;
    };
    const probe = document.createElement('p');
    document.body.append(probe);
    const text = getComputedStyle(probe).color;
    const seen: { what: string; stroke: string }[] = [];
    const note = (what: string, selector: string): void => {
      for (const n of document.querySelectorAll(selector))
        seen.push({ what, stroke: getComputedStyle(n).stroke });
    };
    for (let p = 1; p <= el.player.stepCount; p++) {
      el.seek(p);
      note('failure', '.ls-card[data-card="failure"] .ls-card-label .ls-glyph');
    }
    // No published lesson strikes a row that its step touched, so one is added to the scene.
    const row = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    row.setAttribute('class', 'ls-row');
    for (const [tag, cls] of [
      ['rect', 'ls-row__mark'],
      ['line', 'ls-row__strike'],
    ] as const) {
      const part = document.createElementNS('http://www.w3.org/2000/svg', tag);
      part.setAttribute('class', cls);
      row.append(part);
    }
    document.querySelector('.ls-scene')?.append(row);
    note('strike', '.ls-row__mark ~ .ls-row__strike');
    return { text, seen };
  });
  expect(new Set(paint.seen.map((s) => s.what))).toEqual(new Set(['strike', 'failure']));
  expect(paint.seen.filter((s) => s.stroke !== paint.text)).toEqual([]);
});
