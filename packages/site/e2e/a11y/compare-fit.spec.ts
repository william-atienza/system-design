// Browser test of "Compare mode fits the screen" (P1-257; CMP-2, CMP-5, CMP-12, CAM-12, RSP-10), on
// every built lesson page that has Compare, at 375 and 768 px and at eight sizes from 1240 px, five
// of them low windows: nothing scrolls or overflows sideways, in the page or in a box; the two scenes
// have one view; at each step the node that receives last in each run is whole in its window, with
// its name, its chip and the slip that it got; and no HTML label of compare mode is cut. Below 768 px
// the two tabs are tested in turn: the camera goes with the run that shows, so the window holds a
// node of the step. From 768 to 1239 px an edge of a window can cut a part that is not of the step,
// as on a phone (CAM-12). From 1240 px each side shows the whole scene: at each step every node,
// name, chip, slip and tag is whole in its viewport, the view does not move, and no name is under
// 10 px. At every width the scenes and the deck show together in the window, the bars of the two
// sides have one height, and the document order is the visual order (CMP-11). The sample lesson has
// no camera (PERF-10): below 1240 px each of its scenes scrolls in its own box, and the page does not.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';
import { setCompare } from '../support/more.ts';
import { distinctPages, LESSON_PAGE } from '../support/pages.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const DIST = resolve(REPO, process.env['E2E_DIST'] ?? 'packages/site/dist');
const html = (url: string): string => readFileSync(resolve(DIST, `.${url}index.html`), 'utf8');
/** Each General page, and 4 Azure pages: their boxes have the longest second lines. */
const pages = distinctPages(DIST).filter(
  (url) =>
    (LESSON_PAGE.test(url) || /\/lessons\/(b3|d7|e2|g3)-.*\/azure\/$/.test(url)) &&
    html(url).includes('data-compare-toggle'),
);
/**
 * Each width with the height that a browser leaves of a common screen, and low windows: there the
 * height sets the size of the scene, so each step of the type of CMP-12 has one.
 */
const SIZES = [
  [375, 667],
  [768, 1024],
  [1240, 680],
  [1280, 680],
  [1400, 680],
  [1440, 680],
  [1536, 730],
  [1600, 680],
  [1650, 700],
  [1920, 950],
] as const;

interface Fit {
  /** Elements that scroll sideways, or that go past an edge of the page. */
  readonly wide: string[];
  /** HTML labels of the stage card whose text is cut. */
  readonly labels: string[];
  /** Steps at which the two scenes do not have the same view. */
  readonly views: string[];
  /** Steps at which a window does not hold the whole node that receives last, with its name. */
  readonly nodes: string[];
  /** How many receiving nodes the test looked at. */
  readonly seen: number;
  readonly windows: number;
  /** Steps at which an edge of a window cuts the chip of that node, or the slip or a tag it got. */
  readonly cuts: string[];
  /** From 1240 px: parts that are not whole in their viewport at rest, and names past their node. */
  readonly parts: string[];
  /** From 1240 px: steps at which the view is not the whole scene. */
  readonly moved: string[];
  /** From 1240 px: the smallest height of a node's name, in px. */
  readonly name: number;
  /** Steps at which the scenes and the deck do not show together in the window. */
  readonly apart: string[];
  /** Steps at which the bars or the scenes of the two sides do not start and end on one line. */
  readonly uneven: string[];
  /** The parts of the stage card, from the top of the page down. */
  readonly order: string[];
  /** The same parts in document order. */
  readonly source: string[];
  /** Whether Follow is on. */
  readonly follow: string | null;
}

/** Turn compare mode on, go through every step at rest, and measure. */
const measure = async (page: Page): Promise<Fit> => {
  await setCompare(page);
  return page.evaluate(async () => {
    interface Line {
      spec: { edges: { id: string; from: string; to: string }[] };
      steps: { intents: { kind: string; target: string; to?: string }[] }[];
      frames: { messages: Map<string, { edge: string }> }[];
    }
    interface Run {
      stepCount: number;
      position: number;
      seek(position: number): void;
      timelineAt(index: number): Line | undefined;
    }
    const el = document.querySelector('sd-player') as unknown as HTMLElement & {
      player: Run;
      compare: { side: Run | null };
    };
    const frame = (): Promise<void> =>
      new Promise((r) => {
        requestAnimationFrame(() => {
          r();
        });
      });
    const side = el.compare.side;
    if (!side) throw new Error('no side B');
    const runs = [el.player, side];
    const name = (e: Element): string =>
      `${e.tagName.toLowerCase()}.${String(e.getAttribute('class'))}`;
    const wide: string[] = [];
    const labels: string[] = [];
    const views: string[] = [];
    const nodes: string[] = [];
    let seen = 0;
    const page = document.documentElement;
    const LABELS =
      '.ls-cmp-strip :is(th, td, caption), .ls-cmp-tab, .ls-cmp-select, .ls-inv-label, .ls-inv-value';
    const cuts: string[] = [];
    const parts: string[] = [];
    const moved: string[] = [];
    const apart: string[] = [];
    const uneven: string[] = [];
    let small = 1 / 0;
    const fitted = innerWidth >= 1240;
    const edges = (e: Element): DOMRect => e.getBoundingClientRect();
    /** Sideways scroll and overflow, of everything but the scenes, which their viewports clip. */
    const sideways = (at: string): void => {
      if (page.scrollWidth > page.clientWidth)
        wide.push(`${at}: the page, by ${String(page.scrollWidth - page.clientWidth)}`);
      for (const e of document.querySelectorAll('body *')) {
        if (e.closest('.ls-scene, .ls-route') || !e.checkVisibility()) continue;
        // A page with no camera: a scene wider than its box scrolls there, so no part of it is lost.
        if (!fitted && e.matches(':not(.has-camera) > sd-player .ls-scene-scroll')) {
          const inner = (e.firstElementChild as Element).clientWidth;
          e.scrollLeft = inner;
          if (e.scrollLeft < inner - e.clientWidth - 1)
            wide.push(`${at}: ${name(e)} cuts its scene`);
          e.scrollLeft = 0;
          continue;
        }
        const style = getComputedStyle(e);
        const box = e.getBoundingClientRect();
        if (!box.width || !box.height || style.position === 'absolute' || e.closest('.ls-sr-only'))
          continue;
        if (!/visible|clip/.test(style.overflowX) && e.scrollWidth > e.clientWidth + 1)
          wide.push(`${at}: ${name(e)} scrolls`);
        if (box.right > page.clientWidth + 0.5 || box.left < -0.5)
          wide.push(`${at}: ${name(e)} is past the edge`);
      }
      for (const e of el.querySelectorAll(LABELS))
        if (
          e.checkVisibility() &&
          getComputedStyle(e).position !== 'absolute' &&
          e.scrollWidth > e.clientWidth + 1
        )
          labels.push(`${at}: ${name(e)} "${e.textContent}"`);
    };
    const tabs = [...el.querySelectorAll<HTMLElement>('.ls-cmp-tab')].filter((t) =>
      t.checkVisibility(),
    );
    const windows = tabs.length ? 1 : 2;
    for (const tab of tabs.length ? tabs : [null]) {
      tab?.click();
      // The camera takes the size of the scene that shows now.
      await frame();
      await frame();
      for (let at = 0; at <= el.player.stepCount; at += 1) {
        el.player.seek(at);
        while (side.position !== at) await frame();
        await frame();
        await frame();
        const where = `${tab?.textContent ?? 'both'}, step ${String(at)}`;
        const scenes = [...el.querySelectorAll('.ls-scene')];
        const [a, b] = scenes.map((s) => getComputedStyle(s).transform);
        if (scenes.length !== 2 || (!tab && a !== b)) views.push(where);
        if (at === 0 || at === el.player.stepCount) sideways(where);
        // CMP-2: the scenes and the deck show together. The mode brought the stage card up.
        const shown = scenes
          .map((s) => s.parentElement as Element)
          .filter((b) => b.checkVisibility());
        const deck = edges(el.querySelector('.ls-transport') as Element);
        if (shown.some((b) => edges(b).top < 0) || deck.bottom > innerHeight + 0.5)
          apart.push(`${where}: the deck ends at ${String(deck.bottom)}`);
        const bars = [...el.querySelectorAll('.ls-cmp-side > .ls-inv-bar')].map(edges);
        const lines = [...bars, ...shown.map(edges)].map(
          (r) => `${String(r.top)} ${String(r.bottom)}`,
        );
        if (!tab && new Set(lines).size > (bars.length ? 2 : 1))
          uneven.push(`${where}: ${lines.join(', ')}`);
        if (fitted)
          scenes.forEach((scene, k) => {
            const view = edges(scene.parentElement as Element);
            if (!['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(String(a)))
              moved.push(`${where}: ${String(a)}`);
            for (const e of scene.querySelectorAll(
              '.ls-node__box, .ls-node__name, .ls-chip__box, .ls-packet__shape, .ls-tag, .ls-zone__label',
            )) {
              if (!e.checkVisibility({ opacityProperty: true })) continue;
              const r = edges(e);
              const far = Math.max(
                view.left - r.left,
                r.right - view.right,
                view.top - r.top,
                r.bottom - view.bottom,
              );
              const what = `${where}, side ${String(k)}: ${String(e.getAttribute('class'))} "${e.textContent.slice(0, 20)}"`;
              if (far > 0.5) parts.push(`${what} is cut by ${String(Math.round(far))}`);
              if (!e.matches('.ls-node__name')) continue;
              const text = e as SVGTextElement;
              small = Math.min(
                small,
                (parseFloat(getComputedStyle(e).fontSize) * r.height) / text.getBBox().height,
              );
              const node = edges(e.closest('.ls-node')?.querySelector('.ls-node__box') as Element);
              if (r.right > node.right - 2) parts.push(`${what} is longer than its node`);
            }
          });
        scenes.forEach((scene, k) => {
          const box = scene.parentElement as Element;
          if (!box.checkVisibility()) return;
          const line = (runs[k] as Run).timelineAt(at - 1);
          const last = line?.steps[at - 1]?.intents.findLast(
            (i) => i.kind === 'travel' && i.to !== 'mid',
          );
          const id = last?.target.split(/[:/#]/)[1];
          const message = line?.frames[at]?.messages.get(id ?? '');
          const to = line?.spec.edges.find((e) => e.id === message?.edge)?.to;
          const view = box.getBoundingClientRect();
          /** How far an edge of the window cuts `e`, in px: 0 when it is whole in it or all out. */
          const cut = (e: Element): number => {
            const r = e.getBoundingClientRect();
            const away =
              r.right <= view.left ||
              r.left >= view.right ||
              r.bottom <= view.top ||
              r.top >= view.bottom;
            return away
              ? 0
              : Math.max(
                  view.left - r.left,
                  r.right - view.right,
                  view.top - r.top,
                  r.bottom - view.bottom,
                );
          };
          if (to === undefined) return;
          seen += 1;
          const got = `[data-id="packet:${String(id)}"]`;
          for (const e of scene.querySelectorAll(
            `[data-id="chip:${to}"] .ls-chip__box, ${got} .ls-packet__shape, ${got} .ls-tag`,
          ))
            if (e.checkVisibility({ opacityProperty: true }) && cut(e) > 0.5)
              cuts.push(`${where}, side ${String(k)}: ${String(e.getAttribute('class'))} ${to}`);
          const out = (e: Element | null | undefined): number => {
            const r = e?.getBoundingClientRect();
            return r
              ? Math.max(
                  view.left - r.left,
                  r.right - view.right,
                  view.top - r.top,
                  r.bottom - view.bottom,
                )
              : 1 / 0;
          };
          // Below 768 px the camera goes with the one run that shows, as on the lesson page
          // (CAM-14): the window can end on a place that changed after the last message. It holds
          // a node of the step.
          if (tab) {
            const lit = [...scene.querySelectorAll('.ls-node:not(.ls-dim) .ls-node__box')];
            if (!lit.some((e) => out(e) <= 0.5)) nodes.push(`${where}: no node of the step`);
            return;
          }
          for (const part of ['.ls-node__box', '.ls-node__name']) {
            const far = out(scene.querySelector(`[data-id="node:${to}"] ${part}`));
            if (far > 0.5) nodes.push(`${where}, side ${String(k)}: ${to} ${part} ${String(far)}`);
          }
        });
      }
    }
    const stage = el.querySelector('.ls-stage') as Element;
    const source = [...stage.children].filter((e) => e.checkVisibility()).map(name);
    const order = [...stage.children]
      .filter((e) => e.checkVisibility())
      .sort((x, y) => edges(x).top - edges(y).top || edges(x).left - edges(y).left)
      .map(name);
    const follow =
      document.querySelector('.ls-controls [data-view="follow"]')?.getAttribute('aria-pressed') ??
      null;
    return {
      wide,
      labels,
      views,
      nodes,
      seen,
      windows,
      cuts,
      parts,
      moved,
      name: small,
      apart,
      uneven,
      order,
      source,
      follow,
    };
  });
};

for (const url of pages)
  for (const [width, height] of SIZES)
    test(`compare mode fits ${String(width)} px: ${url}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
      const fit = await measure(page);
      await expect(page.locator('sd-player')).toHaveAttribute(
        'data-compare',
        width < 768 ? 'tabs' : 'wide',
      );
      expect(fit.windows, 'two scenes show from 768 px').toBe(width < 768 ? 1 : 2);
      expect(fit.wide, 'nothing scrolls or overflows sideways').toEqual([]);
      expect(fit.labels, 'no label is cut').toEqual([]);
      expect(fit.views, 'the two scenes have one view (CMP-5)').toEqual([]);
      const camera = html(url).includes('has-camera');
      if (camera || width >= 1240) {
        expect(fit.nodes, 'the receiving node is in both windows').toEqual([]);
        expect(fit.cuts, 'no edge cuts the chip of that node, or the slip it got').toEqual([]);
      }
      expect(fit.seen, 'the lesson has steps with a receiving node').toBeGreaterThan(0);
      // The scene of the sample lesson keeps 486 px of height on a phone, which needs 750 px (CMP-2).
      if (camera || width >= 768)
        expect(fit.apart, 'the scenes and the deck show together (CMP-2)').toEqual([]);
      expect(fit.uneven, 'the two bars have one height, the two scenes one line').toEqual([]);
      expect(fit.order, 'the document order is the visual order (CMP-11)').toEqual(fit.source);
      const kinds = fit.source.map((part) => part.split(' ')[0]);
      expect(kinds, 'the scenes, then the deck, then what sums up').toEqual(
        width < 768
          ? ['div.ls-cmp-tabs', 'section.ls-cmp-side', 'div.ls-transport', 'div.ls-cmp-summary']
          : [
              'section.ls-cmp-side',
              'section.ls-cmp-side',
              'div.ls-transport',
              'table.ls-cmp-strip',
            ],
      );
      expect(fit.follow, 'a pair of designs starts with Follow off (CAM-12)').toBe(
        camera ? 'false' : null,
      );
      if (width < 1240) return;
      expect(fit.parts, 'every node, name, chip, slip and tag is whole (CMP-2)').toEqual([]);
      expect(fit.moved, 'the view is the whole scene').toEqual([]);
      expect(fit.name, 'no name is under 10 px (CMP-12)').toBeGreaterThanOrEqual(10);
    });

/** The place of each part of compare mode in the stage card, and the sideways scroll of the page. */
const boxes = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    // The camera and the scale follow the size of the scenes in the next frames.
    for (let i = 0; i < 10; i += 1) await new Promise((done) => requestAnimationFrame(done));
    const stage = document.querySelector('.ls-stage') as Element;
    const from = stage.getBoundingClientRect();
    const root = document.documentElement;
    return [
      `sideways: ${String(root.scrollWidth - root.clientWidth)}`,
      ...[
        stage,
        ...stage.querySelectorAll(
          ':scope > *, .ls-cmp-side > *, .ls-cmp-summary > *, .ls-scene-scroll > *',
        ),
      ]
        // The first-play button leaves for good with the first use of the player.
        .filter((e) => !e.matches('[data-first-play]'))
        .map((e) => {
          const r = e.getBoundingClientRect();
          const place = e.checkVisibility()
            ? [r.left - from.left, r.top - from.top, r.width, r.height].map((n) => n.toFixed(1))
            : ['hidden'];
          return `${String(e.getAttribute('class'))}: ${place.join(' ')}`;
        }),
    ];
  });

for (const path of [
  'e5-stand-in-processing/',
  'b3-isolation-levels-and-balances/azure/',
  'd1-dual-writes-outbox-cdc/',
])
  for (const [width, height] of [
    [375, 667],
    [1280, 680],
    [1920, 950],
  ] as const)
    test(`compare mode has the same layout each time it opens, ${String(width)} px: ${path}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto(`/en/lessons/${path}`);
      await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
      const off = await boxes(page);
      await setCompare(page);
      const first = await boxes(page);
      expect(first[0]).toBe('sideways: 0');
      await setCompare(page, false);
      expect(await boxes(page), 'off again').toEqual(off);
      await setCompare(page);
      expect(await boxes(page), 'on again').toEqual(first);
      // Off and on in the other layout, then back to this width.
      await page.setViewportSize({ width: width < 768 ? 1280 : 375, height });
      await setCompare(page, false);
      await setCompare(page);
      await page.setViewportSize({ width, height });
      expect(await boxes(page), 'after a change of width').toEqual(first);
      await page.evaluate(() => document.querySelector('.bench')?.requestFullscreen());
      const full = await boxes(page);
      await setCompare(page, false);
      await setCompare(page);
      expect(await boxes(page), 'on again in full screen').toEqual(full);
      await page.evaluate(() => document.exitFullscreen());
      expect(await boxes(page), 'after full screen').toEqual(first);
    });

// The end of B1 step 5 gives a bar one more line as step 6 starts: the two scenes get lower.
test('a step that makes the scenes lower does not cut the move of the camera', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/en/lessons/b1-idempotency-keys/');
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await setCompare(page);
  const { heights, moves, cut } = await page.evaluate(async () => {
    interface Play {
      seek(position: number): void;
      play(): Promise<void>;
      pause(): void;
      on(type: string, listener: () => void): () => void;
    }
    const el = document.querySelector('sd-player') as unknown as {
      player: Play;
    };
    const frames = async (n: number): Promise<void> => {
      for (let i = 0; i < n; i++) await new Promise((done) => requestAnimationFrame(done));
    };
    el.player.seek(4);
    await frames(30);
    const box = document.querySelector('.ls-scene-scroll') as HTMLElement;
    const before = box.clientHeight;
    let moves = 0;
    let cut = 0;
    for (const scene of document.querySelectorAll('.ls-scene')) {
      const animate = scene.animate.bind(scene);
      scene.animate = (keyframes, options) => {
        if ((options as KeyframeAnimationOptions).duration) moves += 1;
        else if (scene.getAnimations().some((a) => a.playState === 'running')) cut += 1;
        return animate(keyframes, options);
      };
    }
    const next = new Promise<void>((done) => {
      let ended = 0;
      el.player.on('step-complete', () => {
        if (++ended === 2) done();
      });
    });
    void el.player.play();
    await next;
    el.player.pause();
    return { heights: [before, box.clientHeight], moves, cut };
  });
  expect(heights[1], 'the scene is lower').toBeLessThan(heights[0] as number);
  expect(moves, 'one move of each scene in each step').toBe(4);
  expect(cut, 'no cut while a move is on its way').toBe(0);
});

// CMP-12 makes the slips larger after the scene gives them their places. A slip with a long word
// (NEP-23) must still be clear of the slip beside it, of the tags of the others and of the badges. Two
// slips one above the other can touch by 2 px (E5 step 1), because a short slip is higher than its place.
for (const [lesson, steps] of [
  ['b5-holds-and-available-balance', [1]],
  ['c2-consistency-for-balances', [2, 6]],
  ['d7-data-formats', [1]],
  ['e1-circuit-breaker-bulkhead', [1]],
  ['e2-rate-limiting-open-banking', [1, 2]],
  ['e5-stand-in-processing', [1, 3]],
  ['g1-reconciliation', [1]],
] as const)
  test(`${lesson} at 1280 px: a slip with a long word covers no badge and no slip`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto(`/en/lessons/${lesson}/`);
    await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
    await setCompare(page);
    const { seen, covers } = await page.evaluate(async (steps) => {
      const el = document.querySelector('sd-player') as unknown as {
        player: { seek(position: number): void };
        compare: { side: { seek(position: number): void } };
      };
      const covers: string[] = [];
      let seen = 0;
      const over = (a: Element, b: Element, high = 1): boolean => {
        const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
        return (
          Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 &&
          Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > high
        );
      };
      for (const step of steps) {
        el.player.seek(step);
        el.compare.side.seek(step);
        for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
        for (const scene of document.querySelectorAll('.ls-scene'))
          for (const slip of scene.querySelectorAll('.ls-packet--long')) {
            seen += 1;
            const [shape, label] = ['shape', 'label'].map(
              (part) => slip.querySelector(`.ls-packet__${part}`) as Element,
            ) as [Element, Element];
            const say = (e: Element): void => {
              covers.push(
                `step ${String(step)}: ${label.textContent}, ${String(e.getAttribute('class'))}`,
              );
            };
            for (const e of scene.querySelectorAll('.ls-order')) if (over(shape, e)) say(e);
            for (const e of scene.querySelectorAll('.ls-packet__shape'))
              if (e !== shape && over(shape, e, 4)) say(e);
            for (const e of scene.querySelectorAll('.ls-tag')) if (over(label, e)) say(e);
          }
      }
      return { seen, covers };
    }, steps);
    expect(seen, 'slips with a long word').toBeGreaterThan(0);
    expect(covers).toEqual([]);
  });

test('the test has lessons to look at', () => {
  expect(pages.length).toBeGreaterThanOrEqual(10);
  expect(pages.filter((url) => !html(url).includes('has-camera')).length).toBeGreaterThan(0);
});
