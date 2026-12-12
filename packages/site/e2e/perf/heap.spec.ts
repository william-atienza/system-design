// JS heap after ten replays (P0-41 slice 2, plan: 50 MB or less). The toy lesson plays through ten
// times, each from the first frame; then the collector runs and the heap in use is read. The runs
// are separate browser contexts, so separate renderer processes, and play side by side: the heap
// does not depend on timing, and this keeps the job short. Median of three. Compare mode (P1-24):
// B1 with both scenes, naive against fixed, replayed the same way, is a row of its own.
import { test, type Browser, type BrowserContext } from '@playwright/test';
import { COMPARE_LESSONS, REPLAYS, RUNS, check, open, playThrough } from './support.ts';

async function heapAfterReplays(context: BrowserContext, compare = false): Promise<number> {
  const page = await context.newPage();
  if (compare) {
    await open(page, COMPARE_LESSONS['b1-idempotency-keys-compare']);
    await page.evaluate(() => {
      const el = document.querySelector('sd-player') as unknown as {
        compare: { toggle(on: boolean): boolean };
      };
      if (!el.compare.toggle(true)) throw new Error('no compare mode');
    });
  } else await open(page);
  for (let i = 0; i < REPLAYS; i++) await playThrough(page, 2);
  const cdp = await context.newCDPSession(page);
  // Twice: the first collection can leave what a finalizer released.
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('HeapProfiler.collectGarbage');
  const usage = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number };
  return usage.usedSize;
}

async function measure(browser: Browser, compare: boolean): Promise<number[]> {
  return Promise.all(
    Array.from({ length: RUNS }, async () => {
      const context = await browser.newContext();
      try {
        return await heapAfterReplays(context, compare);
      } finally {
        await context.close();
      }
    }),
  );
}

test('JS heap after ten replays', async ({ browser }) => {
  // B1 in compare mode plays for about 13 s at 2x, ten times.
  test.setTimeout(10 * 60_000);
  const runs = await measure(browser, false);
  const compare = await measure(browser, true);
  check('heap', { heap: { runs }, heapCompare: { runs: compare } });
});
