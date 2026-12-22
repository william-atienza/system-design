// args: out prefix, path, width, theme, position, [reduce] [full]
import { chromium } from '@playwright/test';
const [, , base, spec] = process.argv;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
for (const l of spec.split(';')) {
  const [name, path, w, theme, pos, motion, full] = l.split(',');
  const c = await b.newContext({
    viewport: { width: +w, height: w == 375 ? 812 : w == 768 ? 1024 : 800 },
    reducedMotion: motion === 'reduce' ? 'reduce' : 'no-preference',
    colorScheme: theme === 'vault' ? 'dark' : 'light',
  });
  const p = await c.newPage();
  const errs = [];
  p.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(base + path);
  await p.waitForSelector('[data-state=ready]');
  if (pos.startsWith('s'))
    await p
      .evaluate(
        async (n) => {
          const e = document.querySelector('sd-player').player;
          e.seek(n);
          await e.step();
        },
        +pos.slice(1) - 1,
      )
      .catch((e) => errs.push(String(e)));
  if (pos === 'menu') await p.click('[data-control=more]');
  if (pos === 'cmp') {
    await p.evaluate(() => document.querySelector('sd-player').player.seek(5));
    await p.keyboard.press('Tab');
    if (w < 640) await p.click('[data-control=more]');
    await p.locator('[data-compare-toggle]:visible').click();
  }
  await p.waitForTimeout(500);
  const o = await p.evaluate(() => [
    document.documentElement.scrollWidth,
    innerWidth,
    document.querySelector('.ls-scene-scroll').clientWidth,
  ]);
  await p.screenshot({ path: name + '.png', fullPage: full === 'full' });
  console.log(name, o.join(' '), errs.join('|'));
  await c.close();
}
await b.close();
