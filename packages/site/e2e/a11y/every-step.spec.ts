// Every step of every built lesson that has goldens, in real Chromium (P0-43, #166 item 3, #206).
// It replaces the manual captures of ST-38 and generalises the B1 reduced-stills spec of #180
// (reduced-stills.spec.ts, which keeps the per-message checks of B1 that need its trace).
//
// Which lessons: every `lessons/<id>/` that has a `golden/` folder and whose `lesson.toml` status
// is not `draft`, because the site builds only those. Today that is the toy lesson, A1, A2, B1,
// B2, B3, B5, B7, C1, C2, C4, D1, D2, D3, D4, D6, D7, E1, E2, E5, G1, G3 and G4. A lesson with goldens that is still a draft has no
// page, so this spec does not render it; the spec asserts that, so a lesson that is published is drawn the day it
// is built, with no list to update.
//
// For each lesson page, at scene scale 1 (a 1920 px window) and 0.72 (375 px), in Sheet and Vault,
// with `prefers-reduced-motion` set and not set, the spec seeks to every step and, on the settled
// frame, asserts:
// - no overlap: no two node boxes, no two packets, and no two text labels (node names, zone
//   labels, chips, tags, stamps, packet labels, edge badges, order badges, table cells) cover each
//   other, and no label other than its own packet's is covered by a packet;
// - element counts: at most 9 nodes and 12 edges (NEP-31), 400 SVG elements (PERF-1), four
//   packets (NEP-32), and at most 12 animations running at the moment of the seek (MOT-13);
// - reduced motion: each packet has its order badge (A11Y-3), no badge covers a node, packet,
//   tag, stamp or other badge, every badge lies inside the scene, no animation runs longer
//   than 120 ms (A11Y-2); with motion on, no order
//   badge is drawn.
// Defects found on main (KNOWN, below) are asserted by name: the case must show exactly those
// defects and nothing else. Runtime: about 30 s on two workers, 63 tests, one page load per test and one seek per step.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, fast, test } from '../support/fixtures.ts';
import { liftPageWidth } from '../support/full-scale.ts';
import { readLessonToml } from '../support/lesson-toml.ts';

const LESSONS = new URL('../../../../lessons/', import.meta.url);
const THEMES = ['sheet', 'vault'] as const;
const MOTION = ['reduce', 'no-preference'] as const;
/** Window widths that give scene scale 1 (with the page's width limit lifted) and 0.72 (ID-5). */
const SCALES = [
  { scale: 1, width: 1920 },
  { scale: 0.72, width: 375 },
] as const;
const LIMITS = { nodes: 9, edges: 12, svg: 400, packets: 4, animating: 12, reducedMs: 120 };

interface Source {
  readonly id: string;
  readonly status: string;
}

/** The lessons that have goldens, with their status. */
function withGoldens(): Source[] {
  return readdirSync(LESSONS, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(new URL(`${d.name}/golden/`, LESSONS)))
    .map((d) => {
      const toml = readLessonToml(
        readFileSync(fileURLToPath(new URL(`${d.name}/lesson.toml`, LESSONS)), 'utf8'),
      ) as { status?: string };
      return { id: d.name, status: toml.status ?? '' };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

const all = withGoldens();
const built = all.filter((l) => l.status !== 'draft');
const drafts = all.filter((l) => l.status === 'draft');

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
interface Mark {
  readonly kind: string;
  readonly id: string;
  /** The packet a mark belongs to, or the empty string. */
  readonly owner: string;
  readonly box: Rect;
}
interface Frame {
  readonly scale: number;
  readonly scene: Rect;
  readonly svg: number;
  readonly nodes: number;
  readonly edges: number;
  readonly packetIds: string[];
  /** The packets on their way when the step began. */
  readonly earlierIds: string[];
  readonly orderIds: string[];
  readonly marks: Mark[];
  readonly boxes: Mark[];
  readonly packets: Mark[];
}

async function open(
  page: Page,
  id: string,
  theme: (typeof THEMES)[number],
  motion: (typeof MOTION)[number],
  width: number,
): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
    // The geometry is checked at the scene's own scale: with Follow off the camera stays at zoom 1.
    // camera.spec.ts checks the scene as the camera shows it.
    window.localStorage.setItem('sda-follow', 'false');
  }, theme);
  await page.emulateMedia({
    reducedMotion: motion,
    colorScheme: theme === 'vault' ? 'dark' : 'light',
  });
  await page.goto(`/en/lessons/${id}/`);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  if (width > 1200) await liftPageWidth(page);
  await fast(page);
}

/** Seek to `position`; return the number of animations running right after it. */
async function seek(page: Page, position: number): Promise<number> {
  const running = await page.evaluate((to) => {
    (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(to);
    return document.getAnimations().filter((a) => a.playState === 'running').length;
  }, position);
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
  return running;
}

async function frame(page: Page): Promise<Frame> {
  return page.evaluate(() => {
    const host = document.querySelector('sd-player') as unknown as {
      player: {
        position: number;
        timelineAt(i: number): { frames: { packets: Map<string, unknown> }[] } | null;
      };
    };
    const at = host.player.position;
    const svg = document.querySelector('sd-player svg.ls-scene');
    if (!svg) throw new Error('no scene');
    const rect = (el: Element): Rect => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    const hidden = (el: Element): boolean => {
      for (let e: Element | null = el; e && e !== svg; e = e.parentElement)
        if (Number(getComputedStyle(e).opacity) === 0) return true;
      return false;
    };
    // Twins (`old:` and `failed:` ids) are crossfade copies, not marks of the still.
    const twin = (el: Element): boolean =>
      /^(old|failed):/.test(el.closest('[data-id]')?.getAttribute('data-id') ?? '') ||
      el.closest('.ls-node--twin') !== null;
    const live = (el: Element): boolean => !hidden(el) && !twin(el);
    const bare = (s: string | null, p: RegExp): string => (s ?? '').replace(p, '');
    const marks: Mark[] = [];
    const add = (sel: string, kind: string): void => {
      for (const el of svg.querySelectorAll(sel)) {
        if (!live(el)) continue;
        const packet = el.closest('.ls-packet');
        const r = rect(el);
        if (r.w === 0 && r.h === 0) continue;
        marks.push({
          kind,
          id: el.closest('[data-id]')?.getAttribute('data-id') ?? kind,
          owner: bare(packet?.getAttribute('data-id') ?? null, /^packet:/),
          box: r,
        });
      }
    };
    add('.ls-node__name', 'node-name');
    add('.ls-zone__label', 'zone-label');
    // NEP-7a: a chip hangs on the node's top edge and its reference is in the row under the name,
    // so each is a mark of its own, not the box around both.
    add('.ls-chip__box', 'chip');
    add('.ls-chip__ref', 'chip-ref');
    add('.ls-tag', 'tag');
    add('.ls-packet > .ls-stamp', 'stamp');
    add('.ls-packet__label', 'packet-label');
    add('.ls-edge__badge', 'edge-badge');
    add('.ls-order', 'order');
    add('.ls-table__head', 'table-head');
    add('.ls-table__cell', 'table-cell');
    const boxes: Mark[] = [...svg.querySelectorAll('.ls-node:not(.ls-node--twin)')]
      .filter(live)
      .map((el) => ({
        kind: 'node',
        id: el.getAttribute('data-id') ?? 'node',
        owner: '',
        box: rect(el.querySelector('.ls-node__box') ?? el),
      }));
    const packets: Mark[] = [...svg.querySelectorAll('.ls-packet')].filter(live).map((el) => ({
      kind: 'packet',
      id: bare(el.getAttribute('data-id'), /^packet:/),
      owner: bare(el.getAttribute('data-id'), /^packet:/),
      box: rect(el.querySelector('.ls-packet__shape') ?? el),
    }));
    const edges = [...svg.querySelectorAll('.ls-edge')];
    return {
      scale: svg.getBoundingClientRect().width / 1200,
      scene: rect(svg),
      svg: svg.querySelectorAll('*').length,
      nodes: svg.querySelectorAll('.ls-node:not(.ls-node--twin)').length,
      edges: edges.length,
      packetIds: packets.map((p) => p.id),
      earlierIds: [
        ...((host.player.timelineAt(at - 1)?.frames[at - 1]?.packets.keys() ??
          []) as Iterable<string>),
      ],
      orderIds: [...svg.querySelectorAll('.ls-order')]
        .filter(live)
        .map((o) => bare(o.getAttribute('data-id'), /^order:packet:/)),
      marks,
      boxes,
      packets,
    };
  });
}

/** Overlap of two client boxes, with half a pixel of slack for anti-aliased edges. */
function overlaps(a: Rect, b: Rect): boolean {
  const e = 0.5;
  return a.x < b.x + b.w - e && b.x < a.x + a.w - e && a.y < b.y + b.h - e && b.y < a.y + a.h - e;
}

function inside(inner: Rect, outer: Rect): boolean {
  const e = 0.5;
  return (
    inner.x >= outer.x - e &&
    inner.y >= outer.y - e &&
    inner.x + inner.w <= outer.x + outer.w + e &&
    inner.y + inner.h <= outer.y + outer.h + e
  );
}

/** The failures of one frame, as sentences; empty when the step is clean. */
function problems(f: Frame, reduced: boolean): string[] {
  const out: string[] = [];
  const say = (ok: boolean, text: string): void => {
    if (!ok) out.push(text);
  };
  say(f.nodes <= LIMITS.nodes, `${String(f.nodes)} nodes (NEP-31: ${String(LIMITS.nodes)})`);
  say(f.edges <= LIMITS.edges, `${String(f.edges)} edges (NEP-31: ${String(LIMITS.edges)})`);
  say(f.svg <= LIMITS.svg, `${String(f.svg)} SVG elements (PERF-1: ${String(LIMITS.svg)})`);
  say(
    f.packetIds.length <= LIMITS.packets,
    `${String(f.packetIds.length)} packets (NEP-32: ${String(LIMITS.packets)})`,
  );
  for (let i = 0; i < f.boxes.length; i++)
    for (let j = i + 1; j < f.boxes.length; j++) {
      const a = f.boxes[i];
      const b = f.boxes[j];
      if (a && b) say(!overlaps(a.box, b.box), `nodes ${a.id} and ${b.id} overlap`);
    }
  for (let i = 0; i < f.packets.length; i++)
    for (let j = i + 1; j < f.packets.length; j++) {
      const a = f.packets[i];
      const b = f.packets[j];
      if (a && b) say(!overlaps(a.box, b.box), `packets ${a.id} and ${b.id} overlap`);
    }
  for (let i = 0; i < f.marks.length; i++) {
    const a = f.marks[i];
    if (!a) continue;
    // A mark is clear of every packet but its own.
    for (const p of f.packets)
      if (p.id !== a.owner)
        say(!overlaps(a.box, p.box), `${a.kind} ${a.id} covered by packet ${p.id}`);
    for (let j = i + 1; j < f.marks.length; j++) {
      const b = f.marks[j];
      if (!b) continue;
      // Parts of one table or one node card sit side by side by design: compare marks of
      // different owners and kinds of different groups only.
      if (a.id === b.id && a.kind !== 'order') continue;
      say(!overlaps(a.box, b.box), `${a.kind} ${a.id} and ${b.kind} ${b.id} overlap`);
    }
  }
  if (reduced) {
    // Each message of the step has a badge. A late packet that an earlier step sent, and that was
    // still on its way when this step began, is not a message of the step: it has none.
    for (const id of f.packetIds)
      if (f.earlierIds.includes(id))
        say(
          !f.orderIds.includes(id),
          `packet ${id} of an earlier step has an order badge (A11Y-3)`,
        );
      else say(f.orderIds.includes(id), `packet ${id} has no order badge (A11Y-3)`);
    for (const m of f.marks.filter((x) => x.kind === 'order')) {
      say(inside(m.box, f.scene), `order badge ${m.id} outside the scene`);
      for (const n of f.boxes) say(!overlaps(m.box, n.box), `order badge ${m.id} on node ${n.id}`);
    }
  } else say(f.orderIds.length === 0, `order badges drawn with motion on: ${f.orderIds.join()}`);
  return out;
}

test('lessons with goldens: the built ones are drawn, the drafts are not built', async ({
  page,
}) => {
  expect(built.length, 'at least the toy and B1 are built').toBeGreaterThanOrEqual(2);
  for (const l of built) {
    const r = await page.goto(`/en/lessons/${l.id}/`);
    expect(r?.status(), `${l.id} page`).toBe(200);
  }
  for (const l of drafts) {
    const r = await page.goto(`/en/lessons/${l.id}/`);
    // Drafts are checked by `sdc check` and `sdc build`, not drawn here: the site has no page.
    expect(r?.status(), `${l.id} is a draft with goldens and has no page`).toBe(404);
  }
  test.info().annotations.push({
    type: 'drafts-not-rendered',
    description: drafts.map((l) => l.id).join(', '),
  });
});

/**
 * Defects the spec found on main, filed by the lead, each a pattern over the failure sentences of
 * `problems`. #212 (a resting packet over the receiving node's name or chip), #214 (two packets at
 * rest on one spot) and #215 (the dropped packet over the edge badges) are fixed by A11Y-33
 * (P0-28) and left this list. D2 (#213, the "services" zone label under a badge at scale 0.72) is
 * fixed by NEP-19 (P1-151): the label is at the right end of its band, clear of the edges. So the
 * list is empty. A new defect gets a row here only with its own issue.
 */
const DEFECTS: Readonly<Record<string, { readonly issue: number; readonly sentence: RegExp }>> = {};

/**
 * Steps whose settled frame has a known defect, as `[lesson, scale, motion, step, defects]` (both
 * themes). A row's test runs the normal checks and then requires: every listed defect appears,
 * and nothing else fails. So another failure on the frame still fails the test, and the day a
 * defect is fixed the test fails and says to remove it from this list.
 */
const KNOWN: readonly (readonly [string, number, string, number, string])[] = [];
const known = (
  lesson: string,
  scale: number,
  motion: string,
  position: number,
): string | undefined =>
  KNOWN.find((k) => k[0] === lesson && k[1] === scale && k[2] === motion && k[3] === position)?.[4];

/** Seek to each position and return what is wrong on the settled frame. */
async function run(
  page: Page,
  lesson: string,
  scale: number,
  motion: (typeof MOTION)[number],
  positions: readonly number[],
): Promise<string[]> {
  const failures: string[] = [];
  for (const position of positions) {
    const running = await seek(page, position);
    const where = `${lesson} step ${String(position)}`;
    if (running > LIMITS.animating)
      failures.push(`${where}: ${String(running)} animations at once (MOT-13)`);
    const f = await frame(page);
    expect(f.scale, 'scene scale').toBeCloseTo(scale, 2);
    for (const p of problems(f, motion === 'reduce')) failures.push(`${where}: ${p}`);
  }
  if (motion === 'reduce') {
    const long = await page.evaluate((max) => {
      return document
        .getAnimations()
        .filter((a) => Number(a.effect?.getComputedTiming().duration ?? 0) > max).length;
    }, LIMITS.reducedMs);
    if (long > 0)
      failures.push(`${String(long)} animations longer than ${String(LIMITS.reducedMs)} ms`);
  }
  return failures;
}

async function stepCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (document.querySelector('sd-player') as unknown as { player: { stepCount: number } }).player
        .stepCount,
  );
}

for (const lesson of built) {
  for (const motion of MOTION) {
    for (const theme of THEMES) {
      for (const { scale, width } of SCALES) {
        const how = `${lesson.id}: scale ${String(scale)}, ${theme}, ${
          motion === 'reduce' ? 'reduced motion' : 'full motion'
        }`;
        test(`every step, ${how}`, async ({ page }) => {
          await open(page, lesson.id, theme, motion, width);
          const count = await stepCount(page);
          expect(count, 'the lesson has steps').toBeGreaterThan(0);
          const positions = Array.from({ length: count }, (_, i) => i + 1).filter(
            (p) => known(lesson.id, scale, motion, p) === undefined,
          );
          const failures = await run(page, lesson.id, scale, motion, positions);
          expect(failures, failures.join('\n')).toEqual([]);
        });
        for (const [l, s, m, position, defects] of KNOWN) {
          if (l !== lesson.id || s !== scale || m !== motion) continue;
          test(`known defect ${defects}, step ${String(position)}, ${how}`, async ({ page }) => {
            await open(page, lesson.id, theme, motion, width);
            const failures = await run(page, lesson.id, scale, motion, [position]);
            const wanted = defects.split('+').map((d) => {
              const defect = DEFECTS[d];
              if (!defect) throw new Error(`KNOWN names ${d}, which DEFECTS does not define`);
              return { id: d, ...defect };
            });
            const sentence = (f: string): string => f.replace(/^\S+ step \d+: /, '');
            for (const d of wanted)
              expect(
                failures.some((f) => d.sentence.test(sentence(f))),
                `${d.id} (#${String(d.issue)}) no longer appears at ${lesson.id} step ${String(position)}: remove it from KNOWN`,
              ).toBe(true);
            const rest = failures.filter((f) => !wanted.some((d) => d.sentence.test(sentence(f))));
            expect(rest, rest.join('\n')).toEqual([]);
          });
        }
      }
    }
  }
}
