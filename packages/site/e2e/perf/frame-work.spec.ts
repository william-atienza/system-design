// Main-thread work per frame (P0-41 slice 2, plan "Performance budget": 8 ms at 1x CPU, 16 ms at
// 4x CPU throttle). The toy lesson plays through at 1x speed under a Chromium trace of the
// `toplevel` category; the renderer main thread's task durations give each frame's work
// (tools/budget/perf-lib.mjs, frameWork). The first frame is discarded, the worst of the rest is
// the figure, and the median of three runs is gated. Each run uses a fresh browser context.
import { test } from '@playwright/test';
import { frameWork, type TraceEvent } from '../../../../tools/budget/perf-lib.mjs';
import { RUNS, check, open, playThrough } from './support.ts';

const RATES = [1, 4] as const;

test('frame work at 1x and 4x CPU throttle', async ({ browser }) => {
  const results: Record<'frameWork1x' | 'frameWork4x', { worst: number[]; p95: number[] }> = {
    frameWork1x: { worst: [], p95: [] },
    frameWork4x: { worst: [], p95: [] },
  };
  for (const rate of RATES) {
    for (let run = 0; run < RUNS; run++) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await open(page);
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      await browser.startTracing(page, { categories: ['toplevel'] });
      await playThrough(page, 1);
      const trace = JSON.parse((await browser.stopTracing()).toString()) as {
        traceEvents: TraceEvent[];
      };
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await context.close();
      const { worst, p95 } = frameWork(trace.traceEvents);
      const key = rate === 1 ? 'frameWork1x' : 'frameWork4x';
      results[key].worst.push(worst);
      results[key].p95.push(p95);
    }
  }
  check('frame-work', results);
});
