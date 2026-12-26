// Reduced-motion stills in real Chromium (#157 items 1 and 3 to 6, A11Y-1 to A11Y-5, NEP-30,
// NEP-32). B1 is a draft, so the site does not build its page: the spec loads B1 from its
// source (lesson.toml and the committed golden traces) into the player of the toy lesson page,
// one scenario at a time with the steps that play it, as the lesson page will (#146). Every B1
// step is drawn at scene scale 1 and 0.72, in Sheet and in Vault, under reduced motion, and the
// still is checked from the drawn page:
// - each message of the step rests at its route's `to` end (a dropped one at the midpoint) with
//   its amount tag, key tag and retry stamp; at most four packets show: a dropped one first,
//   then a resend with its stamp 2, then the last messages;
// - each route the step used is lit, and each order badge sits at its own route's `from` end
//   (within 20 px of its line, or on its own packet's row; PAIR_EXCEPTIONS pins the few cases of
//   the A11Y-33 exception), on
//   its own side of the 56 px pair (app-to-gateway and gateway-to-app);
// - no order badge or edge badge (cross, hourglass) is covered by a packet or its tags;
// - the order badge of the dropped reply (gateway-to-app, in reply-lost, reply-stored and
//   alt-unique-reference) sits on its packet's tag row, centred on it and 4 px after its last
//   tag, and covers no tag, edge badge, node or other badge (ruling on #180);
// - the key table's row keeps its key tag at scale 0.72.
// The toy page itself is checked the same way through the real transport: a played step ends
// on the frame a seek shows.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import type { Lesson, Trace, TraceEvent } from '@sda/player/core';
import { readLessonToml } from '../support/lesson-toml.ts';
import { expect, test } from '../support/fixtures.ts';
import { liftPageWidth } from '../support/full-scale.ts';

const PAGE = '/en/lessons/toy-request-response/';
const B1 = new URL('../../../../lessons/b1-idempotency-keys/', import.meta.url);
const THEMES = ['sheet', 'vault'] as const;
/** Window widths that give scene scale 1 (with the page's width limit lifted) and 0.72 (ID-5). */
const SCALES = [
  { scale: 1, width: 1920 },
  { scale: 0.72, width: 375 },
] as const;
/** NEP-32. */
const VISIBLE_MAX = 4;
/** The 56 px pair of the B1 scene (scene spec, Edges). */
const PAIR = ['app-to-gateway', 'gateway-to-app'];
/** How far (px) a pair badge may sit from its own line at the `from` end (A11Y-3, A11Y-33). */
const FROM_END_NEAR = 20;
/** The steps whose dropped reply carries its order badge on its packet's tag row (ruling on #180). */
const ATTACHED = ['reply-lost', 'reply-stored', 'alt-unique-reference'];
/**
 * The (scenario, step, message) cases that use the one exception to the strict pair-badge rule
 * (wave 2 ruling 2, A11Y-33). A case outside this set must meet the strict rule.
 */
const PAIR_EXCEPTIONS: readonly string[] = [
  'naive-reply-lost/reply-lost/m1',
  'unique-reference-reply-lost/alt-unique-reference/m1',
  'unique-reference-reply-lost/alt-unique-reference/m7',
];
/**
 * Known defects of the strict pair-badge rule, by `scenario/step/message@scale`, each citing its
 * issue. They are not exceptions: they stay red in the issue until fixed. The list is empty: #233 is
 * fixed by the placement of short routes (P1-151).
 */
const KNOWN_PAIR_DEFECTS: Record<string, string> = {};
function exceptionKey(still: Still, msg: string): string {
  return `${still.step.scenario}/${still.step.id}/${msg}`;
}
/** How far (client px) along a row from a packet's box a badge still reads as on that row. */
const ROW_REACH = 28;
/** One device px of gap is TAG_GAP: the sprites are drawn at 1 / scale, so client px match. */
const TAG_GAP = 4;
/** How far (client px) past its route's end a packet may rest on a short route (A11Y-33). */
const REST_PAST = 4;

interface B1Step {
  readonly id: string;
  readonly part: string;
  readonly scenario: string;
}

const source = readLessonToml(readFileSync(fileURLToPath(new URL('lesson.toml', B1)), 'utf8'));
const lesson = source as unknown as Lesson & {
  readonly parts: Record<string, { readonly scenario?: string } | undefined>;
};
/** The scenario each part plays: its own, else the fix scenario (#146, #161). */
function scenarioOf(part: string): string {
  const own = lesson.parts[part]?.scenario ?? lesson.parts['fix']?.scenario;
  if (own === undefined) throw new Error(`no scenario for part ${part}`);
  return own;
}
const steps: B1Step[] = lesson.steps.map((s) => ({
  id: s.id,
  part: s.part,
  scenario: scenarioOf(s.part),
}));
function trace(scenario: string): Trace {
  return JSON.parse(
    readFileSync(fileURLToPath(new URL(`golden/${scenario}.snap.json`, B1)), 'utf8'),
  ) as Trace;
}

/** One message of a step, as the still must show it. */
interface Message {
  readonly msg: string;
  readonly edge: string;
  readonly dropped: boolean;
  readonly amount: string | null;
  readonly key: string | null;
  readonly attempt: number;
}

/** What one B1 step must show: its scenario's lesson, its position there and its messages. */
interface Still {
  readonly step: B1Step;
  readonly lesson: Lesson;
  readonly trace: Trace;
  readonly position: number;
  readonly messages: readonly Message[];
  readonly keyRows: boolean;
}

/**
 * The events each step of one run holds (K-18): the first step opens at the run's first event, a
 * step holds the events from its marker to the next step's, and a step bound to a marker an
 * earlier step holds holds none. The spec does not import the player's scheduler, whose module needs
 * generated types that the e2e job does not build.
 */
function bounds(own: readonly B1Step[], t: Trace): [number, number][] {
  const markers: number[] = [];
  let from = 0;
  for (const step of own) {
    const marker = lesson.steps.find((s) => s.id === step.id)?.marker;
    const at = t.events.findIndex((e) => e.seq >= from && e.marker === marker);
    markers.push(at < 0 ? t.events.length : at);
    if (at >= 0) from = at;
  }
  return markers.map((m, k) => {
    const start = k === 0 ? 0 : m;
    if (k > 0 && m === markers[k - 1]) return [m, m];
    // A later step bound to a marker an earlier step already holds is empty, so it ends nothing:
    // the first step of a run whose next step shares its marker runs on past it.
    const next =
      markers.slice(k + 1).find((n, j) => n > start && !markers.slice(0, k + 1 + j).includes(n)) ??
      t.events.length;
    return [start, next];
  });
}

/** A minor-unit amount as the scene writes it, for the two-decimal currencies of B1. */
function amountText(m: { readonly minor: string; readonly currency: string }): string {
  const digits = m.minor.padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)} ${m.currency}`;
}

function stills(): Still[] {
  return steps.map((step) => {
    const own = steps.filter((s) => s.scenario === step.scenario);
    const l = { ...lesson, steps: lesson.steps.filter((s) => own.some((o) => o.id === s.id)) };
    const t = trace(step.scenario);
    const index = own.findIndex((o) => o.id === step.id);
    const [first, end] = bounds(own, t)[index] ?? [0, 0];
    const events = t.events.slice(first, end);
    const messages = events
      .filter((e): e is Extract<TraceEvent, { kind: 'send' }> => e.kind === 'send')
      .map((e) => ({
        msg: e.payload.msg,
        edge: e.edge,
        dropped: events.some((d) => d.kind === 'drop' && d.payload.msg === e.payload.msg),
        amount: e.payload.amount ? amountText(e.payload.amount) : null,
        key: e.payload.key ?? null,
        attempt: e.payload.attempt ?? 1,
      }));
    const keyRows = t.events
      .slice(0, end)
      .some((e) => e.kind === 'row-insert' && e.actor === 'keys');
    return { step, lesson: l, trace: t, position: index + 1, messages, keyRows };
  });
}

/** The packets the still keeps (NEP-32): a resend or ghost first, then the latest messages. */
function kept(messages: readonly Message[]): Message[] {
  const chosen = new Set<Message>();
  // A dropped packet stays at its midpoint whatever else rests, so it takes its place first.
  for (const m of messages) if (chosen.size < VISIBLE_MAX && m.dropped) chosen.add(m);
  for (const m of messages) if (chosen.size < VISIBLE_MAX && m.attempt > 1) chosen.add(m);
  for (let n = messages.length - 1; n >= 0 && chosen.size < VISIBLE_MAX; n--) {
    const m = messages[n];
    if (m) chosen.add(m);
  }
  return messages.filter((m) => chosen.has(m));
}

async function open(page: Page, theme: (typeof THEMES)[number], width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript((t) => {
    window.localStorage.setItem('sda-theme', t);
  }, theme);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(PAGE);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  if (width > 1200) await liftPageWidth(page);
}

/** Load one scenario of B1 into the page's player and seek to `position`. */
async function show(page: Page, still: Still): Promise<void> {
  await page.evaluate(
    ({ l, t, p }) => {
      const el = document.querySelector('sd-player') as unknown as {
        player: { lesson: { id?: string; steps: { id: string }[] } | undefined };
        load(input: { lesson: unknown; trace: unknown }): void;
        seek(position: number): void;
      };
      const current = el.player.lesson;
      const same =
        current?.id === l.id &&
        current.steps.map((s) => s.id).join() === l.steps.map((s) => s.id).join();
      if (!same) el.load({ lesson: l, trace: t });
      el.seek(p);
    },
    {
      l: still.lesson as unknown as { id: string; steps: { id: string }[] },
      t: still.trace,
      p: still.position,
    },
  );
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
}

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** What the drawn scene shows, in scene px for anchors and in client px for boxes. */
interface Drawn {
  readonly scale: number;
  readonly packets: Record<
    string,
    {
      at: [number, number];
      box: Rect;
      shape: Rect;
      tags: Rect[];
      amount: string | null;
      key: string | null;
      stamp: string | null;
    }
  >;
  readonly orders: Record<string, { at: [number, number]; box: Rect }>;
  readonly badges: Rect[];
  readonly nodes: Record<string, Rect>;
  readonly edges: Record<string, { from: [number, number]; to: [number, number]; lit: boolean }>;
  readonly keyTags: number;
}

async function drawn(page: Page): Promise<Drawn> {
  return page.evaluate(() => {
    const svg = document.querySelector('sd-player svg.ls-scene');
    if (!svg) throw new Error('no scene');
    const anchor = (el: Element | null): [number, number] => {
      const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(el?.getAttribute('transform') ?? '');
      return [Number(m?.[1] ?? NaN), Number(m?.[2] ?? NaN)];
    };
    const box = (el: Element): { x: number; y: number; w: number; h: number } => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    const packets: Drawn['packets'] = {};
    for (const g of svg.querySelectorAll('.ls-packet')) {
      const id = (g.getAttribute('data-id') ?? '').replace(/^packet:/, '');
      packets[id] = {
        at: anchor(g),
        box: box(g),
        shape: box(g.querySelector('.ls-packet__shape') ?? g),
        tags: [...g.querySelectorAll(':scope > .ls-tag')].map(box),
        amount: g.querySelector('.ls-tag--amount')?.textContent ?? null,
        key: g.querySelector('.ls-tag--key')?.textContent ?? null,
        stamp: g.querySelector(':scope > .ls-stamp')?.textContent ?? null,
      };
    }
    const orders: Drawn['orders'] = {};
    for (const g of svg.querySelectorAll('.ls-order')) {
      const id = (g.getAttribute('data-id') ?? '').replace(/^order:packet:/, '');
      orders[id] = { at: anchor(g), box: box(g) };
    }
    const nodes: Drawn['nodes'] = {};
    for (const g of svg.querySelectorAll('.ls-node:not(.ls-node--twin)'))
      nodes[(g.getAttribute('data-id') ?? '').replace(/^node:/, '')] = box(g);
    const edges: Drawn['edges'] = {};
    for (const g of svg.querySelectorAll('.ls-edge')) {
      const id = (g.getAttribute('data-id') ?? '').replace(/^edge:/, '');
      const d = g.querySelector('.ls-edge__bed')?.getAttribute('d') ?? '';
      const m = /^M([-\d.]+),([-\d.]+)/.exec(d);
      // The bed runs the whole route. The arrowhead's tip of an upward rail stops at the plate.
      const end = /([-\d.]+),([-\d.]+)$/.exec(d);
      edges[id] = {
        from: [Number(m?.[1] ?? NaN), Number(m?.[2] ?? NaN)],
        to: [Number(end?.[1] ?? NaN), Number(end?.[2] ?? NaN)],
        lit: /ls-role--|ls-edge--ghost/.test(g.getAttribute('class') ?? ''),
      };
    }
    return {
      scale: svg.getBoundingClientRect().width / 1200,
      packets,
      orders,
      badges: [...svg.querySelectorAll('.ls-edge__badge')].map(box),
      nodes,
      edges,
      keyTags: svg.querySelectorAll('[data-id="node:keys"] .ls-tag--key').length,
    };
  });
}

/** Overlap of two client boxes, with half a pixel of slack for anti-aliased edges. */
function overlaps(a: Rect, b: Rect): boolean {
  const e = 0.5;
  return a.x < b.x + b.w - e && b.x < a.x + a.w - e && a.y < b.y + b.h - e && b.y < a.y + a.h - e;
}

function near(a: readonly number[], b: readonly number[]): boolean {
  return Math.abs((a[0] ?? 0) - (b[0] ?? 0)) < 0.5 && Math.abs((a[1] ?? 0) - (b[1] ?? 0)) < 0.5;
}

function check(still: Still, d: Drawn, where: string, used: Set<string>): void {
  const packets = Object.values(d.packets);
  expect(packets.length, `${where}: at most four packets`).toBeLessThanOrEqual(VISIBLE_MAX);
  for (const m of kept(still.messages)) {
    const p = d.packets[m.msg];
    expect(p, `${where}: ${m.msg} rests`).toBeDefined();
    if (!p) continue;
    const edge = d.edges[m.edge];
    expect(edge, `${where}: route ${m.edge}`).toBeDefined();
    if (!edge) continue;
    const mid = [(edge.from[0] + edge.to[0]) / 2, (edge.from[1] + edge.to[1]) / 2];
    // Every B1 route is straight, so its midpoint is halfway between its ports. A packet that
    // rests at its `to` end sits on its route, between its ports (A11Y-33 puts it short of the
    // arrowhead where there is room, and at the end, at most REST_PAST px past it, where there
    // is not).
    const past = REST_PAST / d.scale + 0.5;
    const between = (v: number, from: number, to: number): boolean => {
      const along = (v - from) * (Math.sign(to - from) || 1);
      return along >= -0.5 && along <= Math.abs(to - from) + past;
    };
    const onRoute =
      (Math.abs(p.at[0] - edge.to[0]) < 0.5 || Math.abs(p.at[1] - edge.to[1]) < 0.5) &&
      between(p.at[0], edge.from[0], edge.to[0]) &&
      between(p.at[1], edge.from[1], edge.to[1]);
    expect(m.dropped ? near(p.at, mid) : onRoute, `${where}: ${m.msg} at ${String(p.at)}`).toBe(
      true,
    );
    expect(p.amount, `${where}: ${m.msg} amount tag`).toBe(m.amount);
    if (m.key === null) expect(p.key, `${where}: ${m.msg} key tag`).toBeNull();
    else expect(p.key, `${where}: ${m.msg} key tag`).toContain(m.key.slice(-4));
    expect(p.stamp, `${where}: ${m.msg} stamp`).toBe(m.attempt > 1 ? String(m.attempt) : null);
  }
  for (const m of still.messages) {
    expect(d.edges[m.edge]?.lit, `${where}: ${m.edge} lit`).toBe(true);
    const o = d.orders[m.msg];
    expect(o, `${where}: order badge of ${m.msg}`).toBeDefined();
    if (!o) continue;
    const edge = d.edges[m.edge];
    // The dropped reply's badge sits on its packet's tag row, not at the from end.
    const attached = ATTACHED.includes(still.step.id) && m.edge === 'gateway-to-app' && m.dropped;
    if (attached) {
      const p = d.packets[m.msg];
      expect(p, `${where}: ${m.msg} rests`).toBeDefined();
      if (p) {
        const last = p.tags.at(-1) ?? p.shape;
        const row = p.shape.y + p.shape.h / 2;
        expect(
          Math.abs(o.box.y + o.box.h / 2 - row),
          `${where}: badge ${m.msg} centred on the tag row`,
        ).toBeLessThan(0.5);
        expect(
          Math.abs(o.box.x - (last.x + last.w) - TAG_GAP),
          `${where}: badge ${m.msg} ${String(TAG_GAP)} px after its last tag`,
        ).toBeLessThan(0.5);
        for (const t of p.tags)
          expect(overlaps(o.box, t), `${where}: badge ${m.msg} clear of its tags`).toBe(false);
        for (const [id, n] of Object.entries(d.nodes))
          expect(overlaps(o.box, n), `${where}: badge ${m.msg} clear of node ${id}`).toBe(false);
      }
    }
    if (edge && PAIR.includes(m.edge)) {
      // Its own side of the pair: the other line is 16 px away on one side.
      const other = d.edges[PAIR.find((e) => e !== m.edge) ?? ''];
      const away = Math.sign(edge.from[0] - (other?.from[0] ?? 0));
      expect(Math.sign(o.at[0] - edge.from[0]), `${where}: ${m.msg} badge side`).toBe(away);
      // At the `from` end (A11Y-3): within 20 px of its own line, in the half of the route next
      // to the from port, or on its own packet's tag row. Wave 2 ruling 2 allows one exception:
      // a dropped reply on the 56 px pair, whose packet rests on the route midpoint (MOT-15)
      // while the resting request leaves no such slot. Its badge is then in the from half, on its
      // own side (checked above), clear of every packet (checked below) and never on another
      // packet's tag row. The cases that use it are pinned in PAIR_EXCEPTIONS: a case outside the
      // set must meet the strict rule, so the set cannot grow silently.
      const mid = (edge.from[1] + edge.to[1]) / 2;
      if (!attached) {
        const half = Math.abs(o.at[1] - edge.from[1]) < Math.abs(mid - edge.from[1]);
        const near = Math.abs(o.at[0] - edge.from[0]) <= FROM_END_NEAR;
        const own = d.packets[m.msg];
        const onOwnRow =
          own !== undefined &&
          Math.abs(o.box.y + o.box.h / 2 - (own.shape.y + own.shape.h / 2)) < 0.5;
        const defect = `${exceptionKey(still, m.msg)}@${d.scale.toFixed(2)}`;
        if (KNOWN_PAIR_DEFECTS[defect] !== undefined) {
          // A named known defect (cites its issue): it must still fail the strict rule, so a fix
          // removes its row.
          expect((half && near) || onOwnRow, `${where}: ${defect} is fixed, remove its row`).toBe(
            false,
          );
        } else if (!((half && near) || onOwnRow)) {
          const key = exceptionKey(still, m.msg);
          used.add(key);
          expect(
            PAIR_EXCEPTIONS,
            `${where}: ${m.msg} badge at from end, outside the pinned set`,
          ).toContain(key);
          const reply = still.messages.find((q) => q.dropped && q.edge === 'gateway-to-app');
          expect(reply, `${where}: ${m.msg} badge, the pair has a dropped reply`).toBeDefined();
          const dropped = reply ? d.packets[reply.msg] : undefined;
          const midY =
            (d.edges['gateway-to-app']?.from[1] ?? NaN) / 2 +
            (d.edges['gateway-to-app']?.to[1] ?? NaN) / 2;
          expect(
            dropped && Math.abs(dropped.at[1] - midY) < 0.5,
            `${where}: that reply rests on the midpoint`,
          ).toBe(true);
          expect(half, `${where}: ${m.msg} badge in the from half`).toBe(true);
        }
      }
      // Never on another packet's tag row, for every pair badge (not only the pinned exceptions):
      // level with its shape and within one badge slot of its box along the row (where an
      // attached badge would sit). A badge on its own line, or on its own packet's row, is not.
      if (!attached) {
        const known = KNOWN_PAIR_DEFECTS[`${exceptionKey(still, m.msg)}@${d.scale.toFixed(2)}`];
        const onRows = Object.entries(d.packets)
          .filter(([id, q]) => {
            if (id === m.msg) return false;
            const band = o.box.y + o.box.h / 2;
            const along = Math.max(q.box.x - (o.box.x + o.box.w), o.box.x - (q.box.x + q.box.w));
            return (
              band >= q.shape.y - 0.5 && band <= q.shape.y + q.shape.h + 0.5 && along < ROW_REACH
            );
          })
          .map(([id]) => id);
        // A known defect is still on another packet's row: a fix removes its row.
        if (known !== undefined)
          expect(onRows.length, `${where}: ${known} is fixed, remove its row`).toBeGreaterThan(0);
        else expect(onRows, `${where}: badge ${m.msg} on another packet's tag row`).toEqual([]);
      }
    }
    for (const [id, p] of Object.entries(d.packets))
      expect(overlaps(o.box, p.box), `${where}: badge ${m.msg} clear of packet ${id}`).toBe(false);
    for (const b of d.badges)
      expect(overlaps(o.box, b), `${where}: badge ${m.msg} clear of edge badges`).toBe(false);
    for (const [id, q] of Object.entries(d.orders))
      if (id !== m.msg)
        expect(overlaps(o.box, q.box), `${where}: badges ${m.msg} and ${id}`).toBe(false);
  }
  for (const b of d.badges)
    for (const [id, p] of Object.entries(d.packets))
      expect(overlaps(b, p.box), `${where}: edge badge clear of packet ${id}`).toBe(false);
  if (still.keyRows) expect(d.keyTags, `${where}: key tag in the key table`).toBe(1);
}

for (const theme of THEMES) {
  for (const { scale, width } of SCALES) {
    test(`every B1 step at rest: scale ${String(scale)}, ${theme}, reduced motion`, async ({
      page,
    }) => {
      const used = new Set<string>();
      await open(page, theme, width);
      for (const still of stills()) {
        await show(page, still);
        const d = await drawn(page);
        expect(d.scale, 'scene scale').toBeCloseTo(scale, 2);
        check(still, d, `${still.step.id} (${still.step.scenario}) at ${String(scale)}`, used);
      }
      // The pinned set may only be used, never grown: a case outside it failed above.
      for (const key of used) expect(PAIR_EXCEPTIONS, `exception ${key}`).toContain(key);
    });
  }
}

test('the toy lesson: a played step ends on the still a seek shows, with its packets at rest', async ({
  page,
}) => {
  await open(page, 'sheet', 1280);
  const count = await page.evaluate(
    () =>
      (document.querySelector('sd-player') as unknown as { player: { stepCount: number } }).player
        .stepCount,
  );
  for (let p = 0; p < count; p++) {
    await page.evaluate((to) => {
      (document.querySelector('sd-player') as unknown as { seek(n: number): void }).seek(to);
    }, p);
    const next = page.locator('sd-player [data-control="next"]');
    await next.focus();
    await page.keyboard.press('Enter');
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              (document.querySelector('sd-player') as unknown as { player: { position: number } })
                .player.position,
          ),
        { timeout: 15_000 },
      )
      .toBe(p + 1);
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.playState !== 'running'),
    );
    const played = await drawn(page);
    await page.evaluate((to) => {
      (document.querySelector('sd-player') as unknown as { seek(n: number): void }).seek(to);
    }, p + 1);
    const seen = await drawn(page);
    expect(Object.keys(played.packets).sort(), `step ${String(p + 1)}: packets`).toEqual(
      Object.keys(seen.packets).sort(),
    );
    expect(Object.keys(seen.packets).length).toBeLessThanOrEqual(VISIBLE_MAX);
    for (const [id, packet] of Object.entries(seen.packets)) {
      expect(played.packets[id]?.at, `step ${String(p + 1)}: ${id} place`).toEqual(packet.at);
      for (const o of Object.values(seen.orders))
        expect(overlaps(o.box, packet.box), `step ${String(p + 1)}: badge on ${id}`).toBe(false);
      for (const b of seen.badges)
        expect(overlaps(b, packet.box), `step ${String(p + 1)}: edge badge on ${id}`).toBe(false);
    }
    // A step that sends a message keeps at least one packet at rest.
    if (Object.keys(seen.orders).length > 0)
      expect(Object.keys(seen.packets).length, `step ${String(p + 1)}`).toBeGreaterThan(0);
  }
});

// Lesson D2, step 12 (#403, A11Y-3): the rail to Dead letters starts between the two rails of
// Worker 2, so no place at its `from` end is free. Badge 4 is then on its own rail, just before its
// packet, at each scale of the scene (ID-5).
for (const [width, scale] of [
  [1280, 0.72],
  [1920, 1],
] as const)
  test(`lesson D2, step 12: badge 4 is at its own rail or packet, at ${String(width)} px`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height: 1080 });
    await page.goto('/en/lessons/d2-queues-and-logs/');
    await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
    if (scale === 1) await liftPageWidth(page);
    await page.evaluate(() => {
      (document.querySelector('sd-player') as unknown as { seek(n: number): void }).seek(12);
    });
    const badges = await page.locator('sd-player').evaluate((host) => {
      const { player } = host as unknown as {
        player: { scene: { messages: Map<string, { edge: string }> } };
      };
      return [...host.querySelectorAll('.ls-order')].map((el) => {
        const id = el.getAttribute('data-id')?.replace(/^order:packet:/, '') ?? '';
        const edge = player.scene.messages.get(id)?.edge ?? '';
        const box = el.getBoundingClientRect();
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        const bed = host.querySelector<SVGPathElement>(
          `[data-id="edge:${edge}"] .ls-edge__bed, [data-id="edge:${edge}"] path`,
        );
        const m = bed?.getScreenCTM();
        let near = Infinity;
        if (bed && m)
          for (let s = 0; s <= bed.getTotalLength(); s += 2) {
            const p = bed.getPointAtLength(s).matrixTransform(m);
            near = Math.min(near, Math.hypot(p.x - x, p.y - y));
          }
        const packet = host.querySelector(`[data-id="packet:${id}"]`)?.getBoundingClientRect();
        return {
          order: el.textContent.trim(),
          edge,
          near,
          // Before or after the packet and its tags, on their row.
          gap: packet ? Math.max(packet.left - box.right, box.left - packet.right) : Infinity,
          level: packet ? y > packet.top && y < packet.bottom : false,
        };
      });
    });
    expect(badges).toHaveLength(4);
    // A11Y-3: near its own rail, or on its own packet's tag row.
    const last = badges.find((b) => b.edge === 'broker-to-dead-letters');
    expect(last?.order).toBe('4');
    const onRow = last?.level && last.gap >= 0 && last.gap <= 2 * TAG_GAP;
    expect(onRow || (last?.near ?? Infinity) <= FROM_END_NEAR, JSON.stringify(last)).toBe(true);
  });
