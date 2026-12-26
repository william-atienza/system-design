// CANVAS TRIAL, a measurement and no gate (task P1-32, issue #250). It plays lesson C4 to its end
// with the SVG renderer, the canvas renderer and no scene, one after the other on one machine, with
// the trace and the arithmetic of the frame harness (frame-work.spec.ts, perf-lib.mjs). The order
// of the renderers turns with each round. It needs a site built with SDA_CANVAS_TRIAL=1.
//
// Environment: TRIAL_ROUNDS, TRIAL_RATES, TRIAL_RENDERERS, and TRIAL_DIAG (rounds of plays with the
// collector's own trace events and the size of the heap, which are not in the frame figures).
import { loadavg } from 'node:os';
import { expect, test, type Browser } from '@playwright/test';
import {
  afterStepChange,
  frameWork,
  framesOver,
  gcFrames,
  markedFrames,
  type TraceEvent,
} from '../../../../tools/budget/perf-lib.mjs';
import { open, playThrough, record } from './support.ts';

test.skip(process.env['TRIAL_ROUNDS'] === undefined, 'the canvas trial runs only when asked');

const PAGE = '/en/lessons/c4-caching-what-must-never-be-cached/';
const MARK = 'sda-step-';
const list = (name: string, usual: string): string[] => (process.env[name] ?? usual).split(' ');
const ROUNDS = Number(process.env['TRIAL_ROUNDS'] ?? 0);
const DIAG = Number(process.env['TRIAL_DIAG'] ?? 0);
const RENDERERS = list('TRIAL_RENDERERS', 'svg canvas empty');
const RATES = list('TRIAL_RATES', '1 4').map(Number);

async function play(
  browser: Browser,
  renderer: string,
  rate: number,
  categories: string[],
  sample = false,
): Promise<{ events: TraceEvent[]; grown: { js: number; dom: number } }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await open(page, `${PAGE}?renderer=${renderer}`);
  // The page has the renderer that this row names.
  const drawn = await page.locator('.ls-scene').evaluate((el) => {
    if (el.localName === 'svg') return 'svg';
    return el.querySelector('canvas') ? 'canvas' : 'empty';
  });
  expect(drawn).toBe(renderer);
  await page.evaluate((prefix) => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { on(type: 'step-start', listener: (d: { index: number }) => void): void };
    };
    el.player.on('step-start', ({ index }) => performance.mark(`${prefix}${String(index)}`));
  }, MARK);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await browser.startTracing(page, { categories });
  // The sum of each rise between two samples: what a play allocates, at least.
  const grown = { js: 0, dom: 0 };
  let on = sample;
  const sampling = (async () => {
    let last: { js: number; dom: number } | undefined;
    while (on) {
      const u = (await cdp.send('Runtime.getHeapUsage')) as {
        usedSize: number;
        embedderHeapUsedSize?: number;
      };
      const now = { js: u.usedSize, dom: u.embedderHeapUsedSize ?? 0 };
      if (last) {
        grown.js += Math.max(0, now.js - last.js);
        grown.dom += Math.max(0, now.dom - last.dom);
      }
      last = now;
      await page.waitForTimeout(250);
    }
  })();
  await playThrough(page, 1, true);
  on = false;
  await sampling;
  const trace = JSON.parse((await browser.stopTracing()).toString()) as {
    traceEvents: TraceEvent[];
  };
  await context.close();
  return { events: trace.traceEvents, grown };
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

test('lesson C4 on SVG and on a canvas', async ({ browser }) => {
  test.setTimeout((ROUNDS * RATES.length + DIAG) * RENDERERS.length * 150_000 + 60_000);
  const rows: Record<string, unknown>[] = [];
  const diag: Record<string, unknown>[] = [];
  const turn = (n: number): string[] =>
    RENDERERS.map((_, i) => RENDERERS[(i + n) % RENDERERS.length] as string);
  for (let round = 0; round < ROUNDS; round++)
    for (const rate of RATES)
      for (const renderer of turn(round)) {
        const load = loadavg()[0] ?? 0;
        const { events } = await play(browser, renderer, rate, ['toplevel', 'blink.user_timing']);
        const { frames, worst, p95, wallWorst, lost } = frameWork(events);
        const gc = gcFrames(events);
        const at = frames.indexOf(worst);
        const after = afterStepChange(markedFrames(events, MARK), at, MARK);
        const row = {
          round: round + 1,
          rate,
          renderer,
          worst: round2(worst),
          p95: round2(p95),
          mean: round2(frames.reduce((a, b) => a + b, 0) / frames.length),
          over8: framesOver(frames, 8),
          over16: framesOver(frames, 1000 / 60),
          gc: round2([...gc.values()].reduce((a, b) => a + b, 0)),
          gcInWorst: round2(gc.get(at) ?? 0),
          // The worst frame that has no task of the collector.
          worstNoGc: round2(Math.max(...frames.filter((_, k) => !gc.has(k)))),
          after: after === null ? null : `${after.step}+${String(after.frames)}`,
          wall: round2(wallWorst),
          lost,
          load: round2(load),
        };
        rows.push(row);
        console.log(`trial: ${JSON.stringify(row)}`);
        record('canvas-trial', { rows, diag });
      }
  for (let round = 0; round < DIAG; round++)
    for (const renderer of turn(round)) {
      const { events, grown } = await play(
        browser,
        renderer,
        1,
        [
          'toplevel',
          'blink.user_timing',
          'devtools.timeline',
          'v8',
          'blink_gc',
          'disabled-by-default-v8.gc',
        ],
        true,
      );
      /** Each main-thread event of the collector: how many, the sum and the longest, in ms. */
      const by: Record<string, { n: number; sum: number; max: number }> = {};
      const main = events.find((e) => e.name?.startsWith(MARK));
      for (const e of events) {
        const { name = '' } = e;
        if (e.pid !== main?.pid || e.tid !== main?.tid || e.ph !== 'X') continue;
        if (!/GC|Paint|Layout|FunctionCall|FireAnimationFrame|Commit|UpdateLayer/.test(name))
          continue;
        const ms = (e.dur ?? 0) / 1000;
        const b = (by[name] ??= { n: 0, sum: 0, max: 0 });
        b.n++;
        b.sum = round2(b.sum + ms);
        b.max = round2(Math.max(b.max, ms));
      }
      const row = {
        renderer,
        js: Math.round(grown.js / 1e4) / 100,
        dom: Math.round(grown.dom / 1e4) / 100,
        by,
      };
      diag.push(row);
      console.log(`diag: ${JSON.stringify(row)}`);
      record('canvas-trial', { rows, diag });
    }
});
