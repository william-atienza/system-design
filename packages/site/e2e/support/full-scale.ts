// The scene of a lesson page follows the height of the window (RSP-2). The specs that check the geometry of a frame at the scale it is authored at
// (ID-5) set its width first. A constructed style sheet needs no inline style, so
// the page's CSP stays as it is served.
import type { Page } from '@playwright/test';

/** Give the scene its full 1200 px, in a window 1600 px wide or more. */
export async function liftPageWidth(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(':root { --bench-scene: 1200px !important; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}
