# Accessibility checklist: cloud view of the pilot (P1-309)

- **Pages:** the 4 home pages, and A1, B3 and E2 on General, AWS, Azure and Google Cloud. Also B2 on AWS, which shows the General names.
- **Reviewer:** the Accessibility Reviewer persona, an AI agent. It did not build the pages.
- **Date and tools:** 2026-12-25. Chromium 1243 on Linux, Playwright 1.65.2, axe 4.14 (WCAG 2.2 AA).
- **Record:** reviews of [PR 406](https://github.com/william-atienza/system-design/pull/406).

**Result:** the automated checks and the keyboard checks pass. **No screen reader ran.** So this checklist is not signed. A person must do the lines marked "open".

## Findings

| Finding                                                             | State                                        |
| ------------------------------------------------------------------- | -------------------------------------------- |
| In forced colours, the 4 links of the cloud control looked the same | Corrected in PR 406 (`af82c56`), with a test |
| At 320 px with wide text spacing, the page scrolled 12 px sideways  | Corrected in PR 406 (`af82c56`), with a test |

axe gave 0 violations in 102 runs: each page at 375, 768 and 1280 px, in the two themes.

## Results by line

The lines are those of the [checklist](../../../accessibility-checklist.md). "Tree" means the accessibility tree of Chromium, not a screen reader. A line that is not here is n/a: the cloud view does not have that part.

| Section        | Line                                            | Result                                                                                             |
| -------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Setup          | Browser                                         | Pass                                                                                               |
| Setup          | Screen reader                                   | **Open**                                                                                           |
| Setup          | Zoom 200% and 400%                              | Pass, with windows of 768 px and 320 px in place of the zoom                                       |
| Keyboard       | Order to the player                             | Pass: back link, 4 cloud links, "Play the lesson", nodes                                           |
| Keyboard       | No focus at load                                | Pass, also with a step in the link                                                                 |
| Keyboard       | Focus ring                                      | Pass in the two themes                                                                             |
| Keyboard       | Player keys                                     | Pass                                                                                               |
| Keyboard       | Target size                                     | Pass: each new link is 44 px or more                                                               |
| Reflow         | 320 px                                          | Pass: the table becomes blocks                                                                     |
| Reflow         | Text spacing                                    | Pass after the correction                                                                          |
| Contrast       | Text and controls                               | Pass                                                                                               |
| Contrast       | Label in name                                   | Pass                                                                                               |
| Screen reader  | Scene group and nodes                           | Tree: pass. Example: "API Gateway, Open banking API, Services zone". **Open** with a screen reader |
| Screen reader  | Control: name, role, state                      | Tree: pass. Navigation "Cloud", 4 links, the current one is marked. **Open** with a screen reader  |
| Screen reader  | Table headers                                   | Tree: pass. **Open** with a screen reader                                                          |
| Screen reader  | Step announcement                               | **Open**                                                                                           |
| Screen reader  | Violation announcement, silence of the scrubber | Not run. The cloud view does not change them                                                       |
| Screen reader  | Edges are not stops                             | Tree: pass. The cloud view does not change this                                                    |
| Reflow         | Text spacing of the two lines at scale 0.72     | **Open**: no check has a result for it                                                             |
| Transcript     | Opens, full text, Escape                        | Pass: the cloud sentence is in it                                                                  |
| Reduced motion | No new motion                                   | Pass                                                                                               |
| Colour         | Not colour alone                                | Pass: the table says "This page" in words                                                          |
| Colour         | Forced colours                                  | Pass after the correction                                                                          |

## Sign-off

| Date       | Reviewer                          | Browser and screen reader       | Result                | Notes                                 |
| ---------- | --------------------------------- | ------------------------------- | --------------------- | ------------------------------------- |
| 2026-12-25 | Accessibility Reviewer (AI agent) | Chromium 1243, no screen reader | Pass, with open lines | A person does the screen reader lines |
|            |                                   |                                 |                       |                                       |
