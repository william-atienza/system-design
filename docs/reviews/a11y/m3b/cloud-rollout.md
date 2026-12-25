# Accessibility checklist: cloud views of the other lessons (P1-318)

- **Pages:** the AWS, Azure and Google Cloud page of A2, B1, B2, B7, C1, C2, D1, D2, D3, D7, E1, G1, G3 and G4. These are 42 pages.
- **Manual pass:** G3 on Azure. It has 5 boxes with a job line.
- **Reviewer:** the Accessibility Reviewer persona, an AI agent, for the 42 pages. The lead of the build did the manual pass on G3, also an AI agent.
- **Date and tools:** 2026-12-25. Chromium on Linux, Playwright 1.65.2, axe-core 4.14.1 (WCAG 2.2 AA).
- **Record:** reviews of [PR 408](https://github.com/william-atienza/system-design/pull/408) and [PR 410](https://github.com/william-atienza/system-design/pull/410).

**Result:** the automated checks and the keyboard checks pass. **No screen reader ran.** So this checklist is not signed. A person must do the lines marked "open".

## Findings

| Finding                                                                                    | State                                                                                                                                         |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| "Your code" had an explanation only in the table at the end of the page                    | Corrected in PR 408: the head of the page says what the words mean, with a test                                                               |
| A screen reader made no pause before the "Your code" sentence                              | Corrected in PR 410: a hidden full stop. **Open** with a screen reader                                                                        |
| C1 at 320 px with wide text spacing scrolls 40 px sideways. The General page does the same | Open. The cause is the route bar of the player, not the cloud view. Issue [#409](https://github.com/william-atienza/system-design/issues/409) |

axe gave 0 violations in 168 runs: each page at 375 and 1280 px, in the two themes. After the corrections, 36 more runs on G3, G4 and D1 gave 0 violations.

## Results by line

The lines are those of the [checklist](../../../accessibility-checklist.md). "Tree" means the accessibility tree of Chromium, not a screen reader. The player lines that the cloud view does not change are not here.

| Section       | Line                                        | Result                                                                                                                                       |
| ------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Setup         | Screen reader                               | **Open**                                                                                                                                     |
| Keyboard      | Order to the player                         | Pass on G3: back link, 4 cloud links, the 6 boxes, the deck, the step card                                                                   |
| Keyboard      | No focus at load                            | Pass on G3, with a step in the link                                                                                                          |
| Keyboard      | Focus ring and target size                  | Pass on G3: a ring of 2 px on each stop, and each control is 44 px or more                                                                   |
| Keyboard      | Player keys                                 | Pass on G3: arrows, Home, End, T and Escape                                                                                                  |
| Reflow        | 320 px with text spacing                    | Pass on 39 pages. C1 fails on its 3 cloud pages, and on General (see Findings)                                                               |
| Reflow        | Text spacing of the two lines at scale 0.72 | Pass on the pages of the 16 lessons with a job line, at each step. `cloud.spec.ts` now has the check. This closes the open line of the pilot |
| Contrast      | Text and controls                           | Pass (axe)                                                                                                                                   |
| Screen reader | Scene group and nodes                       | Tree: pass. Example: "Forwarder, Your code, Services zone". **Open** with a screen reader                                                    |
| Screen reader | Table headers                               | Tree: pass. **Open** with a screen reader                                                                                                    |
| Screen reader | Step announcement                           | The text of the live region is correct on G3. **Open** with a screen reader                                                                  |
| Colour        | Forced colours                              | Pass on the 42 pages                                                                                                                         |
| Print         | Two pages                                   | Pass on the 42 pages, on A4 and Letter                                                                                                       |

## Tests

- `cloud.spec.ts` opens each cloud page of the 17 lessons: boxes, sentence, table, overlap, print, and axe.
- A new fixture compiles E2 with a day after the limit of each check date. The test proves that the page then shows the General names, the fixed sentence and a table with no claim.
- `axe.spec.ts` and `compare-fit.spec.ts` now also open D7 and G3, the lessons with the most rows and boxes.
- No lesson has a new run or a `plays` row. So there is no test of a new run.

## Size

The largest value of the 51 cloud pages, from `tools/budget`:

| Value                    | Largest   | Page                       | Limit     |
| ------------------------ | --------- | -------------------------- | --------- |
| Row 1, script            | 59,659 B  | B1, Google Cloud           | 60,000 B  |
| Row 2, script            | 65,238 B  | B1, Google Cloud           | 75,000 B  |
| Page transfer, no fonts  | 155,389 B | B1, Azure                  | 300,000 B |
| Lesson data              | 8,375 B   | G3, Google Cloud           | 20,000 B  |
| SVG elements at one time | 311       | D2, Azure and Google Cloud | 400       |
| Elements that move       | 7         | D2                         | 12        |

The preview build of the full site takes about 24 seconds on the build machine, with the fixtures.

## Sign-off

| Date       | Reviewer                          | Browser and screen reader  | Result                | Notes                                 |
| ---------- | --------------------------------- | -------------------------- | --------------------- | ------------------------------------- |
| 2026-12-25 | Accessibility Reviewer (AI agent) | Chromium, no screen reader | Pass, with open lines | A person does the screen reader lines |
|            |                                   |                            |                       |                                       |
