# Payload inspector: the panel, slice 1

Owner: P1-278 (Motion and Visual Designer). Status: design for P1-280 and P1-281. Date: 2026-12-24.

The owner asked for a feature "where user can inspect the request and response payload", to see "what's added in every step of the way" and "all the values in the payload". The owner also said: "not all lesson should have payload. only when it matter". The design record is [`plan/research/payload-inspector.md`](../plan/research/payload-inspector.md).

This page is the design of slice 1. The rules are **INS-1** to **INS-36** in the [design language](../design-language.md#payload-inspector). This page shows how they apply. Where the two differ, the design language wins.

## What slice 1 shows

A `send` event of the trace carries five fields and two flags. Slice 1 shows them and changes no contract.

| Trace name     | Name in the panel | Type         | Example      |
| -------------- | ----------------- | ------------ | ------------ |
| `op`           | Operation         | Text         | `pay`        |
| `ref`          | Reference         | Text         | `tr-1`       |
| `key`          | Idempotency key   | Text         | `k-1578`     |
| `amount`       | Amount            | Money        | `120.00 EUR` |
| `attempt`      | Attempt           | Whole number | `2`          |
| `injected`     | Tag `INJECTED`    | Flag         |              |
| `duplicate_of` | Tag `DUPLICATE`   | Flag         |              |

A `drop` event for the message adds the tag `LOST`. The sender, the receiver and the send time come from the same event.

Slice 1 shows no marks. The marks need a base message, and the link to it (`made_from`) is in slice 2. Their look is ruled now (**INS-21** to **INS-25**), so the table of slice 1 has room for them.

## The panel

```text
┌──────────────────────────────────────┐
│ MESSAGE INSPECTOR        [Pin]  [×]  │  head: name, Pin, Close
│ Mobile app → API gateway             │  route line
│ Request · sent at 0 ms   ┆LOST┆      │  meta line and fault tag
│ [‹]  MESSAGE 1 OF 2  [›]             │  tools row
│ ──────────────────────────────────── │
│ › Operation         pay              │  field table: five rows
│ › Reference         tr-1             │
│ ⌄ Idempotency key   k-1578           │
│     Type               Text          │  value detail
│     Name in the trace  key           │
│ › Amount            120.00 EUR       │
│   Attempt           Not in this      │  a field that the message
│                     message          │  does not carry
└──────────────────────────────────────┘
```

- The five rows are always there (**INS-17**). So the reader sees that a retry of the naive design has no key, and the panel does not change its height.
- In compare mode the tools row starts with the two design buttons (**INS-8**).
- The detail of Amount shows three lines: Type `Money`, Shown as `120.00 EUR`, Sent as `{"minor":"12000","currency":"EUR"}`.

## Layout at each width

The panel has two forms. The line between them is 1000 px, where the lesson page changes from the bench to one column (**RSP-1**).

| Width  | Window in the capture | Form         | Place and size                                                                     |
| ------ | --------------------- | ------------ | ---------------------------------------------------------------------------------- |
| 320 px | 320 by 568            | Bottom sheet | Full width, 284 px high. The scene viewport ends at the top edge of the sheet      |
| 375 px | 375 by 667            | Bottom sheet | Full width, 334 px high. Four rows show, and the others scroll in the sheet        |
| 768 px | 768 by 1024           | Bottom sheet | Full width, 401 px high. The contents are 640 px wide. All rows show               |
| 1280px | 1280 by 720           | Side pane    | In the rail, 341 px wide, under the step card. The customer-app pane goes under it |
| 2560px | 2560 by 1440          | Side pane    | In the rail, 480 px wide. Step card, panel and customer-app pane are in one view   |

No width has a sideways scroll. The capture script measures it: the page is as wide as the window, no part of the panel is wider than the panel, and no cell cuts its text.

**Why a sheet below 1000 px.** The page has one column there. A panel in the flow is under the step card, far from the scene. A sheet keeps the scene and the fields in one view.

**Why the sheet has the message buttons.** A phone cannot show the scene, the deck and the sheet together: at 375 by 667 the scene is 319 px high and the deck 180 px. The sheet is under the scene, so the deck is out of view. "Next message" goes to the next step after the last message (**INS-15**), so the reader steps from the sheet. The two buttons also show on a step with no message (**INS-16**), so the reader can always leave that step.

## How the panel and the customer-app pane share the side

The rail has one order: step card, question, panel, customer-app pane (**INS-6**, **INS-9**).

- The open panel takes the place of the customer-app pane. The pane goes one place down. Nothing is hidden, and no script moves the pane.
- At 1280 by 720 the step card and the panel fill the rail, and the pane is under the fold. The page scrolls about 150 px to show the whole panel. The page header and the invariant strip leave the window. The scene and the deck stay in view.
- From 1536 by 864 the step card and the panel are in one view with no scroll. At 2560 by 1440 the pane is in the view too.
- The panel and the pane can share the page at 1280 px. The escalation of the task spec is not necessary.

## Compare mode

| Width             | Layout                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| 1000 px and wider | The stage card spans the shell. Under it: the step card in column 1, the panel in column 2, then the pane |
| 768 to 999 px     | The sheet, with the two design buttons                                                                    |
| Below 768 px      | The sheet. It shows the design of the open tab and names it in the meta line                              |

Known limit: at 1280 by 720 the two scenes and the deck fill the window (**CMP-2**). So the scenes and the panel are not in one view, and the page scrolls to the panel. A sheet there would cover the scenes, and the design record says that the panel does not cover the scene on a wide screen. At 2560 by 1440 the panel and the lower half of the two scenes are in one view.

## Themes and reduced motion

- Sheet and Vault use the same tokens. The panel adds no token.
- Full motion: the side pane fades in and rises 8 px. The sheet slides up. Both take `--ls-motion-quick` (**INS-33**).
- Reduced motion: the panel fades in over 120 ms. Nothing slides, nothing rises and the page scrolls with no animation (**INS-34**).

## Marks: Added, Changed and Removed

P1-284 builds the marks. The mock-up shows them on step 8 of B1, where the Payments service sends the debit to core banking.

| Mark    | Sign | Word      | The value                                        | A screen reader hears                   |
| ------- | ---- | --------- | ------------------------------------------------ | --------------------------------------- |
| Added   | `+`  | `ADDED`   | The new value                                    | "Added, Attempt, 1"                     |
| Changed | `~`  | `CHANGED` | The new value, then "Before: tr-1" in muted text | "Changed, Reference, p-1. Before: tr-1" |
| Removed | `−`  | `REMOVED` | The old value with a line through it             | "Removed, Idempotency key, k-1578"      |

- The three marks have the same colours. The sign and the word carry the mark (**INS-22**). So no reader takes green as good or red as bad.
- The chip has the `--ls-color-mark` fill of a marked fact. A marked row has an ink bar at its start (**INS-23**).

## What slice 2 adds

P1-284 builds this part. It applies to a message with content (trace contract 1.3). A message with no content keeps the five rows of slice 1.

- **Table.** The rows are the fields on the wire, in three groups: the request line or status line, the headers and the body. A message on a queue or in a file has "Location" as its first group. The names are the names on the wire. A removed field keeps its place in the order of the names.
- **Meta line.** It adds the attempt, because the attempt is not a field on the wire.
- **Request and Reply.** Two buttons show the two messages of one exchange. When the other message is in another step, the count shows that step. A request with no reply says so. A lost reply has the tag `LOST` and the time.
- **Changes only.** It hides the fields with no mark. It is disabled when there is no message to compare with.
- **Compare with.** "Message before" is the default. "Attempt before" shows only on a retry and on the messages that come from it. The choice stays when the message changes.
- **Value detail.** It adds "Set by": the system that added or changed the value, and the step.

The new controls are between the tools row and the table. Their tab order is the visual order. They are buttons with `aria-pressed`, not ARIA tabs, because the arrow keys step the lesson (**INS-27**).

- **Field notes** (P1-286). The value detail starts with the note of the field, when the lesson has one (lesson schema 1.4). A note says why the field is there and which system sets it.

Not built: the Raw view, the search box, the history and the route strip. The lead cut them from this slice on 2026-12-24. The choice to compare with nothing and the fields in the transcript are not built also.

## Keyboard, focus and screen reader

| Key            | Action                                               |
| -------------- | ---------------------------------------------------- |
| `I`            | Open or close the panel, on a marked step            |
| Escape         | Close the panel                                      |
| Tab, Shift+Tab | Next or previous control                             |
| Enter or Space | Use the control: open a value detail, pin, close     |
| Arrow keys     | Step the lesson, as in the player. The panel follows |

- Focus on open: the name "Message inspector". Focus on close: the "Inspect message" button (**INS-28**).
- The focus ring is the ring of **A11Y-25**. On a field it goes around the whole row.
- The panel is a region. A screen reader says "Message inspector, region", then "From Mobile app to API gateway", then the table "Fields of the message" with two columns.
- The status line speaks only after the reader uses a control of the panel (**INS-30**).

## Long values

A value is never cut (**INS-18**). The mock-up shows a key of 66 characters at 320 px and at 1280 px. It takes five lines at 1280 px, and the row grows. The value detail has the same rule.

## The marked steps

The test of the design record has three questions. A step gets `inspect = true` when one answer is "yes". The messages are those of the golden traces at `b21ccd4`. The content lead confirms the list in P1-280.

| Lesson | Step              | Messages                                 | Why the payload matters                                                |
| ------ | ----------------- | ---------------------------------------- | ---------------------------------------------------------------------- |
| A1     | 2 `front-door`    | `pay`, gateway to service                | The gateway sends the same reference and amount                        |
| A1     | 4 `debit-sent`    | `debit`, service to core banking         | The service makes its own reference, `p-1`                             |
| A1     | 6 `captured`      | `paid`, two replies                      | The reply goes back with the reference of the app, `tr-1`              |
| A2     | 5 `charged-twice` | `debit` with attempt 2, then the replies | The retry has a new reference, `p-1-r2`. Core banking sees a new debit |
| A2     | 7 `inquire`       | `inquire`, service to core banking       | The inquiry names the first reference and carries no amount            |
| A2     | 8 `found`         | `found`, then `paid` two times           | The reply names the debit that core banking has                        |
| B1     | 5 `charged-twice` | `pay` with attempt 2, then five more     | The retry has no key, and the second debit has a new reference, `p-2`  |
| B1     | 6 `key-sent`      | `pay`, two requests                      | The request carries the key, and the gateway sends it on               |
| B1     | 8 `reply-stored`  | `debit`, `ok`, `paid` two times          | The debit has no key. The last reply is lost                           |
| B1     | 9 `replayed`      | `pay` with attempt 2, then three more    | The retry carries the same key                                         |

The other steps have no button. B2, B3, D3, E1, G1 and the toy lesson have no inspector (**INS-1**).

## Interface texts

P1-281 adds these keys to `en.json`. Each text is Simplified Technical English. A name in braces is a value that the page puts in. In `inspect.status`, `{op}` is the operation with a capital first letter.

| Key                      | Text                                                     |
| ------------------------ | -------------------------------------------------------- |
| `inspect.open`           | Inspect message                                          |
| `inspect.title`          | Message inspector                                        |
| `inspect.close`          | Close the message inspector                              |
| `inspect.pin`            | Pin                                                      |
| `inspect.pinned`         | Pinned at step {step}. The panel keeps this message.     |
| `inspect.route`          | From {from} to {to}                                      |
| `inspect.kind.request`   | Request                                                  |
| `inspect.kind.reply`     | Reply                                                    |
| `inspect.sent`           | sent at {time}                                           |
| `inspect.tag.injected`   | Injected                                                 |
| `inspect.tag.duplicate`  | Duplicate                                                |
| `inspect.tag.lost`       | Lost                                                     |
| `inspect.note.injected`  | A fault put this message into the run.                   |
| `inspect.note.duplicate` | A fault sent this message again.                         |
| `inspect.note.lost`      | This message did not arrive.                             |
| `inspect.side`           | Design                                                   |
| `inspect.prev`           | Previous message                                         |
| `inspect.next`           | Next message                                             |
| `inspect.count`          | Message {n} of {total}                                   |
| `inspect.empty`          | This step has no message to inspect.                     |
| `inspect.caption`        | Fields of the message                                    |
| `inspect.col.field`      | Field                                                    |
| `inspect.col.value`      | Value                                                    |
| `inspect.field.op`       | Operation                                                |
| `inspect.field.ref`      | Reference                                                |
| `inspect.field.key`      | Idempotency key                                          |
| `inspect.field.amount`   | Amount                                                   |
| `inspect.field.attempt`  | Attempt                                                  |
| `inspect.absent`         | Not in this message                                      |
| `inspect.detail.type`    | Type                                                     |
| `inspect.detail.shown`   | Shown as                                                 |
| `inspect.detail.wire`    | Sent as                                                  |
| `inspect.detail.name`    | Name in the trace                                        |
| `inspect.type.text`      | Text                                                     |
| `inspect.type.number`    | Whole number                                             |
| `inspect.type.money`     | Money                                                    |
| `inspect.status`         | Message {n} of {total}. {op}, from {from} to {to}.       |
| `inspect.failed`         | The message inspector did not load. Load the page again. |

P1-284 adds these keys. The totals have no plural form, so a translation needs no plural rule.

| Key                     | Text                                                                         |
| ----------------------- | ---------------------------------------------------------------------------- |
| `inspect.type.rate`     | Rate                                                                         |
| `inspect.type.quantity` | Quantity                                                                     |
| `inspect.type.flag`     | True or false                                                                |
| `inspect.type.empty`    | No value                                                                     |
| `inspect.detail.set`    | Set by                                                                       |
| `inspect.detail.at`     | {actor}, step {step}                                                         |
| `inspect.exchange`      | Request and reply                                                            |
| `inspect.exchange.none` | This run has no reply to this request.                                       |
| `inspect.lost.at`       | It was lost at {time}.                                                       |
| `inspect.elsewhere`     | Step {step}                                                                  |
| `inspect.attempt`       | attempt {n}                                                                  |
| `inspect.changes`       | Changes only                                                                 |
| `inspect.base`          | Compare with                                                                 |
| `inspect.base.hop`      | Message before                                                               |
| `inspect.base.attempt`  | Attempt before                                                               |
| `inspect.sum.hop`       | Compared with the message before it. Added: {a}. Changed: {c}. Removed: {r}. |
| `inspect.sum.attempt`   | Compared with the attempt before it. Added: {a}. Changed: {c}. Removed: {r}. |
| `inspect.sum.none`      | {from} made this message. There is no message to compare it with.            |
| `inspect.mark.added`    | Added                                                                        |
| `inspect.mark.changed`  | Changed                                                                      |
| `inspect.mark.removed`  | Removed                                                                      |
| `inspect.before`        | Before: {value}                                                              |
| `inspect.part.request`  | Request line                                                                 |
| `inspect.part.status`   | Status line                                                                  |
| `inspect.part.place`    | Location                                                                     |
| `inspect.part.headers`  | Headers                                                                      |
| `inspect.part.body`     | Body                                                                         |

## Size allowance

Sizes are gzip at level 9, as the size check counts them.

| Part                                   | Estimate | Proposed ceiling | Counts in                        |
| -------------------------------------- | -------- | ---------------- | -------------------------------- |
| Panel script, loaded at the first open | 3,600 B  | 6,000 B          | All script (row 2 of ADR-014)    |
| Hook: button, `I` key and the import   | 200 B    | 600 B            | First frame (row 1)              |
| Style sheet of the panel               | 2,000 B  | 2,200 B          | The page limit of 300,000 B only |

- The estimate comes from the mock-up: its panel script is 3,536 B with spaces removed and names not shortened. It has no `messageView`, and a minifier shortens names. The two about cancel.
- The ceiling of the panel script was 4,200 B in slice 1. The lead set it to 6,000 B on 2026-12-24, for the content, the marks and the notes of slice 2. The limit of row 2, 75,000 B, still binds.
- The hook counts in the first frame, where the largest lesson page is near its limit of 60,000 B. P0-84 slice 3 frees the room, as the batch plan says.
- The lead set the hook ceiling to 500 B, then to 600 B, on 2026-12-24. The load, the marked steps, the focus and the failure text are all in it, and it measures 561 B. The limit of row 1 still binds.

## The design record, part by part

| Part of the record                                                                | Slice 1                                                                                                                             |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Button on the step card, `I` key                                                  | **INS-2**, **INS-26**                                                                                                               |
| Inspect button in the transcript                                                  | **INS-31**                                                                                                                          |
| Pointer shortcut on a packet or an edge                                           | Not in slice 1. **INS-32** keeps them out of the focus order                                                                        |
| Side pane and bottom sheet, not a dialog                                          | **INS-3**, **INS-6**, **INS-7**                                                                                                     |
| Follow steps and pin                                                              | **INS-16**                                                                                                                          |
| Header and fault tags                                                             | **INS-12** to **INS-14**. `Dropped` is `LOST`, the word of the hop list. `Delayed` waits for slice 2                                |
| Field table and value detail                                                      | **INS-17** to **INS-19**. Set by, History, Note and Copy are slice 2                                                                |
| Marks                                                                             | **INS-21** to **INS-25**, built by P1-284                                                                                           |
| Summary line                                                                      | **INS-25**. It gives totals, not a sentence, so it needs no plural                                                                  |
| Route strip, Request and Reply tabs, Raw view, Changes only, Compare with, search | Slice 2. They go between the tools row and the table. Their rules come before P1-284 starts                                         |
| Up and Down move between rows                                                     | Different: each row is a button in the tab order. The arrow keys stay with the player (**INS-27**)                                  |
| Escape closes the detail, then the panel                                          | Different: Escape closes the panel (**INS-26**). A detail closes with its row button, so one key has one result                     |
| One polite message for a new message                                              | Different: the panel speaks only after its own controls (**INS-30**). The step announcement speaks when a step starts (**A11Y-16**) |
| Size allowance                                                                    | **INS-36** and the table above                                                                                                      |

## Open points

1. **Marks in slice 1.** The owner asked to see what each step adds. Slice 1 has no marks, as the P1-280 spec says. The panel can compare a message with the message before it in the run with no contract change. The Product and Team Lead decides if P1-280 does that.
2. **Compare mode at 1280 by 720.** The scenes and the panel are not in one view. The lead accepts the limit or asks for a sheet in compare mode.
3. **Figures: decided.** The figures of P1-278 are the captures of the mock-up. The lead decided this on 2026-12-24. No SVG figure is necessary.

## Mock-up and captures

The mock-up is the lesson page of `b21ccd4` with a static panel. It is in the batch 22 design folder of the project files, not in this repository: `batch22/design/mock/`, with 40 captures in `batch22/design/captures/` and the script `capture.mjs`. It is not product code.

| Capture                                              | Shows                                  |
| ---------------------------------------------------- | -------------------------------------- |
| `b1-step6-{320,375,768,1280,2560}-sheet.png`         | The panel at each width, Sheet theme   |
| `b1-step6-compare-{320,375,768,1280,2560}-sheet.png` | Compare mode at each width             |
| `b1-step6-{375,768,1280}-vault.png`                  | Vault theme                            |
| `b1-step6-{375,1280}-sheet-reduced.png`              | Reduced motion                         |
| `b1-step6-1024-sheet.png`                            | A rail of 320 px                       |
| `b1-step6-detail-*.png`, `b1-step6-long-*.png`       | The value detail and a long value      |
| `b1-step8-marks-*.png`, `b1-step8-lost-*.png`        | The three marks and the `LOST` tag     |
| `b1-step6-closed-*.png`, `-focus-`, `-pin-`          | The button, the focus ring and the pin |
| `a1-step4-*.png`, `a2-step5-*.png`, `a2-step7-*.png` | Marked steps of A1 and A2              |
