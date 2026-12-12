# Lesson companions: stage tag, predict card, customer-app pane and lens

Owner: P1-141 (Motion and Visual Designer). Status: normative for P1-142 to P1-146. Date: 2026-12-12.

A scene shows what the system does. Four companions help a learner follow it:

- the **step label** says where the step sits in the payment's life: "STEP 2 / 5 · LEDGER WRITE";
- the **predict card** asks what happens next, before the next step shows it;
- the **customer-app pane** shows what the customer sees on the phone at this step;
- the **lens** adds notes on attack, regulated scope and audit to a step.

A fifth, small one is the **simplified-model label** on every lesson page.

This page gives each companion numbered rules. A rule is a sentence with "must", as in the [design language](../design-language.md#how-to-read-this-specification). The companions add no token, no palette role, no icon and no glyph.

Sources:

- The batch 13 plan: rulings 1 to 7, and its two amendments (visual stack, player size).
- [ADR-009](../adr/ADR-009-visual-stack.md), for the camera viewport and the elevation token.
- The design language: [`design-language.md`](../design-language.md), [`tokens.md`](../design-language/tokens.md) and [`kind-to-visual.md`](../design-language/kind-to-visual.md).
- The notes on two reference sites. They teach in 2 to 10 numbered steps with a stage tag, ask before they advance, show a live app beside the diagram, and label the model as simplified. Their look is not copied: their paper colour fails this palette's contrast rule (**ID-23**).

Who builds what:

| Companion              | Lives in                                          | Built by | Rules                                |
| ---------------------- | ------------------------------------------------- | -------- | ------------------------------------ |
| Step label, stage tag  | `<sd-player>` (card, transcript), static prose    | P1-142   | **STG-1** to **STG-13**              |
| Simplified-model label | Site, lesson header                               | P1-142   | **SMP-1** to **SMP-4**               |
| Predict card           | Site script and static HTML; a hold in the player | P1-143   | **PRD-1** to **PRD-24**              |
| Customer-app pane      | Site script and static HTML                       | P1-144   | **PANE-1** to **PANE-19**            |
| Lens                   | Site, static HTML, no script                      | P1-145   | **LNS-1** to **LNS-14**              |
| Schema fields          | `lesson.toml`, `steps.<lang>.md`                  | P0-83    | The closed lists                     |
| Content                | A1, A2 and B1                                     | P1-146   | [Worked example](#worked-example-a2) |

## Rules for every companion

- **COM-1** A companion must use only tokens of [`tokens.md`](../design-language/tokens.md), type roles of **TYP-9**, palette roles of the [eight roles](../design-language.md#the-eight-roles) and glyphs of the icon sprite. A companion that seems to need a new one is a question for the Product and Team Lead (`needs:lead`), not a local addition.
- **COM-2** Colour must never be the only signal in a companion (**PAL-1**, **A11Y-31**). Each state and each kind has a word, and a glyph or an outline style.
- **COM-3** A companion must never state a fact the trace does not hold. An amount in a companion is a run value (`[[run_values]]`), shown as the string the build proved, and never typed by hand, added up or formatted again.
- **COM-4** A companion is a supplement. No "Decide" question and no outcome of the checklist may depend on something that only a companion says (**A11Y-7**).
- **COM-5** Every companion must have a text form that reads with script off, in the lesson's static step list, inside the item of its step. The order inside the item is: step label, card type, title, body, app view sentence, question, lens.
- **COM-6** The predict card, the pane and the lens are site HTML outside `<sd-player>` (ruling 1). They must not bind a key, must not take focus when the page loads, and must not change the player's key map (**A11Y-22**, **A11Y-23**).
- **COM-7** A site script that follows the player must write to the page in the card's frame, never in the scene's commit frame. It must start no timer and no animation frame of its own, and the page's idle check must stay clean while a question waits and while the pane rests (**MOT-7**).
- **COM-8** A companion must not use `innerHTML`, a `style` attribute or a style set through script (**PERF-5**). State is a class or a data attribute.
- **COM-9** Every companion text is plain text from `steps.<lang>.md` or a fixed string from i18n ([Fixed strings](#fixed-strings)). No companion text holds markup or a link, except the control link of **LNS-8**.
- **COM-10** A companion must stay readable at 200% text size and under the text spacing of **TYP-8**. No box of a companion has a fixed block size that could clip text.
- **COM-11** In forced-colours mode a companion must keep its outlines and glyphs, drawn in the system colours, and must lose nothing but colour.
- **COM-12** Companions are for lesson pages. The home page's hero player and an embedded player (P1-28) show the step label only.

## Step label and stage tag

The label is the card's first line. It counts the steps and, when the step has a stage, names the stage.

```text
┌──────────────────────────────────────┐   accent rule of the card type (CARD-3)
│ STEP 4 / 18 · REPLY                  │   step label: chip role
│ ✕ FAILURE                            │   type label (CARD-1)
│ The money moved, but the answer      │   title
│ is lost                              │
│ Core banking debits 120.00 EUR ...   │   body
└──────────────────────────────────────┘
```

### Form

- **STG-1** The step label must read `STEP n / N`, where n is the step's position from 1 and N is the lesson's step count. A step with a stage adds a space, a middle dot (U+00B7), a space and the stage's label: `STEP 2 / 5 · LEDGER WRITE`. The slash has one space on each side.
- **STG-2** The label must use the chip type role: mono, 12 / 16, upper case, `--ls-tracking-caps`. The count is in `--ls-color-muted` and the stage is in `--ls-color-ink`.
- **STG-3** The stage must be plain text. It must not have a box, an outline, a fill or a glyph, so that it is never read as a state chip (**NEP-7**). It must never take a state colour, and it must not dim.
- **STG-4** The label must be the first line of the card, under the accent rule and above the type label, with `--ls-space-4` between the two lines. The card's other parts keep **CARD-2**.
- **STG-5** The label may wrap only at the middle dot. `STEP n / N` and the stage's label must each stay on one line at a card width of 288 px.
- **STG-6** A lesson uses stages or it does not. In a lesson where no step has a stage, the card must show no step label, and every capture stays as it is today. In a lesson that uses stages, every card shows the label; a step without a stage shows `STEP n / N` alone, so the card's lines do not jump between steps (**CARD-5**).
- **STG-7** The label changes with the card, in the card's crossfade of `--ls-motion-quick` (**CARD-5**). It has no motion of its own. In reduced motion it changes in the card's 120 ms crossfade.
- **STG-8** Below 768 px the collapsed bottom sheet keeps showing the type label and the title only (**RSP-9**). The step label is the first line of the expanded sheet.

### The closed stage list

- **STG-9** A stage must be one of this list. A lesson holds the slug; the label comes from i18n as `stage.<slug>`. No lesson, no author and no translation may add a stage or change what one means.

| Order | Slug           | Label          | A step has this stage when it shows                                                                                               |
| ----- | -------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `request`      | `REQUEST`      | An instruction to pay leaves its sender and reaches the service that will act on it                                               |
| 2     | `authorise`    | `AUTHORISE`    | A party decides whether the payment may go ahead: who is asking, limits, funds, fraud or rate rules. A hold on funds belongs here |
| 3     | `record`       | `RECORD`       | A service writes its own durable row: a payment status, an idempotency key, an outbox row. No money moves on the books            |
| 4     | `ledger-write` | `LEDGER WRITE` | The book of record posts the entry, debits and credits. Money moves on the books                                                  |
| 5     | `reply`        | `REPLY`        | An answer travels back toward the sender, or is lost on the way                                                                   |
| 6     | `timeout`      | `TIMEOUT`      | A deadline passes with no answer. The outcome is unknown, not failed                                                              |
| 7     | `retry`        | `RETRY`        | The same instruction is sent again                                                                                                |
| 8     | `inquiry`      | `INQUIRY`      | A read-only question about an earlier instruction. It moves no money                                                              |
| 9     | `reverse`      | `REVERSE`      | A posted payment is undone by a new, opposite entry: a reversal, a refund or a compensation                                       |
| 10    | `settle`       | `SETTLE`       | Institutions pay each other what the cleared payments add up to                                                                   |
| 11    | `reconcile`    | `RECONCILE`    | Two records of the same payments are compared and the differences are resolved                                                    |

Notes on the list:

- Ruling 2 allows twelve. Eleven are used. The twelfth place is kept for the first lesson that needs it; the known candidate is a publish stage for the outbox lesson (D1).
- The starting list had `AUTH`. In payments "auth" is read as authentication by some teams and as authorisation by others, so the tag is the whole word. Checking who is asking is part of deciding whether the payment may go ahead, so it has no stage of its own.
- `record`, `timeout` and `reverse` are added to the starting list. A1, A2 and B1 turn on the service's own row and on the deadline; the saga lesson (D3) turns on the reversal.
- The order is the usual order in a payment's life. It is for reading the list. A lesson may show stages in any order and may repeat one.

- **STG-10** A stage's label must be 14 characters or fewer in English and 24 or fewer in any other language, and must fit **STG-5**.
- **STG-11** A stage names a place in the payment's life, not an outcome. A step where a reply is lost has the stage `reply`; the card type FAILURE and the scene say that it failed.
- **STG-12** A step that plays no part of the payment may have no stage: the stakes, the trade-offs, when not to use the design, the compliance notes and the decide questions. Which steps the schema requires to have one is P0-83's rule.

### Text forms and names

- **STG-13** The stage must appear in every text form of the step, in sentence case with a full stop, straight after the count:

| Where                          | Without a stage                              | With a stage                                                   |
| ------------------------------ | -------------------------------------------- | -------------------------------------------------------------- |
| Card, visible                  | No label (**STG-6**), or `STEP 4 / 18`       | `STEP 4 / 18 · REPLY`                                          |
| Card, accessible name of label | "Step 4 of 18"                               | "Step 4 of 18, stage: Reply"                                   |
| Polite announcement (A11Y-16)  | "Step 4 of 18. Failure. The answer is lost." | "Step 4 of 18. Reply. Failure. The answer is lost."            |
| Transcript heading             | "Step 4 of 18. Failure. The answer is lost." | "Step 4 of 18. Reply. Failure. The answer is lost."            |
| Static step list               | "Step 4 of 18" (hidden from sight, as today) | `STEP 4 / 18 · REPLY`, visible, with the accessible name above |

The visible label is upper case by style only. The text in the document is sentence case, so a screen reader does not spell it out. The slash is read as "of": the label carries the accessible name of the table, and its visible text is hidden from assistive technology.

Focus: the label is text. It is not focusable and adds no tab stop.

## Simplified-model label

- **SMP-1** Every lesson page must show the words "Simplified model" beside the status badge in the lesson's header, in the control type role and `--ls-color-ink`, with the outline and padding of the status badge. It has no glyph and no state colour.
- **SMP-2** One fixed sentence from i18n must follow it, in `--ls-color-muted`: "This lesson plays a simplified model of a payment system. Real systems have more parties, more states and more rules." The sentence is the same on every lesson and is not lesson data (ruling 7).
- **SMP-3** The label and its sentence are text. They are not a control and not a tooltip, and the sentence is always visible.
- **SMP-4** The label must not replace or shorten the disclaimer of [`docs/disclaimer.md`](../disclaimer.md).

## Predict card

A predict step ends with a question. The learner answers or skips, and the next step is the proof. Nothing is stored and nothing is sent (ruling 3, owner decision 6).

```text
┌────────────────────────────────────────────────────┐
│ PREDICT · BEFORE STEP 5                            │  chip role, muted
│ The answer is lost and the timer fires.            │  card-title role: the question
│ What does the service do?                          │
│                                                    │
│ ( ) It sends a new debit                           │  native radios, 44 px rows
│ ( ) It marks the payment unknown                   │
│ ( ) It tells the app "failed"                      │
│                                                    │
│ [ Check ]  [ Skip ]                                │  44 px buttons
└────────────────────────────────────────────────────┘
```

### What a question is

- **PRD-1** A lesson must have at most three predict steps (ruling 3). A question has two to five options and exactly one answer. The question, each option and the reason are plain text in `steps.<lang>.md`.
- **PRD-2** The question must be 140 characters or fewer, each option 80 or fewer, and the reason 40 words or fewer. An option must be a thing the system does, never "all of the above" or "none of these".
- **PRD-3** The proof of a question is the step after the predict step. That step must show the answer in the scene and say it in its card. A question whose answer no step shows must not be asked.
- **PRD-4** The predict card and the "Decide" quiz of part 9 (P1-27) are two things. A predict question must not be scored, counted, stored in the progress store, written to the URL or sent anywhere. Its state lives in page memory and ends with the page or with a re-run (**FLT-7**).

### The four states

- **PRD-5** A question must be in exactly one of four states, and each state must show what this table gives.

| State    | Entered when                                                                 | The card shows                                                                                                                                         | The player                                                  |
| -------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Asked    | The predict step completes, in a visit where the question has no answer yet  | The question, the options as a radio group with none chosen, "Check" and "Skip"                                                                        | Held (**PRD-10**)                                           |
| Answered | The learner presses "Check" with an option chosen                            | "Your prediction:" and the chosen option's text, then "Step 5 shows what happens."                                                                     | Released. The proof step plays                              |
| Revealed | The proof step completes after an answer, or the learner leaves it by a seek | The prediction, then the verdict as a glyph and a sentence, then "What happens:" and the answer's text, then the reason, then a "Replay step 5" button | As the learner left it                                      |
| Skipped  | The learner presses "Skip", or leaves the held step in any other way         | "Question skipped.", then "What happens:" and the answer's text, then the reason                                                                       | Released. It goes back to what it was doing before the hold |

- **PRD-6** The verdict must be a 16 px glyph and a sentence in the body type role, both in `--ls-color-ink`. A match is the tick and "You predicted this." A miss is the cross and "The system did something else." The verdict must not use a state colour: a prediction is not a state of the money (**CARD-3**). It must not blame the learner, score the answer or use an alarm word (**CARD-4**).
- **PRD-7** "Check" pressed with no option chosen must not change the state. It must show the hint "Choose an answer, or skip." under the group in the control type role and `--ls-color-muted`, tie the hint to the group with `aria-describedby`, and move focus to the first option. "Check" must not be disabled, so it stays reachable and says why it did nothing.
- **PRD-8** A question must hold the player at most once in a page visit. When the learner comes back to the predict step, the card shows the state the question ended in, Revealed or Skipped, and the player is not held.
- **PRD-9** A change of state must be a crossfade of `--ls-motion-quick` on the card's content. The card must not slide, grow by animation, shake or flash. The proof step must never be shown in any colour, mark or motion that depends on the learner's answer: the scene is the same for every learner.

### The hold

- **PRD-10** While a question is Asked, the player must not advance by itself. Continuous play pauses at the end of the predict step (ruling 3: "autoplay pauses there"), and the play button shows the paused state.
- **PRD-11** While a question is Asked, a request for the next step or for play (the next button, the play button, Right arrow, Space, `P`) must not advance. It must move focus to the question's first option, or to the chosen option, and the card's status line must say "Answer or skip the question to go on." once. No other focus move is made for the learner.
- **PRD-12** A question must never block (ruling 3). "Skip" is always shown while a question is Asked. Every other way out works at once and counts as a skip: the previous step, the scrubber, a jump key, Home, End, a scenario or seed change, compare mode, the fault deck. No dialog asks the learner to confirm.
- **PRD-13** "Check" releases the hold and plays the proof step once. If continuous play was on before the hold, it goes on after the proof step. "Skip" releases the hold and changes nothing else: a paused player stays paused, and continuous play goes on.
- **PRD-14** In compare mode no question is asked and the player is never held. A question that is Asked when compare mode turns on becomes Skipped.
- **PRD-15** The hold is the only thing the predict card adds to `<sd-player>` (size amendment: 0.5 KB). The card itself is a site script and static HTML, present only on a lesson with a predict step.

### Controls, focus and names

- **PRD-16** The options must be native radio inputs in a `fieldset` whose `legend` is the question. Each option's row is at least 44 px high, and the whole row is its label (**A11Y-27**). The group is one tab stop; Up and Down move between options, as the key map says for a group.
- **PRD-17** "Check" and "Skip" must be native buttons at least 44 px high, "Check" first. "Check" is drawn as a toggle that is on in **FLT-3**: a solid `--ls-color-ink` fill with its label in `--ls-color-canvas`. "Skip" is drawn as one that is off: a 1 px `--ls-color-ink` outline on `--ls-color-card`. "Replay step 5" is drawn as "Skip" is.
- **PRD-18** The card must be a group named by its heading line: "Predict, before step 5". The heading line is in the chip type role and `--ls-color-muted`. The question uses the card-title type role, the options and the reason the body type role.
- **PRD-19** The focus order inside the card must be: the radio group, "Check", "Skip". In the Answered, Revealed and Skipped states the card has no form control; Revealed has the one button "Replay step 5".
- **PRD-20** When "Check" or "Skip" is pressed, the button leaves the page, so focus must move to the card's result line ("Your prediction: ..." or "Question skipped."), which takes focus by script only (`tabindex="-1"`) and shows the focus ring of **A11Y-25**. Focus must never be left on a removed element or sent to the top of the page.
- **PRD-21** The card must have one status line with `role="status"`. It announces, politely and once each: that a question waits ("A question waits before step 5."), the line of **PRD-11**, and the verdict with the answer when the question is Revealed. It must not announce while the scrubber moves (**A11Y-19**), and it must not repeat the player's own step announcement (**A11Y-16**).
- **PRD-22** "Replay step 5" must replay the proof step from its start, as the `R` key does while that step is current. `R` stays a key of the player: it works while focus is in the player, not in the card (**A11Y-21**).

### Reduced motion, no script and text forms

- **PRD-23** In reduced motion a change of state is an opacity crossfade of 120 ms and nothing changes position by animation (**A11Y-2**). The proof step plays in its reduced form (**A11Y-1**), and continuous play holds it for at least 2 seconds (**A11Y-6**). The states, the hold and the texts are the same.
- **PRD-24** With script off, and in print, the question must read as static prose in its step's item of the step list: "Question before step 5:" and the question, the options as a plain list, "What happens:" and the answer's text, then the reason. No radio, no button and no hidden answer is shown. The player's transcript says the stage and the card as before; the question's text form is this prose.

## Customer-app pane

The pane shows what the customer sees while the system works. It is an illustration: a phone outline with one of seven fixed screens. The scene and the trace stay the only truth.

```text
 Customer's app   ILLUSTRATION
┌──────────────────────┐
│ Payments app         │   fixed title, control role, muted
│                      │
│                      │
│        ⧗             │   16 px glyph of the screen's role
│      Pending         │   card-title role
│    120.00 EUR        │   amount role, a run value
│                      │
│                      │
└──────────────────────┘
 What the customer sees at this step.
```

### The phone and its screens

- **PANE-1** The pane must show one phone outline: a rectangle 224 px wide and at least 288 px high, with `--ls-radius-card`, a `--ls-stroke-line` outline in `--ls-color-ink` and a `--ls-color-card` fill. It has no notch, no camera, no brand, no logo and no shadow of its own (**ICO-4**). The outline never changes with the screen: state is shown inside it.
- **PANE-2** The pane must carry the heading "Customer's app" in the node-name type role and the word `ILLUSTRATION` in the chip type role and `--ls-color-muted`, above the phone. Under the phone it carries the sentence "What the customer sees at this step." in the control type role and `--ls-color-muted`.
- **PANE-3** A screen must be one of this closed set (ruling 4). A lesson holds the screen id and its amounts; every word on a screen is a fixed string from i18n.

| Screen id   | Word on the screen    | Role and glyph         | Amounts                             | Shown when                                                      |
| ----------- | --------------------- | ---------------------- | ----------------------------------- | --------------------------------------------------------------- |
| `idle`      | Ready to pay          | None; ink              | None or one                         | Before the customer acts                                        |
| `sending`   | Sending               | Waiting; hourglass     | None or one                         | After the tap, before any answer reaches the app                |
| `pending`   | Pending               | Waiting; hourglass     | None or one                         | The service accepted the payment and it is not final            |
| `done`      | Paid                  | Committed; tick        | None or one                         | The app was told the payment succeeded                          |
| `failed`    | Payment failed        | Failed; cross          | None or one                         | The app was told the payment failed, or gave up                 |
| `unknown`   | Checking your payment | Unknown; question mark | None or one                         | The app does not know the outcome and says so                   |
| `statement` | Account activity      | None; ink              | One to three lines, one amount each | The customer looks at the account: what was taken, line by line |

- **PANE-4** A status screen (the first six) must show, centred: the role's glyph at 16 px in the role's colour, the word in the card-title type role and `--ls-color-ink`, and the amount, when there is one, in the amount type role and `--ls-color-ink`. The glyph and the word carry the state; the colour only repeats it (**PAL-1**). The Unknown role takes `--ls-color-muted` and its question mark, as **K-25** gives it.
- **PANE-5** The `statement` screen must show its word as a heading and then one row per line: the fixed label "Payment taken" in the control type role, and the amount in the amount type role, right-aligned on the decimal point (**TYP-5**). It is how "paid twice" is shown: two rows. It must not show a total, a balance or a sign.
- **PANE-6** An amount on a screen must be a run value, shown exactly as the string the build proved (**COM-3**, **TYP-10** to **TYP-13**). An amount must never take a state colour (**MON-3**) and must never be cut, shortened or wrapped inside. The phone holds 22 characters of the amount type role on a line; a longer amount is an authoring error.
- **PANE-7** A screen says what the app tells the customer, which may be wrong. When the app shows "Paid" once and the ledger holds two debits, the pane shows `done` and the scene and the invariant bar show the truth. The pane must never correct the app, and the step's card must say the difference in words.
- **PANE-8** Nothing in the pane is a control. No part of a screen may look like a button, a field or a link, and nothing in the pane is focusable or answers a click.
- **PANE-9** `sending` and `pending` are still screens. The hourglass does not turn, and no spinner, bar or dot animates (**MOT-7**).

### Which view shows

- **PANE-10** With script on, the pane shows one view: the view of the current step. A step without an app view shows the view of the nearest earlier step that has one and plays the same scenario. Where there is none, the phone shows the sentence "No change on the customer's screen yet." in the control type role and `--ls-color-muted`.
- **PANE-11** The view must change on the player's `step-start`, `seek` and `design` events, by a crossfade of `--ls-motion-quick` inside the phone outline, as a card changes (**CARD-5**). The outline and the pane's box must not move or resize. A view that stays the same does not fade.
- **PANE-12** The pane must be a group with the accessible name "Customer's app, illustration". Each view's accessible text is its sentence of **PANE-14**; the glyph is decorative there.
- **PANE-13** The pane must have one polite live sentence, sent only when the shown view changes and never while the scrubber moves (**A11Y-19**): "The app shows: Pending, 120.00 EUR." A carried view (**PANE-10**) is not announced again.
- **PANE-14** The text form of a view is one sentence: "The customer's app shows: Pending, 120.00 EUR." For `statement`: "The customer's app shows account activity: payment taken 120.00 EUR; payment taken 120.00 EUR." With script off, and in print, each step that has an app view shows this sentence in its item of the step list, with the screen's glyph and word before it, and the live pane is not shown.
- **PANE-15** In reduced motion the crossfade is 120 ms, opacity only (**A11Y-1**, the card row). Nothing else differs.

### Place

- **PANE-16** The pane must follow [Layout](#layout): a phone outline at 768 px and wider, and a one-line strip below 768 px.
- **PANE-17** Below 768 px the pane must be a strip, not a phone: one row at least 44 px high with a 1 px `--ls-color-rule` outline and `--ls-radius-card`, holding "Customer's app", `ILLUSTRATION`, the glyph, the word and the amounts. The strip may wrap to more lines; it must not scroll sideways (**A11Y-30**).
- **PANE-18** In compare mode the pane must show no screen. The two designs can leave the customer with different screens, and a step has one app view. The phone, or the strip, shows the sentence "The app view is off in compare mode." in the control type role and `--ls-color-muted`, and the live sentence says it once.
- **PANE-19** The pane is present only on a lesson that has at least one app view (size amendment: 1.5 KB of site script).

## Lens

The lens is a set of short notes on a step, seen through three questions: what could an attacker do here, what is in regulated scope, and what would an auditor find. It ships as text (ruling 5). The drawn overlay is P1-48 and P1-49.

```text
▸ Security and compliance notes (2)

▾ Security and compliance notes (2)
  ┌ ─ ─ ─ ─ ─ ─ ─ ┐
    ATTACKER VIEW     A resend with a changed amount and the same key is
  └ ─ ─ ─ ─ ─ ─ ─ ┘   refused, because the stored request does not match.

  ⛓ AUDIT TRAIL       The key row links both attempts to one payment.
                      Commonly mapped to: <control name, a link>.
  Disclaimer sentence.
```

### Kinds

- **LNS-1** A note must be one of three kinds. Each kind has a label and a mark, and both are always shown.

| Kind id    | Label           | Mark                                                                                                     | The note says                                                       |
| ---------- | --------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `attacker` | `ATTACKER VIEW` | The label sits in the fault tag's box: a 1 px `--ls-dash-broken` outline in `--ls-color-ink` (**FLT-5**) | What a hostile party gains or loses at this step, and what stops it |
| `scope`    | `SCOPE`         | A 12 px swatch of the regulated-scope hatch with its 1 px ink outline (**ID-14**), before the label      | What this step puts in or takes out of a regulated scope            |
| `audit`    | `AUDIT TRAIL`   | The seal glyph at 16 px in `--ls-color-ink`, before the label                                            | What record this step leaves and what an auditor can check from it  |

- **LNS-2** A label must use the chip type role in `--ls-color-ink`. A note's text uses the body type role. No kind has a colour: all three are ink, and they differ by label and mark (**COM-2**).
- **LNS-3** The three marks are forms the language already has: the fault tag's box, the scope hatch and the seal. No sprite symbol is added. A wish for an attacker glyph belongs to the threat grammar (P1-48).
- **LNS-4** A step must have at most three notes, at most one of each kind, in the order attacker, scope, audit. A note is 50 words or fewer, plain text.

### Content frame

- **LNS-5** An `attacker` note must state defences and effects only (plan finding 6). It must not give a method, a sequence of actions, a payload, a tool or a value that would make an attack work. It names what the design refuses and what the customer or the bank would lose without it.
- **LNS-6** A `scope` or `audit` note must name one control by its slug. The page shows it after the note as "Commonly mapped to:" and the control's name. No note may say that a design complies with, satisfies or meets a rule.
- **LNS-7** A lens that holds a `scope` or `audit` note must end with the disclaimer of [`docs/disclaimer.md`](../disclaimer.md), word for word, in the control type role and `--ls-color-muted`.
- **LNS-8** The control's name is the one link a companion may hold. It goes to the control's note in the knowledge base and is underlined, so it does not rely on colour.

### Disclosure, focus and names

- **LNS-9** The lens of a step must be a native `details` element at the end of the step's item in the step list. It needs no script and must not be given one. It is closed by default.
- **LNS-10** The `summary` must read "Security and compliance notes (n)" in the control type role, be at least 44 px high, and show the focus ring of **A11Y-25**. Its accessible name adds the step: "Security and compliance notes for step 7, 2 notes".
- **LNS-11** The focus order is the summary, then each control link in note order. A note is text and takes no focus.
- **LNS-12** Opening and closing must not animate, in full or reduced motion. The browser's own disclosure triangle is the only indicator.
- **LNS-13** In print every lens must be open, with its notes, links and disclaimer.
- **LNS-14** The text form of a note is its label in sentence case, a colon and its text: "Attacker view: ...". The notes are already text in the step list, so they need no second form. A step with no notes shows no lens and no empty summary.

## Layout

The predict card and the pane sit in one **companion row**, directly under the player and above the step list. The lens sits inside the step list (**LNS-9**).

```text
1200 px and wider, and 768 to 1199 px

 ┌────────────────────── <sd-player> ───────────────────────┐
 │ invariant bar, scene viewport, card, transport, timeline │
 └──────────────────────────────────────────────────────────┘
 ┌─ pane: 240 px ─┐  ┌─ predict card: the rest, to 70ch ────┐
 │ phone outline  │  │ shown while a question is in view    │
 └────────────────┘  └──────────────────────────────────────┘
 step list ...

Below 768 px

 <sd-player> (cropped scene, bottom sheet)
 [ Customer's app  ILLUSTRATION  ⧗ Pending  120.00 EUR ]
 ┌─ predict card, full width ───────────────────────────────┐
 └──────────────────────────────────────────────────────────┘
 step list ...
```

- **LAY-1** No companion may be placed over the scene viewport, at any width or zoom (**CAM-13**). A companion is HTML at device size: the camera never moves or scales it, and it takes no pointer or key event from the scene.
- **LAY-2** The companion row must come directly after the player in the document and before the step list. Inside it the pane comes first and the predict card second, at every width. The visual order must match the document order, and styling alone must not reorder them (**CMP-11**).
- **LAY-3** At 768 px and wider the row must have two columns with a `--ls-space-16` gutter: the pane in a column of 240 px at the start, and the predict card in the rest, to at most `--ls-measure-prose`. At 1200 px the scene is already at its smallest scale (**ID-5**: 864 px), so the pane must not take a third column from the player.
- **LAY-4** Below 768 px the row must be one column: the pane as a strip (**PANE-17**), then the predict card at full width.
- **LAY-5** When no question is in view, the predict card's column is empty and the pane keeps its place and size. When a lesson has no app view, the predict card starts at the row's start. When a lesson has neither, the row is not in the document.
- **LAY-6** The row's block size may change only when the predict card changes state. That change is a cut with the crossfade of **PRD-9**; the row must not animate its size (**MOT-8**).
- **LAY-7** Below 768 px the bottom sheet must never cover a focused control of the predict card (**A11Y-26**): the page keeps the scroll padding the sheet already needs.
- **LAY-8** The predict card and the pane are drawn as panels: a `--ls-color-card` fill, `--ls-radius-card`, `--ls-space-16` of padding and a 1 px outline in `--ls-color-rule`; the phone keeps its own ink outline inside the pane. Once **ID-24** takes effect (P1-149) both may add `--ls-elevation-chrome`, and they keep their outline.
- **LAY-9** In compare mode the row keeps its place under the player at every width. The pane shows the sentence of **PANE-18** and no question is asked (**PRD-14**).
- **LAY-10** In print the companion row is not printed. The step list carries every text form (**COM-5**).

Focus order on a lesson page, top to bottom: the header links, the player's controls and nodes, the predict card's controls when a question is Asked or Revealed, then the step list with its lens summaries and control links. The pane adds no tab stop.

## Fixed strings

English text for i18n. A lesson never holds these. The key names are for P1-142 to P1-145 to settle; the words are fixed here.

| Use                         | Text                                                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Step label                  | `Step {number} / {count}`; with a stage `Step {number} / {count} · {stage}`                                                 |
| Step label, accessible name | `Step {number} of {count}`; with a stage `Step {number} of {count}, stage: {stage}`                                         |
| Stage labels                | Request, Authorise, Record, Ledger write, Reply, Timeout, Retry, Inquiry, Reverse, Settle, Reconcile                        |
| Simplified model            | Simplified model                                                                                                            |
| Simplified model, sentence  | This lesson plays a simplified model of a payment system. Real systems have more parties, more states and more rules.       |
| Predict heading             | `Predict · before step {number}`; accessible name `Predict, before step {number}`                                           |
| Predict buttons             | Check; Skip; `Replay step {number}`                                                                                         |
| Predict hint                | Choose an answer, or skip.                                                                                                  |
| Predict status              | `A question waits before step {number}.`; Answer or skip the question to go on.                                             |
| Predict result lines        | `Your prediction: {option}`; `Step {number} shows what happens.`; Question skipped.; `What happens: {answer}`               |
| Predict verdicts            | You predicted this.; The system did something else.                                                                         |
| Predict, static prose       | `Question before step {number}:`                                                                                            |
| Pane heading and tag        | Customer's app; Illustration                                                                                                |
| Pane sentence               | What the customer sees at this step.                                                                                        |
| Pane title on the phone     | Payments app                                                                                                                |
| Screen words                | Ready to pay; Sending; Pending; Paid; Payment failed; Checking your payment; Account activity                               |
| Statement row label         | Payment taken                                                                                                               |
| Pane, no view yet           | No change on the customer's screen yet.                                                                                     |
| Pane, compare mode          | The app view is off in compare mode.                                                                                        |
| Pane live sentence          | `The app shows: {word}, {amount}.`                                                                                          |
| Pane text form              | `The customer's app shows: {word}, {amount}.`                                                                               |
| Lens summary                | `Security and compliance notes ({count})`; accessible name `Security and compliance notes for step {number}, {count} notes` |
| Lens labels                 | Attacker view; Scope; Audit trail                                                                                           |
| Lens control line           | `Commonly mapped to: {control}`                                                                                             |

Upper case is a style (**TYP-7**), never the stored text.

## Tokens and roles in use

| Companion    | Surfaces and lines                                     | Type roles                                   | Palette roles and glyphs                                                           | Motion                                |
| ------------ | ------------------------------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------- |
| Step label   | The card's own                                         | Chip                                         | Muted, Ink; no glyph                                                               | The card's `--ls-motion-quick`        |
| Simplified   | The status badge's outline                             | Control                                      | Ink, Muted; no glyph                                                               | None                                  |
| Predict card | `card`, `rule`, `--ls-radius-card`, `focus-ring`       | Chip, Card title, Body, Control              | Ink, Muted; tick and cross in Ink                                                  | `--ls-motion-quick`, `--ls-ease-fade` |
| Pane         | `card`, `rule`, `--ls-stroke-line`, `--ls-radius-card` | Node name, Chip, Card title, Amount, Control | Waiting, Committed, Failed, Unknown (Muted); hourglass, tick, cross, question mark | `--ls-motion-quick`, `--ls-ease-fade` |
| Lens         | `rule`, `--ls-dash-broken`, `hatch`                    | Chip, Body, Control                          | Ink, Muted; seal                                                                   | None                                  |

Contrast, from the measured tables of `tokens.md`, in both themes: Ink and Muted text on `card` and `canvas` pass 4.5:1 (Muted is the lowest, 5.25:1 on the Sheet canvas). The state glyphs of the pane sit on `card`, where the lowest is Committed in Sheet at 5.23:1, above the 3:1 a glyph needs. The "Check" button is `canvas` on `ink`, 15.19:1 in Sheet and 15.65:1 in Vault. The hatch swatch is texture: its ink outline and its label carry it. The focus ring is the Ink value, 15:1 or better on both surfaces.

## Worked example: A2

Indicative only. P1-146 owns the content, and the Fintech SME Reviewer checks it there. It shows how the lists read on the break and the fix of A2, "Timeouts, retries and the unknown outcome".

| Step            | Card      | Stage          | App view                 | Predict                                                     |
| --------------- | --------- | -------------- | ------------------------ | ----------------------------------------------------------- |
| `timer-rule`    | SITUATION | `request`      | `sending`, one amount    | None                                                        |
| `good-day`      | SITUATION | `ledger-write` | `done`, one amount       | None                                                        |
| `answer-lost`   | FAILURE   | `reply`        | `sending`, one amount    | "The timer fires with no answer. What does the service do?" |
| `charged-twice` | FAILURE   | `retry`        | `statement`, two amounts | None: it is the proof                                       |
| `held-unknown`  | MECHANISM | `timeout`      | `pending`, one amount    | None                                                        |
| `inquire`       | MECHANISM | `inquiry`      | Carried: `pending`       | None                                                        |
| `found`         | MECHANISM | `reply`        | Carried: `pending`       | None                                                        |
| `paid-once`     | MECHANISM | `reply`        | `done`, one amount       | None                                                        |

The label of step 4 reads `STEP 4 / 18 · REPLY`, and the announcement "Step 4 of 18. Reply. Failure. The money moved, but the answer is lost."

## Conformance

The design gate and the accessibility gate check these on each building pull request, with captures at 1280, 768 and 375 px in both themes and in reduced motion.

| #   | Check                                                                                                            | Rules                            | Method  |
| --- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------- | ------- |
| L1  | A lesson without stages has byte-identical captures. A lesson with stages shows the label on every card          | STG-6                            | Test    |
| L2  | The stage is plain text with no box and no state colour; the label wraps only at the dot at 288 px               | STG-2, STG-3, STG-5              | Inspect |
| L3  | The card, the announcement, the transcript and the static list give the stage in the forms of the table          | STG-13                           | Test    |
| L4  | Every stage in a lesson is on the closed list                                                                    | STG-9                            | Test    |
| L5  | "Simplified model" and its sentence are on every lesson page, as text                                            | SMP-1 to SMP-3                   | Test    |
| L6  | Each of the four predict states shows its row of the table, in both themes                                       | PRD-5, PRD-6                     | Inspect |
| L7  | Skip, and every other way out, works at once; nothing is stored or sent                                          | PRD-4, PRD-12                    | Test    |
| L8  | A request to advance while a question waits moves focus to the group and speaks once                             | PRD-11, PRD-21                   | Test    |
| L9  | Focus is never lost when "Check" or "Skip" leaves the page                                                       | PRD-20                           | Test    |
| L10 | With script off the question, the answer and the reason read as prose; no control shows                          | PRD-24                           | Test    |
| L11 | The pane shows only screens of the closed set, and every amount is a run value                                   | PANE-3, PANE-6, COM-3            | Test    |
| L12 | Each screen shows its glyph and word; nothing in the pane takes focus or looks like a control                    | PANE-4, PANE-8                   | Inspect |
| L13 | The pane's live sentence is sent once per change and never while the scrubber moves                              | PANE-13                          | Test    |
| L14 | The pane is a phone from 768 px and a strip below; it shows no screen in compare mode                            | PANE-16 to PANE-18, LAY-3, LAY-4 | Inspect |
| L15 | Each lens note shows its label and its mark; no kind differs by colour                                           | LNS-1, LNS-2                     | Inspect |
| L16 | A scope or audit note links one control with "Commonly mapped to:", and the lens ends with the disclaimer        | LNS-6, LNS-7                     | Test    |
| L17 | An attacker note states defences and effects only                                                                | LNS-5                            | Review  |
| L18 | No companion sits over the scene viewport; document order matches visual order at 1280, 768 and 375 px           | LAY-1, LAY-2                     | Inspect |
| L19 | No axe violation in either theme; every control is 44 px or more; the idle check is clean while a question waits | COM-7, PRD-16, PRD-17, LNS-10    | Test    |
| L20 | In reduced motion every change is an opacity crossfade of 120 ms or a cut                                        | STG-7, PRD-23, PANE-15, LNS-12   | Test    |

## Open points

These go to the Product and Team Lead with the design gate. None blocks P0-83 or P1-142.

1. **The pane is under the player, not beside the scene.** At 1200 px the scene is at its smallest scale, and the page shell is 1232 px wide, so there is no third column (**LAY-3**). On a 1280 by 720 screen the pane is below the fold while the scene plays. A place beside the scene needs a slot in the player's card column, which is outside ruling 1 and the files of P1-144. Recommendation: ship the row now and decide on a slot with the camera (P1-147), when the scene viewport can give up width without shrinking text.
2. **The attacker note has no glyph of its own.** It reuses the fault tag's broken box (**LNS-1**, **LNS-3**). A drawn glyph would be a new icon and waits for the threat grammar (P1-48).
3. **The proof step is the next step** (**PRD-3**). The schema rule of P0-83 says "a later step of the same scenario". If a later step may be the proof, the card must name that step, and the reveal waits for it. The design asks P0-83 to keep the proof on the next step.
4. **The twelfth stage** is open (**STG-9**).
5. **Screens not in the set:** declined and refunded. They wait for a lesson that needs them, such as B5 or D3.

## Not in this task

- Code, i18n keys and tests: P1-142 to P1-145.
- Style-guide specimens. The style guide (`packages/tokens/styleguide/index.html`) is a hand-written page with no data file, so each building task adds the specimen of its component there.
- The drawn threat overlay: P1-48 and P1-49.
- The camera, the motion accents and the paper tokens: the [amendments](../design-language.md#amendments-of-2026-12-12) to the design language give their rules; P1-147 to P1-149 build them.
