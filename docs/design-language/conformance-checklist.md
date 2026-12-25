# Ledger Sheet conformance checklist

Owner: P0-05 (Motion and Visual Designer). Status: normative. Part of the [Ledger Sheet design language](../design-language.md).

The design gate uses this checklist. The gate holder copies the parts that apply into the pull request review and marks every line "Pass", "Fail" or "Not in this change". One "Fail" fails the gate.

- **Test** means an automated check proves the line. The reviewer confirms the check exists and is green.
- **Inspect** means the reviewer looks at the static style-guide page (P0-08), a figure or the running player, in both themes.
- Rule identifiers refer to [`design-language.md`](../design-language.md) and, for **K**, to [`kind-to-visual.md`](kind-to-visual.md).
- A line never passes because a text says it passed. The gate holder checks it.
- A line that cites a Live Rails rule (P1-150) applies from the merge of the task that the rule names. Before that merge the reviewer checks the earlier form, which the [amendments table](../design-language.md#amendments-of-2026-12-21-live-rails) gives.

## Which parts apply

| Change                                | Parts                         |
| ------------------------------------- | ----------------------------- |
| Tokens (P0-06)                        | A                             |
| Icons and glyphs (P0-07)              | A, B                          |
| Style-guide page (P0-08)              | A, B, C, D, the specimen list |
| Renderer, player, timeline, step card | A to H                        |
| Home page (P1-139)                    | A, F, G, H, J                 |
| Lesson page (P1-152, P1-153)          | A, E, F, G, H, K              |
| Payload inspector (P1-280, P1-281)    | A, F, G, H, M                 |
| A lesson scene (P1-12 and later)      | C, D, E, I                    |
| Site shell and pages                  | A, G, H                       |

## A. Tokens and themes

| #   | Check                                                                                                             | Rules           | Method  |
| --- | ----------------------------------------------------------------------------------------------------------------- | --------------- | ------- |
| A1  | Every token name and value equals [`tokens.md`](tokens.md), in both themes. No token is missing, added or renamed | ID-18           | Test    |
| A2  | No colour, duration, easing, radius or dash value appears in code outside the token stylesheet                    | ID-18, MOT-1    | Test    |
| A3  | Text roles are 4.5:1 or better on paper, stage, card and band in both themes                                      | PAL-5, A11Y-32  | Test    |
| A4  | Ghost, the zone rule and the focus ring are 3:1 or better on every surface in both themes                         | PAL-6, A11Y-25  | Test    |
| A5  | `on-state` is 4.5:1 or better on each of the five state colours in both themes                                    | PAL-7           | Test    |
| A6  | `dim` is 4.5:1 or better on paper, stage and card in both themes, and no `dim` text sits on a band or a mark      | PAL-12, PAL-18  | Test    |
| A7  | The theme follows the system setting, and `data-theme` overrides it                                               | ID-19           | Test    |
| A8  | The two themes differ in colour only: the same page in both themes has the same geometry                          | ID-21           | Inspect |
| A9  | Under `prefers-reduced-motion`, the motion tokens take their reduced values                                       | A11Y-1          | Test    |
| A10 | No element has a `style` attribute, and no script sets a style                                                    | PERF-5          | Test    |
| A11 | The accent appears only on the five things PAL-17 names, never in a scene, and carries its outline off the hero   | PAL-17          | Inspect |
| A12 | `mark` is only a touched row, a marked fact or the mark of INS-23, and never the only sign                        | PAL-19          | Inspect |
| A13 | The only depth cue is the plate: no blur, no spread, no filter; every plated element keeps its outline            | ID-24, ID-27    | Test    |
| A14 | Idle, dimmed and lit rail lines are 3:1 or better on the bed in both themes                                       | NEP-16, A11Y-32 | Test    |
| A15 | The hero band takes the Vault values in both themes from a block proven equal to the Vault block                  | ID-26           | Test    |

## B. Type and icons

| #   | Check                                                                                                             | Rules                 | Method  |
| --- | ----------------------------------------------------------------------------------------------------------------- | --------------------- | ------- |
| B1  | Only the IBM Plex typefaces (SDA Sans and SDA Mono) are used, self-hosted, in three files, within 70 KB for Latin | TYP-1 to TYP-3        | Test    |
| B2  | Only the sizes 12, 14, 16, 20, 24 and 32 px occur, and 36, 44 and 60 px in page titles. No text is below 12 px    | TYP-4, TYP-15         | Test    |
| B3  | Each component uses its type role                                                                                 | TYP-9                 | Inspect |
| B4  | Amounts use tabular numerals and align on the decimal point in columns                                            | TYP-5                 | Inspect |
| B5  | Amounts are written as number, space, ISO 4217 code, with the right decimals and group separator                  | TYP-10 to TYP-13      | Test    |
| B6  | No currency symbol, no comma in an amount, no parentheses for a negative                                          | TYP-10, TYP-12, PAL-4 | Test    |
| B7  | The 21 actor icons exist with their ids and titles: 24 px grid, 1.5 px stroke, no fill, `currentColor`            | ICO-1, ICO-5          | Test    |
| B8  | Every icon is recognisable at 16 px and distinct from the others in greyscale                                     | ICO-2                 | Inspect |
| B9  | No icon uses a brand shape or a currency symbol, and no icon takes a state colour                                 | ICO-3, ICO-4          | Inspect |

## C. Scene, zones and palette

| #   | Check                                                                                                                               | Rules            | Method  |
| --- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------- |
| C1  | The scene is flat: no skew, soft shadow, gradient, blur, filter or mask. A plate is a second rect                                   | ID-1, PERF-7     | Test    |
| C2  | Node centres, bends, rules and scope corners are on the 8 px grid                                                                   | ID-2             | Test    |
| C3  | Zones appear in the fixed order, with bands, rules and labels as specified. No node straddles a rule; nothing overlaps a zone label | ID-9 to ID-13    | Inspect |
| C4  | A regulated-scope region has hatch, outline and label, and no text sits on the hatch                                                | ID-14 to ID-16   | Inspect |
| C5  | Sprites keep their px size, and strokes their px width, at scene scales 0.72, 0.86 and 1                                            | ID-5, ID-6       | Test    |
| C6  | Every state shows a glyph or outline cue as well as its colour. The page is readable in greyscale                                   | PAL-1, PAL-15    | Inspect |
| C7  | No actor, account or currency is told apart by colour                                                                               | PAL-2            | Inspect |
| C8  | Debit and credit have the same colour, and differ by side and by `Dr` and `Cr`                                                      | PAL-3, MON-8     | Inspect |
| C9  | At most three state colours are lit in the scene at every step                                                                      | PAL-8, PAL-9     | Test    |
| C10 | Dimmed elements use `dim`, keep chip word, glyph and outline style, and have no plate                                               | PAL-11 to PAL-14 | Inspect |
| C11 | The state colours stay distinct under simulated deuteranopia and protanopia                                                         | PAL-10           | Test    |

## D. Nodes, edges, packets and money glyphs

| #   | Check                                                                                                                              | Rules                   | Method  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------- |
| D1  | A node is 272 by 64 scene px with plate, icon tile, name and at most one chip, which hangs on its top edge. Its size never changes | NEP-1 to NEP-7a, NEP-33 | Test    |
| D2  | No node name is cut or ellipsized at scale 0.72                                                                                    | NEP-4, RSP-10           | Test    |
| D3  | A chip is one upper-case word of 14 characters or fewer, and changes by a 120 ms crossfade                                         | NEP-7 to NEP-9          | Inspect |
| D4  | A store node has a header and at most four rows, a fixed height for the run and at most three columns                              | NEP-10 to NEP-13        | Test    |
| D5  | Rail line styles are solid, dashed and double for `sync`, `async` and `replication`, on a solid bed, and never change with state   | NEP-16, PAL-16          | Inspect |
| D6  | Rail routes follow the routing rule: orthogonal, at most two bends, 8 px corners, one arrowhead                                    | NEP-17 to NEP-21        | Test    |
| D7  | No edge passes through a node, chip or zone label                                                                                  | NEP-19                  | Test    |
| D8  | Packets are 22 px high, with widths of 44, 52 or 60 px, a glyph and a label of two to four characters                              | NEP-23, NEP-24          | Test    |
| D9  | Request, response and event are pill, notched pill and hexagon                                                                     | NEP-26, K-14 to K-16    | Test    |
| D10 | A duplicate is a ghost packet: no fill, dashed outline, muted label                                                                | NEP-28                  | Inspect |
| D11 | The scene has at most 9 nodes, 12 edges, four visible packets and two travelling packets                                           | NEP-31, NEP-32          | Test    |
| D12 | An amount tag is ink on card, never a state colour, and travels with its packet                                                    | MON-1 to MON-3          | Inspect |
| D13 | The same key shows the same pattern everywhere. At most four keys are shown                                                        | MON-4 to MON-6          | Inspect |
| D14 | The T-account, balance meter, hold marker, stamps and seal match their figures                                                     | MON-7 to MON-16         | Inspect |
| D15 | No number counts up or down. A balance changes by one crossfade                                                                    | MON-11, MOT-9           | Test    |
| D16 | A lit rail is a 3 px line as far as the message has come, lit until the next step begins; a still shows static chevrons            | NEP-22                  | Test    |
| D17 | A touched row has the mark fill and its gutter glyph, for one step                                                                 | NEP-15a                 | Test    |
| D18 | A received hop shows its latency badge, a dropped one "lost" with a cross; none on a rail under 96 px                              | NEP-34                  | Test    |

## E. Invariant bar, timeline, cards, faults and compare mode

| #   | Check                                                                                                                    | Rules                   | Method  |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------- | ------- |
| E1  | The strip sits above the scene with one row per invariant, in order, in one of three states, each with its icon and word | INV-1 to INV-4b         | Inspect |
| E2  | A violation states the discrepancy as money in the fixed sentence form                                                   | INV-5                   | Test    |
| E3  | A violation is announced once, assertively, and adds a flag to the timeline where one is shown                           | INV-8, INV-9, TL-15     | Test    |
| E4  | The timeline has one lane per actor, with bars, diamonds, flags, brackets and a band as specified                        | TL-1 to TL-8            | Inspect |
| E5  | The playhead can be moved without dragging. Every mark is a named control                                                | TL-9 to TL-11           | Test    |
| E6  | Each step has one card of one type, with the type's label and accent. The body has 60 words or fewer                     | CARD-1 to CARD-3, TYP-6 | Test    |
| E7  | Only the FAILURE card uses a state colour                                                                                | CARD-3                  | Inspect |
| E8  | The state diff lists at most six lines, each with a glyph                                                                | CARD-6                  | Inspect |
| E9  | The fault deck shows only supported faults, as toggles with a pressed state and a tick when on                           | FLT-2, FLT-3            | Test    |
| E10 | An active fault tags its target in ink, not in a state colour                                                            | FLT-5, FLT-6            | Inspect |
| E11 | A re-run returns to the first step, paused, and is announced once                                                        | FLT-7, FLT-8            | Test    |
| E12 | Shared state is in the URL fragment only                                                                                 | FLT-10                  | Test    |
| E13 | Compare mode shows two designs with the layout for each width, one clock and one transport bar                           | CMP-1 to CMP-3          | Inspect |
| E14 | Shared actors are at the same position, and both scenes show the same scale and crop                                     | CMP-4, CMP-5            | Test    |
| E15 | The compare strip shows four deltas with sign or words, without red or green                                             | CMP-6, CMP-7            | Inspect |
| E16 | The value line states the whole result in words; the gauge is hidden from assistive technology                           | INV-11 to INV-13        | Test    |
| E17 | A gauge has no fill before the first check, none at an expected value of zero, and a capped excess                       | INV-12                  | Test    |

## F. Motion

| #   | Check                                                                                                                                | Rules            | Method  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------- | ------- |
| F1  | Every animation uses a duration token and an easing token                                                                            | MOT-1            | Test    |
| F2  | Travel time is `min(900, 320 + 2 × latency)` ms                                                                                      | MOT-2            | Test    |
| F3  | Every effect starts 80 ms after its cause ends. Nothing moves without a visible cause                                                | MOT-3            | Test    |
| F4  | One packet travels at a time, except in a `concurrent` group                                                                         | MOT-4, MOT-5     | Test    |
| F5  | A dropped packet stops at the midpoint with no bounce, shake or flash                                                                | MOT-6, MOT-10    | Inspect |
| F6  | A paused or finished player runs no timer and no animation frame, and no animation is running                                        | MOT-7, MOT-7a    | Test    |
| F7  | Only `transform` and `opacity` are animated                                                                                          | MOT-8            | Test    |
| F8  | At most 12 elements animate at once                                                                                                  | MOT-13           | Test    |
| F9  | A lesson opens paused on its first step. Continuous play starts only on an action                                                    | MOT-12           | Test    |
| F10 | Each trace kind is drawn as its row in the kind table says                                                                           | K-3 to K-9       | Test    |
| F11 | The only loops are flow dashes under a travelling packet, the hero and the previews                                                  | MOT-7a           | Test    |
| F12 | Flow dashes move by `transform` in a clip, stop with the packet and pause with the transport                                         | NEP-22a          | Test    |
| F13 | One ring per arrival and per drop, none in compare mode or on a page without the accent script; no node bump; none outlasts its step | MOT-16 to MOT-19 | Test    |
| F14 | No ambient motion uses a state colour, a slip or a rail between actors                                                               | MOT-22           | Inspect |
| F15 | Every motion is a row of the motion table, with its reduced form                                                                     | MOT-24, MOT-25   | Inspect |

## G. Accessibility

| #   | Check                                                                                                    | Rules                  | Method  |
| --- | -------------------------------------------------------------------------------------------------------- | ---------------------- | ------- |
| G1  | In reduced motion nothing changes position, and no animation lasts longer than 120 ms                    | A11Y-1, A11Y-2         | Test    |
| G2  | In reduced motion, order badges and lit routes show order and direction. No information is lost          | A11Y-3 to A11Y-5       | Inspect |
| G3  | The transcript holds every event with its sentence, and alone is enough to answer the "Decide" questions | A11Y-7 to A11Y-9, K-22 | Inspect |
| G4  | The scene is a labelled group. Nodes are focusable in reading order with name, role and state            | A11Y-11, A11Y-12       | Test    |
| G5  | One polite and one assertive region exist. Steps are announced once, and single events never             | A11Y-15 to A11Y-19     | Test    |
| G6  | The key map is implemented exactly, and every action also has a visible control                          | A11Y-20                | Test    |
| G7  | Single-key shortcuts act only inside the player, never in a text field, and can be turned off            | A11Y-21                | Test    |
| G8  | An embedded player binds no key on the host page and takes no focus on load                              | A11Y-22                | Test    |
| G9  | There is no keyboard trap. Closing a panel returns focus to its opener                                   | A11Y-24                | Test    |
| G10 | Focus is always visible as a 2 px ring with a 2 px offset, and is never hidden                           | A11Y-25, A11Y-26       | Inspect |
| G11 | Every pointer target is at least 44 by 44 px, but timeline marks and route stops. No action needs a drag | A11Y-27, A11Y-28       | Test    |
| G12 | The page reflows at 320 px, and survives the text-spacing settings without clipping                      | A11Y-30, TYP-8         | Inspect |
| G13 | The automated accessibility scan reports no WCAG 2.2 AA violation in either theme                        | A11Y-32                | Test    |

## H. Responsive behaviour and budgets

| #   | Check                                                                                                      | Rules                       | Method  |
| --- | ---------------------------------------------------------------------------------------------------------- | --------------------------- | ------- |
| H1  | The layout matches the table at 1280, 768 and 375 px, in both themes, with no clipped or overlapping label | RSP-1, RSP-10               | Test    |
| H2  | The scene is never drawn below scale 0.72. Below 864 px it crops to the focal region                       | ID-7, RSP-5                 | Test    |
| H3  | A cropped scene follows the focal motion, offers "Whole scene", and shows a focused node                   | RSP-6 to RSP-8, A11Y-26     | Inspect |
| H4  | The scene has 400 SVG elements or fewer, and each component is inside its allowance                        | PERF-1, PERF-2              | Test    |
| H5  | The first frame is a meaningful still, rendered at build time                                              | PERF-6                      | Test    |
| H6  | The size, frame-time, heap and idle budgets are green                                                      | Performance budget          | Test    |
| H7  | Each per-page script is inside its ceiling and each page inside its line; no budget file changed           | PERF-8 to PERF-10           | Test    |
| H8  | The camera follows by default, chooses 1, 1.15 or 1.3 by itself, and tracks inside a step below 864 px     | CAM-2, CAM-5, CAM-6, CAM-14 | Test    |

## I. Lesson content

The Content Author and the Fintech Domain SME use this part when they review a lesson's scene.

| #   | Check                                                                                           | Rules        | Method  |
| --- | ----------------------------------------------------------------------------------------------- | ------------ | ------- |
| I1  | Every actor is in the zone that matches who controls it                                         | ID-9         | Inspect |
| I2  | Zone boxes are 48 scene px or more apart, and actor names fit                                   | ID-10, NEP-4 | Test    |
| I3  | No two `op` values give the same packet label                                                   | NEP-25       | Test    |
| I4  | State words that should carry a colour are in the state vocabulary                              | K-10, K-11   | Inspect |
| I5  | No step lights more than three state colours                                                    | PAL-9        | Test    |
| I6  | Each invariant label reads as a promise about money, and its violation sentence reads correctly | INV-5        | Inspect |
| I7  | Every FAILURE card states a money or compliance outcome                                         | CARD-4       | Inspect |

## J. Home page

| #   | Check                                                                                                        | Rules          | Method  |
| --- | ------------------------------------------------------------------------------------------------------------ | -------------- | ------- |
| J1  | The marked phrase of the hero title covers no glyph of the line above or below, at 1280, 768 and 375 px      | HOME-2         | Inspect |
| J2  | The hero plays the B1 `keyed-reply-lost` trace in four chunks and draws nothing the trace did not cause      | HOME-4, MOT-23 | Test    |
| J3  | Pause is always visible, stops the hero and every preview, and the loop stops off-screen and in a hidden tab | HOME-5         | Test    |
| J4  | In reduced motion nothing starts by itself; "Next step" goes through four stills that hold every fact        | HOME-6, MOT-24 | Test    |
| J5  | The hero scene draws no zone and is on the 8 px grid                                                         | HOME-3         | Inspect |
| J6  | The five chips under the four moves are drawn as PAL-15 draws them                                           | HOME-7         | Inspect |
| J7  | Published lessons are cards with a generated preview; planned lessons are list rows                          | HOME-8, HOME-9 | Test    |
| J8  | A preview has no script of its own, uses `transform` and `opacity` only, and is still in reduced motion      | HOME-9         | Test    |
| J9  | The brand mark moves once and never loops                                                                    | HOME-11        | Test    |

## K. Lesson page

<<<<<<< HEAD
| #   | Check                                                                                                                                    | Rules          | Method  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ------- |
| K1  | At 1280 px the scene is whole in the stage card beside the rail; below 1000 px the page is one column                                    | LSN-2, RSP-1   | Test    |
| K2  | The stage card is one card: strip, viewport, deck, with one outline and one plate                                                        | LSN-3          | Inspect |
| K3  | The route is one slider for assistive technology; done, current, coming and predict stops differ by shape and size                       | LSN-5          | Test    |
| K4  | Every control of the deck is 44 px high; "More" holds what LSN-6 lists; icon-only buttons have names                                     | LSN-6, A11Y-14 | Test    |
| K5  | The predict question is the lower part of the step card and the document order is card, question, pane                                   | LSN-7, LAY-2   | Test    |
| K6  | The hop list shows at most five hops, newest first, from events already played, and is not a live region                                 | LSN-8          | Test    |
| K7  | The three meters follow the definitions of TL-13; numbers never count                                                                    | LSN-9, MOT-9   | Test    |
| K8  | With script off the script holds the whole lesson; a step title seeks the player with script on                                          | LSN-10, COM-5  | Test    |
| K9  | Before the first play, the first-frame button is the only HTML over the scene. It is gone after the first play                           | LSN-11, CAM-13 | Test    |
| K10 | A marked fact is an amount or a key that the sentence already states, and never wraps inside                                             | TYP-16         | Inspect |
| K11 | From 1280 by 680 px the strip, scene and deck fit in one view, from 800 px with the header; no page scrolls sideways                     | RSP-2, RSP-10  | Test    |
| K12 | The full screen view holds the scene, the cards and the controls; the controls are always in view; play goes on when it opens and closes | FSV-1 to FSV-5 | Test    |
=======
| #   | Check                                                                                                                | Rules          | Method  |
| --- | -------------------------------------------------------------------------------------------------------------------- | -------------- | ------- |
| K1  | At 1280 px the scene is whole in the stage card beside the rail; below 1000 px the page is one column                | LSN-2, RSP-1   | Test    |
| K2  | The stage card is one card: strip, viewport, deck, with one outline and one plate                                    | LSN-3          | Inspect |
| K3  | The route is one slider for assistive technology; done, current, coming and predict stops differ by shape and size   | LSN-5          | Test    |
| K4  | Every control of the deck is 44 px high; "More" holds what LSN-6 lists; icon-only buttons have names                 | LSN-6, A11Y-14 | Test    |
| K5  | The predict question is the lower part of the step card and the document order is card, question, pane               | LSN-7, LAY-2   | Test    |
| K6  | The hop list shows at most five hops, newest first, from events already played, and is not a live region             | LSN-8          | Test    |
| K7  | The three meters follow the definitions of TL-13; numbers never count                                                | LSN-9, MOT-9   | Test    |
| K8  | With script off the script holds the whole lesson; a step title seeks the player with script on                      | LSN-10, COM-5  | Test    |
| K9  | Before the first play, the first-frame button is the only HTML over the scene. It is gone after the first play       | LSN-11, CAM-13 | Test    |
| K10 | A marked fact is an amount or a key that the sentence already states, and never wraps inside                         | TYP-16         | Inspect |
| K11 | From 1280 by 680 px the strip, scene and deck fit in one view, from 800 px with the header; no page scrolls sideways | RSP-2, RSP-10  | Test    |
>>>>>>> origin/main

The checks of this part are named K1 to K11 in a review; the rules of [`kind-to-visual.md`](kind-to-visual.md) are written **K-1** to **K-31**, with a hyphen.

## M. Payload inspector

Pending rules of P1-278. P1-280 and P1-281 move a row into force with their code. Row M7 is in force with P1-284. P1-287 checks it on the published pages of A1, A2 and B1.

| #   | Check                                                                                                                                                                     | Rules                          | Method |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------ |
| M1  | A lesson with no marked step has no button, no panel and no inspector script. A closed panel adds no node                                                                 | INS-1, INS-4                   | Test   |
| M2  | The button shows only on a marked step. The `I` key opens and closes the panel, and the focus comes back                                                                  | INS-2, INS-26, INS-28          | Test   |
| M3  | At 1000 px and wider the panel is in the rail, between the question and the customer-app pane, and covers nothing                                                         | INS-6, INS-9                   | Test   |
| M4  | Below 1000 px the panel is a sheet, at most half of the window high, and the scene viewport ends at its top edge                                                          | INS-7                          | Test   |
| M5  | At 320, 375, 768, 1280, 2560 and 3840 px, and in compare mode, nothing scrolls sideways and each value is whole                                                           | INS-8, INS-10, INS-18          | Test   |
| M6  | The table has five rows. A field that the message does not carry says "Not in this message"                                                                               | INS-17                         | Test   |
| M7  | Each mark has its sign and its word, and the three marks have the same colours                                                                                            | INS-21 to INS-24               | Test   |
| M8  | The panel is a named region, each control is 44 px or more, and the arrow keys step while the focus is in it                                                              | INS-11, INS-27, INS-29         | Test   |
| M9  | In reduced motion the panel only fades in. In both themes it passes the contrast rule                                                                                     | INS-34, INS-35                 | Test   |
| M10 | The panel script is at or under its ceiling, and it loads at the first open                                                                                               | INS-36                         | Test   |
| M11 | The two message buttons go through the messages and the steps, and stop at the first and the last step. Pin keeps the message. A step with no message keeps the tools row | INS-15, INS-16                 | Test   |
| M12 | A value such as `<img src=x>` shows as text. The panel speaks only after its own controls. A transcript row opens its message                                             | INS-19, INS-20, INS-30, INS-31 | Test   |

## Specimen list

The style-guide page (P0-08) must show one specimen for each id below, in both themes, with the id in a `data-specimen` attribute. Visual regression (P0-43) takes its screenshots by these ids.

| Group         | Specimen ids                                                                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Palette roles | `role-ink`, `role-muted`, `role-in-flight`, `role-committed`, `role-failed`, `role-compensating`, `role-waiting`, `role-ghost`                                                                   |
| Surfaces      | `surface-canvas`, `surface-card`, `surface-band`, `zone-rule`, `scope-hatch`, `focus-ring`                                                                                                       |
| Live Rails    | `surface-paper`, `accent-button`, `mark-row`, `mark-fact`, `plate-card`, `plate-node`, `rail-idle`, `rail-lit`, `latency-badge`, `invariant-gauge`, `route` (added by the task that builds each) |
| Nodes         | `node-none`, `node-in-flight`, `node-committed`, `node-failed`, `node-compensating`, `node-waiting`, `node-dimmed`, `node-focused`                                                               |
| Store nodes   | `store-four-rows`, `store-overflow`, `store-row-struck`, `store-t-account`                                                                                                                       |
| Chips         | `chip-none`, `chip-in-flight`, `chip-committed`, `chip-failed`, `chip-compensating`, `chip-waiting`, `chip-dimmed`                                                                               |
| Edges         | `edge-sync`, `edge-async`, `edge-replication`, `edge-in-flight`, `edge-failed`, `edge-waiting`, `edge-compensating`, `edge-parallel-pair`                                                        |
| Packets       | `packet-request`, `packet-response`, `packet-event`, `packet-failed`, `packet-waiting`, `packet-compensating`, `packet-ghost`, `packet-widths`                                                   |
| Money glyphs  | `amount-tag`, `key-tag-patterns`, `t-account`, `balance-meter`, `hold-marker`, `sequence-stamp`, `version-stamp`, `seal`                                                                         |
| Marks         | `order-badge`, `fault-tag`, `glyph-tick`, `glyph-cross`, `glyph-hourglass`, `glyph-back-arrow`, `glyph-chevron`                                                                                  |
| Invariant bar | `invariant-unknown`, `invariant-holds`, `invariant-violated`, `invariant-recovered`                                                                                                              |
| Timeline      | `timeline-bar-outcomes`, `timeline-diamond`, `timeline-flag`, `timeline-bracket`, `timeline-band`                                                                                                |
| Step cards    | `card-situation`, `card-failure`, `card-mechanism`, `card-trade-off`, `card-decision`, `card-evidence`                                                                                           |
| Amounts       | `amount-eur`, `amount-jpy`, `amount-kwd`, `amount-negative`, `amount-grouped`                                                                                                                    |

## Sign-off record

The pull request that changes the design language carries these confirmations, each as the gate holder's own review.

| Gate          | Holder                                | Confirms                                                              |
| ------------- | ------------------------------------- | --------------------------------------------------------------------- |
| Meaning       | Fintech Domain SME and Content Author | The money idioms, zones, vocabulary and card types say what they mean |
| Accessibility | Accessibility Reviewer                | The contrast table, the reduced-motion table and the key map          |
| Design        | Product and Team Lead                 | The design as a whole, and each deviation                             |
| Readiness     | Senior Front-End Developer            | P0-06, P0-23 and P0-24 can start with no open design question         |
