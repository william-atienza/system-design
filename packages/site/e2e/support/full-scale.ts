// A lesson page draws its scene at 1200 px or less beside the rail (RSP-1), so no window width gives
// scene scale 1 there. The specs that check the geometry of a frame at the scale it is authored at
// (ID-5) lift the page's width limit first. A constructed style sheet needs no inline style, so
// the page's CSP stays as it is served.
import type { Page } from '@playwright/test';

/** Let the lesson page be as wide as the window; at 1920 px the scene then has its full 1200 px. */
export async function liftPageWidth(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('.lesson { max-width: none !important; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}
