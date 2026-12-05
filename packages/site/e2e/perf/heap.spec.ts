// JS heap after ten replays (P0-41 slice 2, plan: 50 MB or less). The toy lesson plays through ten
// times, each from the first frame; then the collector runs and the heap in use is read. The runs
// are separate browser contexts, so separate renderer processes, and play side by side: the heap
// does not depend on timing, and this keeps the job short. Median of three.
import { test, type BrowserContext } from '@playwright/test';
import { REPLAYS, RUNS, check, open, playThrough } from './support.ts';

async function heapAfterReplays(context: BrowserContext): Promise<number> {
  const page = await context.newPage();
  await open(page);
  for (let i = 0; i < REPLAYS; i++) await playThrough(page, 2);
  const cdp = await context.newCDPSession(page);
  // Twice: the first collection can leave what a finalizer released.
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('HeapProfiler.collectGarbage');
  const usage = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number };
  return usage.usedSize;
}

test('JS heap after ten replays', async ({ browser }) => {
  const runs = await Promise.all(
    Array.from({ length: RUNS }, async () => {
      const context = await browser.newContext();
      try {
        return await heapAfterReplays(context);
      } finally {
        await context.close();
      }
    }),
  );
  check('heap', { heap: { runs } });
});
