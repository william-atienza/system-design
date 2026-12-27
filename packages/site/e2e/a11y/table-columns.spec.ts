// P1-255: on a phone, the tables of B3 and G1 show the columns that the scene names, and each row
// is whole in the camera window at the steps that teach it.
import { expect, test } from '../support/fixtures.ts';

const CASES = [
  {
    lesson: 'b3-isolation-levels-and-balances',
    node: 'accounts',
    // two-wallets, limit-broken: the runs with two rows
    steps: [16, 19],
    head: ['KEY', 'BALANCE', 'VERSION'],
  },
  {
    lesson: 'b3-isolation-levels-and-balances',
    node: 'payments',
    // both-read to version-check, retry, alt-deadlock, skew, limit-broken: what each transaction
    // read and wrote, and which one commits, aborts or waits
    steps: [4, 5, 6, 7, 10, 11, 13, 18, 19],
    head: ['KEY', 'STATE', 'ATTEMPT', 'KEY', 'READ', 'WRITE'],
  },
  {
    lesson: 'g1-reconciliation',
    node: 'breaks',
    // hidden, day-1-close, cleared
    steps: [4, 8, 10],
    head: ['KEY', 'STATUS', 'DISCREPANCY'],
  },
];

for (const { lesson, node, steps, head } of CASES)
  for (const reducedMotion of ['reduce', 'no-preference'] as const)
    test(`${lesson}: the rows of ${node} are whole at 375 px (${reducedMotion})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.emulateMedia({ reducedMotion });
      await page.goto(`/en/lessons/${lesson}/`);
      await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
      for (const step of steps) {
        await page.evaluate((to) => {
          (document.querySelector('sd-player') as unknown as { seek(p: number): void }).seek(to);
        }, step);
        const read = () =>
          page.evaluate((id) => {
            const scene = document.querySelector('sd-player .ls-scene');
            const window_ = scene?.parentElement?.getBoundingClientRect();
            const box = scene?.querySelector(`[data-id="node:${id}"]`);
            if (!window_ || !box) return null;
            const rows = [...box.querySelectorAll(`[data-id^="row:${id}/"]`)];
            return {
              head: [...box.querySelectorAll('.ls-table__head')]
                .filter((t) => !t.closest('.ls-row'))
                .map((t) => t.textContent),
              rows: rows.length,
              cut: rows.filter((r) => {
                const b = r.getBoundingClientRect();
                return (
                  r.textContent.includes('…') ||
                  b.left < window_.left - 1 ||
                  b.right > window_.right + 1 ||
                  b.top < window_.top - 1 ||
                  b.bottom > window_.bottom + 1
                );
              }).length,
            };
          }, node);
        await expect
          .poll(async () => (await read())?.cut, { message: `step ${String(step)}` })
          .toBe(0);
        const table = await read();
        expect(table?.head, `step ${String(step)}`).toEqual(head);
        expect(table?.rows, `step ${String(step)}`).toBeGreaterThan(1);
      }
    });
