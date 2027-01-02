// Measurement only (P0-41 slice 16, #250), never merged. It judges nothing. Does the browser of a
// reader have the long frame of a full collection? B1 and D3 play to the end at 1x in three modes:
//   shell     the headless shell, as the gate
//   headless  full Chromium, new headless mode
//   window    full Chromium with a window on a virtual display (xvfb-run)
// The play and the frame measure are those of the gate (frame-work.spec.ts, `traced`). The trace has
// one more category, v8, in each mode: it names the collections. The three browsers stay open, and
// the plays are interleaved, so that a slow minute of the machine does not fall on one mode.
import { chromium, test, type Browser } from '@playwright/test';
import {
  frameWork,
  framesOver,
  gcFrames,
  type TraceEvent,
} from '../../../../tools/budget/perf-lib.mjs';
import { RUNS, open, playThrough, record } from './support.ts';

const ROWS = {
  b1: '/en/lessons/b1-idempotency-keys/',
  d3: '/en/lessons/d3-saga-for-transfers/',
} as const;
// A machine with a different Chromium build than the pinned one names its two browsers.
const SHELL = process.env['MODE_SHELL'];
const FULL = process.env['MODE_FULL'];
const full = FULL ? { executablePath: FULL } : { channel: 'chromium' };
const MODES = {
  shell: { headless: true, ...(SHELL ? { executablePath: SHELL } : {}) },
  headless: { headless: true, ...full },
  window: { headless: false, ...full },
};
type Mode = keyof typeof MODES;
const NAMES = Object.keys(MODES) as Mode[];
const MACHINE = Number(process.env['MACHINE'] ?? '1');

interface Play {
  worst: number;
  p95: number;
  over8: number;
  over16: number;
  gcInWorst: number;
  /** Each full collection: its name, its time in the play (s) and its pause (ms). */
  full: { name: string; at: number; ms: number }[];
  /** Animation frames that the page drew for each second of the play. */
  fps: number;
}

/** The end of each full (mark-compact) collection of the page: V8 gives each a name with its reason. */
function fullCollections(events: TraceEvent[]): Play['full'] {
  const all = events as unknown as {
    name: string;
    ph: string;
    ts: number;
    dur?: number;
    pid: number;
    tid: number;
  }[];
  const start = Math.min(...all.filter((e) => e.ts > 0 && e.ph === 'X').map((e) => e.ts));
  return all
    .filter((e) => e.ph === 'X' && /^V8\.GC(?:FinalizeMC|Compactor)/.test(e.name))
    .map((e) => ({ name: e.name, at: (e.ts - start) / 1e6, ms: (e.dur ?? 0) / 1000 }))
    .sort((a, b) => a.at - b.at);
}

async function play(browser: Browser, path: string): Promise<[Play, Record<string, number>]> {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL ?? '',
    locale: 'en-US',
    serviceWorkers: 'block',
    viewport: { width: 1200, height: 800 },
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  await open(page, path);
  await page.evaluate(() => {
    const el = document.querySelector('sd-player') as unknown as {
      player: { on(type: 'step-start', listener: (d: { index: number }) => void): void };
    };
    el.player.on('step-start', ({ index }) => performance.mark(`sda-step-${String(index)}`));
  });
  await browser.startTracing(page, { categories: ['toplevel', 'blink.user_timing', 'v8'] });
  await playThrough(page, 1, true);
  const trace = JSON.parse((await browser.stopTracing()).toString()) as {
    traceEvents: TraceEvent[];
  };
  // How often this mode draws: the animation frames of one second, after the play and the trace.
  const fps = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let n = 0;
        const from = performance.now();
        const tick = (): void => {
          n += 1;
          const ms = performance.now() - from;
          if (ms >= 1000) resolve((n * 1000) / ms);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
  await context.close();
  // Only the renderer of the lesson page: a mode can have a spare renderer with no page.
  const pids = trace.traceEvents as unknown as { name: string; pid: number }[];
  const pid = pids.find((e) => e.name.startsWith('sda-step-'))?.pid;
  if (pid === undefined) throw new Error('the trace has no step mark');
  const events = trace.traceEvents.filter((_, i) => pids[i]?.pid === pid);
  const { frames, worst, p95 } = frameWork(events);
  const names: Record<string, number> = {};
  for (const e of events as unknown as { name: string }[])
    if (/GC/.test(e.name)) names[e.name] = (names[e.name] ?? 0) + 1;
  return [
    {
      worst,
      p95,
      over8: framesOver(frames, 8),
      over16: framesOver(frames, 16),
      gcInWorst: gcFrames(events).get(frames.indexOf(worst)) ?? 0,
      full: fullCollections(events),
      fps,
    },
    names,
  ];
}

/** What the mode draws with: the version, the user agent and the name of the graphics renderer. */
async function about(browser: Browser): Promise<Record<string, string>> {
  const page = await browser.newPage();
  const seen = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      agent: navigator.userAgent,
      renderer: gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'no WebGL',
      visible: document.visibilityState,
    };
  });
  await page.close();
  return { version: browser.version(), ...seen };
}

test('three browser modes', async () => {
  test.setTimeout(80 * 60_000);
  const browsers = {} as Record<Mode, Browser>;
  const modes: Record<string, Record<string, string>> = {};
  for (const mode of NAMES) {
    browsers[mode] = await chromium.launch(MODES[mode]);
    modes[mode] = await about(browsers[mode]);
    console.log(`mode ${mode}: ${JSON.stringify(modes[mode])}`);
  }
  const rows: Record<string, Record<Mode, Play[]>> = {};
  for (const [row, path] of Object.entries(ROWS)) {
    const mine: Record<Mode, Play[]> = { shell: [], headless: [], window: [] };
    rows[row] = mine;
    for (let run = 0; run < RUNS; run++)
      for (let k = 0; k < NAMES.length; k++) {
        const mode = NAMES[(k + run + MACHINE) % NAMES.length] as Mode;
        const [p, names] = await play(browsers[mode], path);
        mine[mode].push(p);
        console.log(
          `play: ${row} ${mode} run ${String(run + 1)}: worst ${p.worst.toFixed(2)} ms ` +
            `(collector ${p.gcInWorst.toFixed(2)}), p95 ${p.p95.toFixed(2)}, over 8 ms ${String(p.over8)}, ` +
            `over 16 ms ${String(p.over16)}, ${p.fps.toFixed(0)} frames/s, full collections ` +
            `${String(p.full.length)}: ${p.full.map((f) => `${f.name.replace('V8.GC', '')}@${f.at.toFixed(0)}s ${f.ms.toFixed(1)}ms`).join(', ')}`,
        );
        if (run === 0) console.log(`  events: ${JSON.stringify(names)}`);
      }
  }
  for (const b of Object.values(browsers)) await b.close();
  const out = { machine: MACHINE, modes, rows };
  record('browser-modes', out);
  console.log(`MEASURE ${JSON.stringify(out)}`);
});
