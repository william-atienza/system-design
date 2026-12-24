// Screenshot baselines (P0-43 slice 2, docs/visual-testing.md): the home page and each published
// lesson at 1280, 768 and 375 px. The list of images is in ../support/visual.ts. The last tests
// prove that the comparison sees a shift of one pixel row and a small change of one colour.
import { existsSync, readdirSync } from 'node:fs';
import { expect, test } from '../support/fixtures.ts';
import {
  BASELINES,
  baselineFiles,
  HOME_THEMES,
  homeFile,
  lessonFile,
  shotsAt,
  visualLessons,
  WIDTHS,
} from '../support/visual.ts';
import { addRule, openHome, openLesson, showCompare, showStep } from '../support/visual-page.ts';

// The browser draws the same pixels in each run. Text has no hinting, grey edges and one colour
// space, whatever the font settings of the machine say. With partial raster, the browser draws only
// the part of a tile that changed, and that part depends on the time of the frame. The curve of a
// border then differs by some pixels from run to run. So the browser draws each tile in full.
// Only this file uses the switches, so no other test changes.
const executablePath = process.env['E2E_CHROMIUM'];
test.use({
  launchOptions: {
    ...(executablePath ? { executablePath } : {}),
    args: [
      '--font-render-hinting=none',
      '--disable-lcd-text',
      '--force-color-profile=srgb',
      '--disable-partial-raster',
    ],
  },
});

const lessons = visualLessons();

test('the folder holds one image for each name in the list, and no other file', () => {
  const files = existsSync(BASELINES) ? readdirSync(BASELINES).sort() : [];
  expect(files).toEqual(baselineFiles());
});

for (const width of WIDTHS) {
  for (const theme of HOME_THEMES)
    test(`home page, ${String(width)} px, ${theme}`, async ({ page }) => {
      await openHome(page, width, theme);
      await expect(page).toHaveScreenshot(homeFile(width, theme), { fullPage: true });
    });

  for (const lesson of lessons)
    for (const theme of lesson.themes)
      test(`${lesson.id}, ${String(width)} px, ${theme}`, async ({ page }) => {
        await openLesson(page, lesson.id, width, theme);
        for (const { name, position, area, compare } of shotsAt(lesson, width)) {
          await (compare ? showCompare : showStep)(page, position);
          const file = lessonFile(lesson.short, width, theme, name);
          // Soft: one run shows each image that is different.
          if (area === 'page') await expect.soft(page).toHaveScreenshot(file, { fullPage: true });
          else await expect.soft(page.locator(area)).toHaveScreenshot(file);
        }
      });
}

const CHANGES = [
  // The step list moves down by one pixel. All else stays in its place.
  ['a shift of one pixel row', '.lesson-steps', 'position: relative; top: 1px;'],
  // Sheet's background is rgb(238, 241, 236). Each channel changes by 3 of 255.
  ['a colour that changes by 3 of 255', 'body', 'background: rgb(235, 238, 233) !important;'],
] as const;

for (const [what, part, change] of CHANGES)
  test(`the comparison fails on ${what}`, async ({ page }) => {
    const toy = lessons.find((l) => l.themes.length === 2);
    if (!toy) throw new Error('the toy lesson is not published');
    await openLesson(page, toy.id, 1280, 'sheet');
    await showStep(page, 1);
    const file = lessonFile(toy.short, 1280, 'sheet', 'first');
    // The rule must have a target. A rule with no target proves nothing.
    await expect(page.locator(part)).toHaveCount(1);
    await addRule(page, `${part} { ${change} }`);
    await expect(page).not.toHaveScreenshot(file, { fullPage: true });
  });
