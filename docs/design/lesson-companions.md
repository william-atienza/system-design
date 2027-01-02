# Lesson companions: stage tag, predict card, customer-app pane and lens

Owner: P1-141 (Motion and Visual Designer). Status: normative for P1-142 to P1-146. Date: 2026-12-12. Amended on 2026-12-21 by P1-150 for the Live Rails redesign: see [Live Rails amendments](#live-rails-amendments).

A scene shows what the system does. Four companions help a learner follow it:

- the **step label** says where the step sits in the payment's life: "STEP 2 / 5 · LEDGER WRITE";
- the **predict card** asks what happens next, before a later step shows it;
- the **customer-app pane** shows what the customer sees on the phone at this step;
- the **lens** adds notes on attack, regulated scope and audit to a step.

A fifth, small one is the **simplified-model label** on every lesson page.

This page gives each companion numbered rules. A rule is a sentence with "must", as in the [design language](../design-language.md#how-to-read-this-specification). The companions add no token, no palette role, no icon and no glyph.

Sources:

- The batch 13 plan: rulings 1 to 7, and its two amendments (visual stack, player size).
- [ADR-009](../adr/ADR-009-visual-stack.md), for the camera viewport, and [ADR-010](../adr/ADR-010-live-rails-visual-rules.md), for the plate that replaces the elevation token.
- The design language: [`design-language.md`](../design-language.md), [`tokens.md`](../design-language/tokens.md) and [`kind-to-visual.md`](../design-language/kind-to-visual.md).
- The notes on two reference sites. They teach in 2 to 10 numbered steps with a stage tag, ask before they advance, show a live app beside the diagram, and label the model as simplified. Their look is not copied: their paper colour fails this palette's contrast rule (**ID-23**).

Who builds what:

| Companion              | Lives in                                          | Built by | Rules                                |
| ---------------------- | ------------------------------------------------- | -------- | ------------------------------------ |
| Step label, stage tag  | `<sd-player>` (card, transcript), static prose    | P1-142   | **STG-1** to **STG-13**              |
| Simplified-model label | Site, lesson header                               | P1-142   | **SMP-1** to **SMP-4**               |
| Predict card           | Site script and static HTML; a hold in the player | P1-143   | **PRD-1** to **PRD-27**              |
| Customer-app pane      | Site script and static HTML                       | P1-144   | **PANE-1** to **PANE-20**            |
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
- **COM-13** Where a companion's accessible name differs from its visible text, the name must be built from text in the document: the wording for assistive technology is visually hidden text, and the styled visible text beside it carries `aria-hidden="true"`. `aria-label` must not be used on a `span`, a `div` or a `summary`: it is not exposed reliably on plain text, and on a `summary` it replaces the visible words (WCAG 2.5.3). A group is named with `aria-labelledby` that points at its visible heading.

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
- **STG-4** The label must open the card's label row, under the accent rule, with the type label at the row's end (**CARD-2**). Where the two do not fit on one line, the type label goes under the step label with `--ls-space-4` between the lines. The card's other parts keep **CARD-2** (Live Rails, P1-152: until then the label is a line of its own above the type label).
- **STG-5** The label may wrap only at the middle dot. `STEP n / N` and the stage's label must each stay on one line in the step card of the 320 px rail, whose text is 285 px wide.
- **STG-6** A lesson uses stages or it does not. In a lesson where no step has a stage, the card must show no step label, and every capture stays as it is today. In a lesson that uses stages, every card shows the label; a step without a stage shows `STEP n / N` alone, so the card's lines do not jump between steps (**CARD-5**).
- **STG-7** The label changes with the card, in the card's crossfade of `--ls-motion-quick` (**CARD-5**). It has no motion of its own. In reduced motion it changes in the card's 120 ms crossfade.
- **STG-8** Withdrawn by Live Rails (P1-152) with the bottom sheet (**RSP-9**): the step card is in the page flow at every width and always shows its label row. Until P1-152 merges, the collapsed bottom sheet below 768 px shows the type label and the title only, and the step label is the first line of the expanded sheet.

### The closed stage list

- **STG-9** A stage must be one of this list. A lesson holds the slug; the label comes from i18n as `stage.<slug>`. No lesson, no author and no translation may add a stage or change what one means.

| Order | Slug           | Label          | A step has this stage when it shows                                                                                                                   |
| ----- | -------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `request`      | `REQUEST`      | An instruction to pay leaves its sender and reaches the service that will act on it                                                                   |
| 2     | `authorise`    | `AUTHORISE`    | A party decides whether the payment may go ahead: who is asking, limits, funds, fraud or rate rules. A hold on funds belongs here                     |
| 3     | `record`       | `RECORD`       | A service writes its own durable row: a payment status, an idempotency key, an outbox row. No money moves on the books                                |
| 4     | `ledger-write` | `LEDGER WRITE` | The book of record posts the entry, debits and credits. Money moves on the books                                                                      |
| 5     | `reply`        | `REPLY`        | An answer travels back toward the sender, or is lost on the way                                                                                       |
| 6     | `timeout`      | `TIMEOUT`      | A deadline passes with no answer. The outcome is unknown, not failed                                                                                  |
| 7     | `retry`        | `RETRY`        | The same instruction is sent again                                                                                                                    |
| 8     | `inquiry`      | `INQUIRY`      | A read-only question about an earlier instruction. It moves no money                                                                                  |
| 9     | `reverse`      | `REVERSE`      | A posted payment is undone by a new, opposite entry: a reversal, a refund or a compensation. Releasing a hold that never posted also takes this stage |
| 10    | `settle`       | `SETTLE`       | Money moves between institutions' settlement accounts to pay what they owe for cleared payments, one by one (gross) or as a net amount per cycle      |
| 11    | `reconcile`    | `RECONCILE`    | Two records of the same payments are compared and the differences are resolved                                                                        |

Notes on the list:

- Ruling 2 allows twelve. Eleven are used. The twelfth place is kept for the first lesson that needs it. The known candidates are a publish stage for the outbox lesson (D1), and a `clear` stage (`CLEAR`: institutions exchange the payment messages and work out what each owes) for the first interbank lesson. `settle` speaks of cleared payments; until a lesson needs `clear`, clearing has no stage of its own.
- The starting list had `AUTH`. In payments "auth" is read as authentication by some teams and as authorisation by others, so the tag is the whole word. Authentication (proving who is asking, for example strong customer authentication or 3-D Secure) is a separate check whose result the authorise step uses. This simplified list folds it into `authorise`, so it has no stage of its own.
- `record`, `timeout` and `reverse` are added to the starting list. A1, A2 and B1 turn on the service's own row and on the deadline; the saga lesson (D3) turns on the reversal.
- `reverse` covers every undo: the opposite entry for a posted payment, and the release of a hold that never posted, which is the undo of `authorise`. A chargeback is a reverse that the payer's bank starts; it waits for a later lesson and gets no stage of its own.
- The order is the usual order in a payment's life. It is for reading the list. A lesson may show stages in any order and may repeat one.

- **STG-10** A stage's label must be 14 characters or fewer in English and 24 or fewer in any other language, and must fit **STG-5**.
- **STG-11** A stage names a place in the payment's life, not an outcome. A step where a reply is lost has the stage `reply`; the card type FAILURE and the scene say that it failed.
- **STG-12** A step that plays no part of the payment may have no stage: the stakes, the trade-offs, when not to use the design, the compliance notes and the decide questions. Which steps the schema requires to have one is P0-83's rule.

### Text forms and names

- **STG-13** The stage must appear in every text form of the step, in sentence case with a full stop, straight after the count:

| Where                          | Without a stage                              | With a stage                                                   |
| ------------------------------ | -------------------------------------------- | -------------------------------------------------------------- |
| Card, visible                  | No label (**STG-6**), or `STEP 4 / 18`       | `STEP 4 / 18 · REPLY`                                          |
| Card, accessible text of label | "Step 4 of 18"                               | "Step 4 of 18, stage: Reply"                                   |
| Polite announcement (A11Y-16)  | "Step 4 of 18. Failure. The answer is lost." | "Step 4 of 18. Reply. Failure. The answer is lost."            |
| Transcript heading             | "Step 4 of 18. Failure. The answer is lost." | "Step 4 of 18. Reply. Failure. The answer is lost."            |
| Static step list               | "Step 4 of 18" (hidden from sight, as today) | `STEP 4 / 18 · REPLY`, visible, with the accessible text above |

The visible label is upper case by style only. The text in the document is sentence case, so a screen reader does not spell it out. The slash is read as "of". The label is plain text and takes no `aria-label` (**COM-13**): it holds the accessible text of the table as visually hidden text, and its styled visible text carries `aria-hidden="true"`.

Focus: the label is text. It is not focusable and adds no tab stop.

## Simplified-model label

- **SMP-1** Every lesson page must show the words "Simplified model" as a tag in the meta line of the lesson's head (**LSN-1**), beside the status badge, in the data type role and `--ls-color-ink`, with the outline and padding of the status badge. It has no glyph and no state colour.
- **SMP-2** One fixed sentence from i18n must be on the page, in `--ls-color-muted`: "This lesson plays a simplified model of a payment system. Real systems have more parties, more states and more rules." The sentence is the same on every lesson and is not lesson data (ruling 7). It sits at the end of the script (**LSN-10**), and the tag of **SMP-1** names it with `aria-describedby`, so that a screen reader hears it with the tag (Live Rails, P1-152: until then the sentence follows the label in the header).
- **SMP-3** The label and its sentence are text. They are not a control and not a tooltip, and the sentence is always visible.
- **SMP-4** The label must not replace or shorten the disclaimer of [`docs/disclaimer.md`](../disclaimer.md).

## Predict card

A predict step ends with a question. The learner answers or skips, and a later step, the question's **reveal step**, is the proof. Nothing is stored and nothing is sent (ruling 3, owner decision 6).

```text
┌────────────────────────────────────────────────────┐
│ PREDICT · ANSWER IN STEP 5                         │  chip role, muted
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

In the examples of this section the predict step is step 4 and its reveal step is step 5. The reveal step may be further on: with the reveal on step 7, every "5" below reads "7".

### What a question is

- **PRD-1** A lesson must have at most three predict steps (ruling 3). A question has two to five options and exactly one answer. The question, each option and the reason are plain text in `steps.<lang>.md`.
- **PRD-2** The question must be 140 characters or fewer, each option 80 or fewer, and the reason 40 words or fewer. The reason is a short explanation of why the system does what the answer says. It is shown only with the answer: in the Revealed and Skipped states and in the static prose (**PRD-24**). An option must be a thing the system does, never "all of the above" or "none of these".
- **PRD-3** The proof of a question is its **reveal step**: the step the question names in the `reveal` field of schema 1.2, a later playing step of the same scenario (rule `predict-reveal`). It is often the step after the predict step, and it need not be. The reveal step must show the answer in the scene and say it in its card. A question whose answer no step shows must not be asked. Every step number in the card's texts must be the number of the reveal step, and never the number of the predict step or of the step after it.
- **PRD-4** The predict card and the "Decide" quiz of part 9 (P1-27) are two things. A predict question must not be scored, counted, stored in the progress store, written to the URL or sent anywhere. Its state lives in page memory and ends with the page or with a re-run (**FLT-7**).

### The four states

- **PRD-5** A question must be in exactly one of four states, and each state must show what this table gives. Before its predict step first completes, a question has no state and no card.

| State    | Entered when                                                                                   | The card shows                                                                                                                                         | The player                                                  |
| -------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Asked    | The predict step completes, in a visit where the question has no state yet                     | The question, the options as a radio group with none chosen, "Check" and "Skip"                                                                        | Held (**PRD-10**)                                           |
| Answered | The learner presses "Check" with an option chosen                                              | "Your prediction:" and the chosen option's text, then "Step 5 shows what happens."                                                                     | Released (**PRD-13**)                                       |
| Revealed | After an answer: the reveal step completes, or the learner seeks to the reveal step or past it | The prediction, then the verdict as a glyph and a sentence, then "What happens:" and the answer's text, then the reason, then a "Replay step 5" button | As the learner left it                                      |
| Skipped  | The learner presses "Skip", or leaves the held step in any other way                           | "Question skipped.", then "What happens:" and the answer's text, then the reason                                                                       | Released. It goes back to what it was doing before the hold |

- **PRD-6** The verdict must be a 20 px glyph before a sentence in the body type role. The sentence is in `--ls-color-ink`. A match is a green tick (`--ls-color-committed`) and "Your answer is correct!" A miss is a red cross (`--ls-color-failed`) and "The system did something else." The glyph is decorative (`aria-hidden="true"`) and the sentence is the accessible text. The owner asked for the colours and the first sentence on 2026-12-25. The colour is never the only sign: the shape and the sentence say the same (**PAL-1**). The verdict must not blame the learner or use an alarm word (**CARD-4**).
- **PRD-7** "Check" pressed with no option chosen must not change the state. It must show the hint "Choose an answer, or skip." under the group in the control type role and `--ls-color-muted`, tie the hint to the group with `aria-describedby`, and move focus to the first option. "Check" must not be disabled, so it stays reachable and says why it did nothing.
- **PRD-8** A question must hold the player at most once in a page visit. When the learner comes back to a step where the question is in view (**PRD-25**), the card shows the state the question is in, Answered, Revealed or Skipped, and the player is not held.
- **PRD-9** A change of state must be a crossfade of `--ls-motion-quick` on the card's content. The card must not slide, grow by animation, shake or flash. The reveal step, and every step between the question and it, must never be shown in any colour, mark or motion that depends on the learner's answer: the scene is the same for every learner.

### From the question to the reveal

- **PRD-25** A question is **in view** when all of these hold: it has a state; the player plays the question's scenario and is not in compare mode; and the current step is the predict step, the reveal step or a step between the two. The card must be shown while its question is in view, in the question's state, and at no other time, except as **PRD-26** keeps it. So an Answered card stays, with "Step 5 shows what happens.", on every step up to the reveal step and while the reveal step plays; a Revealed or Skipped card stays up to and on the reveal step. On a step before the predict step or after the reveal step, the card's column is empty (**LAY-5**). One question is in view at a time: a predict step must not sit between another question's predict step and its reveal step, and must not be that reveal step.

### The hold

- **PRD-10** While a question is Asked, the player must not advance by itself. Continuous play pauses at the end of the predict step (ruling 3: "autoplay pauses there"), and the play button shows the paused state.
- **PRD-11** While a question is Asked, a request for the next step or for play (the next button, the play button, Right arrow, Space, `P`) must count as a skip, and the player must go on at once. Play plays on. Next plays one step. Focus stays on the control that has it. When focus is in the card, it moves as **PRD-20** says. (Changed: the first version held the player and moved focus to the question. The buttons then looked broken, because nothing on the screen gave the reason.)
- **PRD-12** A question must never block (ruling 3). "Skip" is always shown while a question is Asked. Every other way out works at once and counts as a skip: play and the next step (**PRD-11**), the previous step, the scrubber, a jump key, Home, End, a scenario or seed change, compare mode, the fault deck. No dialog asks the learner to confirm. In each published lesson, a learner who presses only Play, or only Next, must get to the last step.
- **PRD-27** While a question is Asked, a visible line must say "A question waits. Play or Next skips it." It is on the top edge of the deck, at the start side, so it is in view when the controls are, at each width. Below 640 px, where the scene has no free margin, it covers the names of the parts and no part of the scene. It moves no control, and it takes no pointer or key event. It starts with the diamond that a step with a question has on the route (**LSN-5**). The line comes and goes with the card's change of state, as a cut. It is not a live region: the status line says the same words (**PRD-21**).
- **PRD-13** "Check" releases the hold, and play goes on as it was before the hold. If continuous play was on, it goes on through the steps between, through the reveal step and past it; it does not pause at the reveal step. If the player was paused, it plays the next step once and pauses again; the learner steps on to the reveal step as on any other step. Only an Asked question holds the player: an Answered one never does. "Skip" releases the hold and changes nothing else: a paused player stays paused, and continuous play goes on.
- **PRD-14** In compare mode no question is asked, no card is shown and the player is never held. When compare mode turns on, a question that is Asked becomes Skipped and one that is Answered becomes Revealed.
- **PRD-15** The hold is the only thing the predict card adds to `<sd-player>` (size amendment: 0.5 KB). The card itself is a site script and static HTML, present only on a lesson with a predict step.

### Controls, focus and names

- **PRD-16** The options must be native radio inputs in a `fieldset` whose `legend` is the question. Each option's row is at least 44 px high, and the whole row is its label (**A11Y-27**). A row is an outlined box with the radio, a letter (A, B, C) and the option's text. The letter is hidden from assistive technology. The outline is `--ls-color-zone-rule`; the chosen row has an ink outline and a `--ls-color-canvas` fill. The radio is drawn with tokens: a 24 px ring in ink, and a 12 px ink disc when it is chosen. The disc grows over `--ls-motion-instant`, and in reduced motion it appears at once. In forced colours the browser draws the radio. The group is one tab stop; Up and Down move between options, as the key map says for a group.
- **PRD-17** "Check" and "Skip" must be native buttons at least 44 px high, "Check" first. "Check" is drawn as a toggle that is on in **FLT-3**: a solid `--ls-color-ink` fill with its label in `--ls-color-canvas`. "Skip" is drawn as one that is off: a 1 px `--ls-color-ink` outline on `--ls-color-card`. "Replay step 5" is drawn as "Skip" is.
- **PRD-18** The card must be a group named by its heading line with `aria-labelledby` (**COM-13**). The heading reads `PREDICT · ANSWER IN STEP 5`, and its accessible text is "Predict, answer in step 5". The number is the reveal step's (**PRD-3**), in every state. The heading line is in the chip type role and `--ls-color-muted`. The question uses the card-title type role, the options and the reason the body type role.
- **PRD-19** The focus order inside the card must be: the radio group, "Check", "Skip". In the Answered, Revealed and Skipped states the card has no form control; Revealed has the one button "Replay step 5".
- **PRD-20** When "Check" or "Skip" is pressed, the button leaves the page, so focus must move to the card's result line ("Your prediction: ..." or "Question skipped."), which takes focus by script only (`tabindex="-1"`) and shows the focus ring of **A11Y-25**. The "Your prediction: ..." line must be one element in the Answered and Revealed states: the verdict is added under it and the line is not replaced, so it keeps focus when the reveal comes. Focus must never be left on a removed element or sent to the top of the page.
- **PRD-26** The card must never be removed, hidden or emptied while focus is inside it. When its question leaves view (**PRD-25**) while the card holds focus, the card must stay as it is, with its texts and its button, until focus leaves it; it is removed as soon as focus is outside it. This covers continuous play that runs past the reveal step after "Check" or after "Replay step 5", a seek, and compare mode turning on. The player is never held for it. If another question becomes Asked while a card is kept in this way, the new question takes the card, and focus must move to the new card's heading line, which takes focus by script only (`tabindex="-1"`); the status line then says that a question waits. No change of state, step, scenario or mode may leave focus on a removed element or send it to the top of the page.
- **PRD-21** The card must have one status line with `role="status"`. It announces, politely and once each: that a question waits ("A question waits. Play or Next skips it. Step 5 shows the answer."), and the verdict with the answer when the question is Revealed. It must not announce while the scrubber moves (**A11Y-19**), and it must not repeat the player's own step announcement (**A11Y-16**).
- **PRD-22** "Replay step 5" must go to the reveal step and replay it from its start, as the `R` key does while that step is current. When the reveal step is already the current step, it replays in place. `R` stays a key of the player: it works while focus is in the player, not in the card (**A11Y-21**).

### Reduced motion, no script and text forms

- **PRD-23** In reduced motion a change of state is an opacity crossfade of 120 ms and nothing changes position by animation (**A11Y-2**). The reveal step plays in its reduced form (**A11Y-1**), and continuous play holds it for at least 2 seconds (**A11Y-6**). The states, the hold and the texts are the same.
- **PRD-24** With script off the question must read as static prose in the predict step's item of the step list: "Question (answer in step 5):" and the question, the options as a plain list, "What happens:" and the answer's text, then the reason. No radio, no button and no hidden answer is shown. The player's transcript says the stage and the card as before; the question's text form is this prose. With script on, the site script must set the `hidden` attribute on this prose when it starts, so the answer is not on the screen or in the accessibility tree under a question that still waits.

## Customer-app pane

The pane shows what the customer sees while the system works. It is an illustration: a phone outline with one of nine fixed screens. The scene and the trace stay the only truth.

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

- **PANE-1** The pane must show one phone outline: a rectangle 112 px wide and at least 172 px high, with `--ls-radius-card`, a `--ls-stroke-line` outline in `--ls-color-ink` and a `--ls-color-card` fill. Its height grows with its content and is never fixed (**COM-10**). It has no notch, no camera, no brand, no logo and no plate of its own (**ICO-4**). The outline never changes with the screen: state is shown inside it (Live Rails, P1-152: until then 224 px wide and at least 288 px high).
- **PANE-2** The pane must carry, beside the phone at every width: the word `ILLUSTRATION` in the chip type role and `--ls-color-muted`, the heading "Customer's app" in the node-name type role, and the sentence "What the customer sees at this step." in the control type role and `--ls-color-muted`. Where the pane is narrower than 280 px the three go under the phone (Live Rails, P1-152: until then the heading and the word are above the phone and the sentence under it).
- **PANE-3** A screen must be one of this closed set (ruling 4). A lesson holds the screen id and its amounts; every word on a screen is a fixed string from i18n.

| Screen id   | Word on the screen    | Role and glyph         | Amounts                                            | Shown when                                                      |
| ----------- | --------------------- | ---------------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| `idle`      | Ready to pay          | None; chevron in ink   | None or one                                        | Before the customer acts                                        |
| `sending`   | Sending               | Waiting; hourglass     | None or one                                        | After the tap, before any answer reaches the app                |
| `pending`   | Pending               | Waiting; hourglass     | None or one                                        | The service accepted the payment and it is not final            |
| `done`      | Paid                  | Committed; tick        | None or one                                        | The app was told the payment succeeded                          |
| `done-both` | Both paid             | Committed; tick        | None                                               | The app was told that each of 2 payments succeeded              |
| `failed`    | Payment failed        | Failed; cross          | None or one                                        | The app was told the payment failed, or gave up                 |
| `unknown`   | Checking your payment | Unknown; question mark | None or one                                        | The app does not know the outcome and says so                   |
| `statement` | Account activity      | None; ink              | One to three lines, one amount each                | The customer looks at the account: what was taken, line by line |
| `balance`   | Balance               | None; ink              | One, and a line for its age when the app shows one | The customer looks at the money in the account                  |

- **PANE-4** A status screen (each one but `statement` and `balance`) must show, centred: the role's glyph at 16 px in a disc of 32 px, the word in the node-name type role and `--ls-color-ink`, and the amount, when there is one, in the data type role (**PANE-6**) and `--ls-color-ink`. The disc takes the outline of its role (**PAL-15**): solid ink for none, dotted for Waiting, broken for Failed and Unknown, and a solid fill with the glyph in `--ls-color-on-state` for Committed. The word "Ready to pay" must stay on one line. The glyph and the word carry the state; the colour only repeats it (**PAL-1**). The Unknown role takes `--ls-color-muted` and its question mark, as **K-25** gives it. (Live Rails, P1-152: until then the glyph has no disc, `idle` has no glyph, the word is in the card-title type role and the amount is in the amount type role.)
- **PANE-5** The `statement` screen must show its word as a heading and then one entry per line of the statement: a fixed label in the control type role and, on the line under it, the amount in the data type role, right-aligned on the decimal point (**TYP-5**). The label is "Payment taken" for a posted line and "Pending" for a held one that has not posted. A line is posted unless the lesson marks it pending; how the lesson marks it is P0-83's field. (Live Rails, P1-152: until then the label and the amount share one row.)
- **PANE-20** The `balance` screen must show, from top to bottom: its word in the control type role size and `--ls-color-muted`; the number of the amount at 16 px in the data font, weight 400 (**TYP-3**), in `--ls-color-ink`; and the currency code on the line below it, in the data type role and `--ls-color-muted`. A negative balance shows a true minus sign (U+2212) and no other mark or colour (**MON-3**). When the app shows the age, a 1 px `--ls-color-rule` line comes next, then the clock glyph and "Updated 480 ms ago" or "Updated now" at 12 px in `--ls-color-muted`. The age is a time of the run and never a written text. When the app shows no age, there is no line, no glyph and no word for it. The number stays at the same height in the three forms. The sentences of **PANE-13** and **PANE-14** add the age after the amount: "The app shows: Balance, 500.00 EUR, updated 480 ms ago."
- **PANE-6** An amount on a screen must be a run value, shown exactly as the string the build proved (**COM-3**, **TYP-10** to **TYP-13**), in the data type role. The number of the `balance` screen is the one exception: it has the data font at 16 px (**PANE-20**). An amount must never take a state colour (**MON-3**) and must never be cut, shortened or wrapped inside. The phone holds 13 characters of the data type role on a line, which is "99 999.00 EUR"; a longer amount is an authoring error. The build refuses it: P1-152 lowers the site's limit `APP_AMOUNT_MAX` from 22 to 13 (Live Rails, P1-152: until then the amount type role and 22 characters).
- **PANE-7** A screen says what the app tells the customer, which may be wrong. When the app shows "Paid" once and the ledger holds two debits, the pane shows `done` and the scene and the invariant bar show the truth. The pane must never correct the app, and the step's card must say the difference in words.
- **PANE-8** Nothing in the pane is a control. No part of a screen may look like a button, a field or a link, and nothing in the pane is focusable or answers a click.
- **PANE-9** `sending` and `pending` are still screens. The hourglass does not turn, and no spinner, bar or dot animates (**MOT-7**).

### Which view shows

- **PANE-10** With script on, the pane shows one view: the view of the current step. A step without an app view shows the view of the nearest earlier step that has one and plays the same scenario. Where there is none, the phone shows the sentence "No change on the customer's screen yet." in the control type role and `--ls-color-muted`.
- **PANE-11** The view must change on the player's `step-start`, `seek` and `design` events, by a crossfade of `--ls-motion-quick` inside the phone outline in which the new content also rises 8 px, as a card changes (**CARD-5**); in reduced motion it only fades. The outline and the pane's box must not move or resize. A view that stays the same does not fade. In play, a view must not show before the event that gives it (P1-144). Until then the phone shows what it had before the step, in the same run. Where it had nothing, it shows the sentence of **PANE-10**. In reduced motion the view changes at the start of the step. The events are:

  | Screen                      | Event                                                                                                                        |
  | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
  | `sending`                   | The first event of the app                                                                                                   |
  | `done`, `done-both`         | The message before the last change of the app to a state of the role Committed                                               |
  | `failed`, `unknown`         | The same, for the roles Failed and Outcome unknown. For `unknown`, a timeout of the app is also such an event                |
  | Each other screen           | The last message that the app gets in the step                                                                               |
  | No message comes to the app | For `balance`, the last row or posting that gives the amount. If there is none, the last message, row or posting of the step |

  A view with no event in its step changes at the start of the step, and so does a view whose event is in the first 480 ms.

- **PANE-12** The pane must be a group named by its heading and its `ILLUSTRATION` word with `aria-labelledby` (**COM-13**), so that it reads "Customer's app, illustration". Each view's accessible text is its sentence of **PANE-14**; the glyph is decorative there.
- **PANE-13** The pane must have one polite live sentence, sent only when the shown view changes and never while the scrubber moves (**A11Y-19**): "The app shows: Pending, 120.00 EUR." A screen with no amount drops the comma and the amount: "The app shows: Ready to pay." A carried view (**PANE-10**) is not announced again.
- **PANE-14** The text form of a view is one sentence: "The customer's app shows: Pending, 120.00 EUR." A screen with no amount reads "The customer's app shows: Ready to pay." For `statement`: "The customer's app shows account activity: payment taken 120.00 EUR; payment taken 120.00 EUR."; a held line reads "pending 120.00 EUR". With script off, each step that has an app view shows this sentence in its item of the step list, with the screen's glyph and word before it, and the live pane is not shown. With script on, the site script must set the `hidden` attribute on these sentences when it starts, so no app view is read twice.
- **PANE-15** In reduced motion the crossfade is 120 ms, opacity only (**A11Y-1**, the card row). Nothing else differs.

### Place

- **PANE-16** The pane must follow [Layout](#layout): the phone beside its caption, in the rail at 1000 px and wider and in the page's one column below that (Live Rails, P1-152: until then a phone outline at 768 px and wider, and the one-line strip of **PANE-17** below 768 px).
- **PANE-17** Withdrawn by Live Rails (P1-152): the pane has one form at every width, because a 112 px phone fits a 320 px page. Until P1-152 merges the pane is a one-line strip below 768 px: one row at least 44 px high with a 1 px `--ls-color-rule` outline and `--ls-radius-card`, holding "Customer's app", `ILLUSTRATION`, the glyph, the word and the amounts.
- **PANE-18** In compare mode the pane must show no screen. The two designs can leave the customer with different screens, and a step has one app view. The phone shows the sentence "The app view is off in compare mode." in the control type role and `--ls-color-muted`, and the live sentence says it once. (Live Rails, P1-152: until then the strip of **PANE-17** shows the sentence below 768 px.)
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
- **LNS-6** A `scope` or `audit` note must name one control or requirement by its slug: a regulated scope is a boundary that a requirement draws, not a control. The page shows it after the note as "Commonly mapped to:" and the name of the control or requirement. No note may say that a design complies with, satisfies or meets a rule.
- **LNS-7** A lens that holds a `scope` or `audit` note must end with the disclaimer of [`docs/disclaimer.md`](../disclaimer.md), word for word, in the control type role and `--ls-color-muted`.
- **LNS-8** The name of the control or requirement is the one link a companion may hold. It goes to its note in the knowledge base and is underlined, so it does not rely on colour.

### Disclosure, focus and names

- **LNS-9** The lens of a step must be a native `details` element at the end of the step's item in the step list. It needs no script and must not be given one. It is closed by default.
- **LNS-10** The `summary` must read "Security and compliance notes (n)" in the control type role, be at least 44 px high, and show the focus ring of **A11Y-25**. Its accessible name adds the step: "Security and compliance notes for step 7, 2 notes". The name is built from the summary's own text, never from `aria-label` (**COM-13**): the words "Security and compliance notes" are visible, " for step 7, 2 notes" is visually hidden text, and the visible "(2)" carries `aria-hidden="true"`.
- **LNS-11** The focus order is the summary, then each control link in note order. A note is text and takes no focus.
- **LNS-12** Opening and closing must not animate, in full or reduced motion. The browser's own disclosure triangle is the only indicator.
- **LNS-13** In print no lens is printed. Paper has the decision card only, with the disclaimer in its footer (**LSN-16**).
- **LNS-14** The text form of a note is its label in sentence case, a colon and its text: "Attacker view: ...". The notes are already text in the step list, so they need no second form. A step with no notes shows no lens and no empty summary.

## Cloud sentence of a step

A cloud page can add one sentence to a step (ADR-017 rule 8, **CLD-12** of the design language). It is not a companion: it is a part of the body.

- **COM-14** The cloud sentence must be the last paragraph of the body of its step. In the item of the step (**COM-5**) it comes after the lesson's own body text and before the app view sentence.
- **COM-15** It must begin with the label of the service as on the box, then a colon and a space. It has 20 words or fewer, the label included. It must read well with no other card in view.
- **COM-16** It has no markup and no type of its own. The marked facts of **TYP-16** apply to it as to each body paragraph.
- **COM-17** A step must get one cloud sentence at most. Two sentences for one step are a case for the lead (`needs:lead`).

## Layout

The predict question and the pane sit in the **rail** beside the stage at 1000 px and wider, and under it below that. The lens sits inside the script (**LNS-9**). The drawing shows the Live Rails layout (P1-152).

```text
1000 px and wider

 ┌──────────── stage card ─────────────┐  ┌──── rail: 320 px ────┐
 │ invariant strip                     │  │ step card            │
 │ scene viewport                      │  │  label row, title,   │
 │ deck: route, controls               │  │  body                │
 └─────────────────────────────────────┘  │  ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄  │
                                          │  predict question    │
                                          └──────────────────────┘
                                          ┌──────────────────────┐
                                          │ phone │ ILLUSTRATION │
                                          │ 112px │ Customer's   │
                                          │       │ app          │
                                          └──────────────────────┘
 hop list                                  run meters
 script ...

Below 1000 px

 stage card
 step card, with the predict question as its lower part
 pane: phone beside its caption
 hop list
 run meters
 script ...
```

- **LAY-1** No companion may be placed over the scene viewport, at any width or zoom (**CAM-13**). The line of **PRD-27** is a part of the deck, and not a companion. A companion is HTML at device size: the camera never moves or scales it, and it takes no pointer or key event from the scene.
- **LAY-2** The companions must sit in the rail of the lesson page (**LSN-2**, **LSN-7**): the step card, then the predict question as the lower part of that card, then the pane. Below 1000 px the same three follow the stage card in one column. In the document they come directly after the player and before the script, in that order, and styling alone must not reorder them (**CMP-11**) (Live Rails, P1-152: until then the pane comes first and the predict card second, in a row under the player).
- **LAY-3** At 1000 px and wider the rail is 320 to 480 px wide (**RSP-2**). The step card and the pane each span it. The pane has a 1 px outline and `--ls-space-16` of padding, which leave 286 px in the narrowest rail: the 112 px phone, a gap of `--ls-space-16` and 158 px for the caption (Live Rails, P1-152: until then a companion row of two columns from 768 px, the pane 264 px wide).
- **LAY-4** Below 1000 px the companions are one column at the page's width: step card with its question, then the pane in the same form (**PANE-17** is withdrawn).
- **LAY-5** When no question is in view (**PRD-25**) and none is kept for focus (**PRD-26**), the step card ends after its body and the pane keeps its place under it. When a lesson has no app view, the rail holds the step card alone.
- **LAY-6** The step card's block size may change only when the step changes and when the predict question changes state, comes into view or leaves it. That change is a cut with the crossfade of **PRD-9**; nothing animates its size (**MOT-8**). The pane under it moves with the cut.
- **LAY-7** Withdrawn by Live Rails (P1-152) with the bottom sheet. Until P1-152 merges, the bottom sheet below 768 px must never cover a focused control of the predict card (**A11Y-26**).
- **LAY-8** The pane is drawn as a secondary panel: a `--ls-color-card` fill, `--ls-radius-card`, `--ls-space-16` of padding and a 1 px outline in `--ls-color-rule`, with the outline and the padding inside the panel's width (`box-sizing: border-box`); the phone keeps its own ink outline inside the pane. The predict question has no panel of its own: it is the lower part of the step card, under a 1 px dashed rule (**LSN-7**), inside the step card's ink outline and plate (**ID-24**, **ID-27**). `--ls-elevation-chrome` is withdrawn.
- **LAY-9** In compare mode the rail moves under the stage card (**LSN-2**) and keeps its order. The pane shows the sentence of **PANE-18** and no question is asked (**PRD-14**).
- **LAY-10** In print the predict question, the pane and their text forms are not printed. Paper has the decision card only (**LSN-16**).

Focus order on a lesson page, top to bottom: the header links, the player's controls and nodes, the predict card's controls when a question is in view and Asked or Revealed (or its card is kept by **PRD-26**), then the step list with its lens summaries and control links. The pane adds no tab stop.

## Fixed strings

English text for i18n. A lesson never holds these. The key names are for P1-142 to P1-145 to settle; the words are fixed here.

| Use                         | Text                                                                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Step label                  | `Step {number} / {count}`; with a stage `Step {number} / {count} · {stage}`                                                                        |
| Step label, accessible name | `Step {number} of {count}`; with a stage `Step {number} of {count}, stage: {stage}`                                                                |
| Stage labels                | Request, Authorise, Record, Ledger write, Reply, Timeout, Retry, Inquiry, Reverse, Settle, Reconcile                                               |
| Simplified model            | Simplified model                                                                                                                                   |
| Simplified model, sentence  | This lesson plays a simplified model of a payment system. Real systems have more parties, more states and more rules.                              |
| Predict heading             | `Predict · answer in step {reveal}`; accessible text `Predict, answer in step {reveal}`                                                            |
| Predict buttons             | Check; Skip; `Replay step {reveal}`                                                                                                                |
| Predict hint                | Choose an answer, or skip.                                                                                                                         |
| Predict status              | `A question waits. Play or Next skips it. Step {reveal} shows the answer.`                                                                         |
| Predict, line on the deck   | A question waits. Play or Next skips it.                                                                                                           |
| Predict result lines        | `Your prediction: {option}`; `Step {reveal} shows what happens.`; Question skipped.; `What happens: {answer}`                                      |
| Predict verdicts            | Your answer is correct!; The system did something else.                                                                                            |
| Predict, static prose       | `Question (answer in step {reveal}):`                                                                                                              |
| Pane heading and tag        | Customer's app; Illustration                                                                                                                       |
| Pane sentence               | What the customer sees at this step.                                                                                                               |
| Pane title on the phone     | Payments app                                                                                                                                       |
| Screen words                | Ready to pay; Sending; Pending; Paid; Both paid; Payment failed; Checking your payment; Account activity                                           |
| Statement row labels        | Payment taken; Pending                                                                                                                             |
| Pane, no view yet           | No change on the customer's screen yet.                                                                                                            |
| Pane, compare mode          | The app view is off in compare mode.                                                                                                               |
| Pane live sentence          | `The app shows: {word}, {amount}.`; with no amount `The app shows: {word}.`                                                                        |
| Pane text form              | `The customer's app shows: {word}, {amount}.`; with no amount `The customer's app shows: {word}.`                                                  |
| Pane text form, statement   | `The customer's app shows account activity: {lines}.`; a line is `payment taken {amount}` or `pending {amount}`, joined by `; `                    |
| Lens summary                | `Security and compliance notes ({count})`; accessible name `Security and compliance notes for step {number}, {count} notes`                        |
| Lens labels                 | Attacker view; Scope; Audit trail                                                                                                                  |
| Lens control line           | `Commonly mapped to: {control}`                                                                                                                    |
| Cloud control               | Cloud; General; AWS; Azure; Google Cloud                                                                                                           |
| Box, second line            | Your code                                                                                                                                          |
| Same design                 | This design is the same on each cloud.                                                                                                             |
| No verified names           | This lesson does not have verified cloud names yet. It shows the General names.                                                                    |
| Cloud table                 | On the three clouds; Job; This page; In the runs; As the lesson shows.; Differs; Not in this service; Not verified; Source; `Checked {date}`       |
| Cloud table, last line      | No test of this site runs in a cloud account. Each statement comes from the documentation of the provider. Each date is the day of the last check. |
| Home card                   | `Services:`; `and {count} more`                                                                                                                    |

Upper case is a style (**TYP-7**), never the stored text. `{reveal}` is the number of the question's reveal step (**PRD-3**); no predict string carries any other step number.

## Tokens and roles in use

| Companion    | Surfaces and lines                                     | Type roles                                   | Palette roles and glyphs                                                           | Motion                                |
| ------------ | ------------------------------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------- |
| Step label   | The card's own                                         | Chip                                         | Muted, Ink; no glyph                                                               | The card's `--ls-motion-quick`        |
| Simplified   | The status badge's outline                             | Control                                      | Ink, Muted; no glyph                                                               | None                                  |
| Predict card | `card`, `rule`, `--ls-radius-card`, `focus-ring`       | Chip, Card title, Body, Control              | Ink, Muted; tick and cross in Ink                                                  | `--ls-motion-quick`, `--ls-ease-fade` |
| Pane         | `card`, `rule`, `--ls-stroke-line`, `--ls-radius-card` | Node name, Chip, Card title, Amount, Control | Waiting, Committed, Failed, Unknown (Muted); hourglass, tick, cross, question mark | `--ls-motion-quick`, `--ls-ease-fade` |
| Lens         | `rule`, `--ls-dash-broken`, `hatch`                    | Chip, Body, Control                          | Ink, Muted; seal                                                                   | None                                  |

Contrast, from the [measured tables](../design-language/tokens.md#measured-contrast) of `tokens.md`, in both themes: Ink and Muted text on `card` and `canvas` pass 4.5:1 (Muted is the lowest, 6.43:1 on the Sheet canvas). The state glyphs of the pane sit on `card`, where the lowest is Failed in Sheet at 6.01:1, above the 3:1 a glyph needs. The "Check" button is `canvas` on `ink`, 16.30:1 in Sheet and 15.22:1 in Vault. The hatch swatch is texture: its ink outline and its label carry it. The focus ring is the Ink value, 14:1 or better on both surfaces.

## Worked example: A2

Indicative only. P1-146 owns the content, and the Fintech SME Reviewer checks it there. It shows how the lists read on the break and the fix of A2, "Timeouts, retries and the unknown outcome".

| n   | Step            | Card      | Stage     | App view                 | Predict                                                                             |
| --- | --------------- | --------- | --------- | ------------------------ | ----------------------------------------------------------------------------------- |
| 1   | `stakes`        | SITUATION | `request` | `idle`, one amount       | None                                                                                |
| 2   | `timer-rule`    | SITUATION | `request` | `sending`, one amount    | None                                                                                |
| 3   | `good-day`      | SITUATION | `reply`   | `done`, one amount       | None                                                                                |
| 4   | `answer-lost`   | FAILURE   | `reply`   | `sending`, one amount    | "The timer fires with no answer. What does the service do?" Reveal: `charged-twice` |
| 5   | `charged-twice` | FAILURE   | `retry`   | `statement`, two amounts | None: it is the reveal step                                                         |
| 6   | `held-unknown`  | MECHANISM | `timeout` | `unknown`, one amount    | None                                                                                |
| 7   | `inquire`       | MECHANISM | `inquiry` | Carried: `unknown`       | None                                                                                |
| 8   | `found`         | MECHANISM | `reply`   | Carried: `unknown`       | None                                                                                |
| 9   | `paid-once`     | MECHANISM | `reply`   | `done`, one amount       | None                                                                                |

The app shows `done` only on a step where an answer has reached it: `good-day` shows the answer coming back, so its stage is `reply`. At `held-unknown` the app does not know the outcome and says so, which is what the `unknown` screen is for; it stays until `paid-once`.

The label of step 4 reads `STEP 4 / 18 · REPLY`, and the announcement "Step 4 of 18. Reply. Failure. The money moved, but the answer is lost." Its question's heading reads `PREDICT · ANSWER IN STEP 5`.

## Conformance

The design gate and the accessibility gate check these on each building pull request, with captures at 1280, 768 and 375 px in both themes and in reduced motion.

| #   | Check                                                                                                                                                                                                                       | Rules                          | Method  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------- |
| L1  | A lesson without stages has byte-identical captures. A lesson with stages shows the label on every card                                                                                                                     | STG-6                          | Test    |
| L2  | The stage is plain text with no box and no state colour; the label wraps only at the dot in the 320 px rail                                                                                                                 | STG-2, STG-3, STG-5            | Inspect |
| L3  | The card, the announcement, the transcript and the static list give the stage in the forms of the table                                                                                                                     | STG-13                         | Test    |
| L4  | Every stage in a lesson is on the closed list                                                                                                                                                                               | STG-9                          | Test    |
| L5  | "Simplified model" and its sentence are on every lesson page, as text                                                                                                                                                       | SMP-1 to SMP-3                 | Test    |
| L6  | Each of the four predict states shows its row of the table, in both themes. With a reveal two or more steps on, the card stays Answered on the steps between and every number in it is the reveal step's                    | PRD-3, PRD-5, PRD-6, PRD-25    | Test    |
| L7  | Skip, and every other way out, works at once; nothing is stored or sent                                                                                                                                                     | PRD-4, PRD-12                  | Test    |
| L8  | A request to advance while a question waits skips the question and plays on. In each published lesson, only Play or only Next gets to the last step. The line that a question waits is in view with the controls            | PRD-11, PRD-12, PRD-27         | Test    |
| L9  | Focus is never lost: when "Check" or "Skip" leaves the page; when the verdict is added; and when play runs past the reveal step, or the question leaves view, with focus in the card (the card stays until focus leaves it) | PRD-20, PRD-26                 | Test    |
| L10 | With script off the question, the answer and the reason read as prose; no control shows. With script on that prose is `hidden`                                                                                              | PRD-24                         | Test    |
| L11 | The pane shows only screens of the closed set, and every amount is a run value                                                                                                                                              | PANE-3, PANE-6, COM-3          | Test    |
| L12 | Each screen shows its glyph and word; nothing in the pane takes focus or looks like a control                                                                                                                               | PANE-4, PANE-8                 | Inspect |
| L13 | The pane's live sentence is sent once per change and never while the scrubber moves                                                                                                                                         | PANE-13                        | Test    |
| L14 | The pane is a phone beside its caption at every width; it shows no screen in compare mode                                                                                                                                   | PANE-16, PANE-18, LAY-3, LAY-4 | Inspect |
| L15 | Each lens note shows its label and its mark; no kind differs by colour                                                                                                                                                      | LNS-1, LNS-2                   | Inspect |
| L16 | A scope or audit note links one control with "Commonly mapped to:", and the lens ends with the disclaimer                                                                                                                   | LNS-6, LNS-7                   | Test    |
| L17 | An attacker note states defences and effects only                                                                                                                                                                           | LNS-5                          | Review  |
| L18 | No companion sits over the scene viewport; document order matches visual order at 1280, 768 and 375 px                                                                                                                      | LAY-1, LAY-2                   | Inspect |
| L19 | No axe violation in either theme; every control is 44 px or more; the idle check is clean while a question waits                                                                                                            | COM-7, PRD-16, PRD-17, LNS-10  | Test    |
| L20 | In reduced motion every change is an opacity crossfade of 120 ms or a cut                                                                                                                                                   | STG-7, PRD-23, PANE-15, LNS-12 | Test    |

## Live Rails amendments

P1-150 changed this page on 2026-12-21 for the Live Rails redesign. Each changed rule names the task that builds it and gives the form that holds until that task merges. The design language has the full table: [Amendments of 2026-12-21: Live Rails](../design-language.md#amendments-of-2026-12-21-live-rails).

| Rule                                         | Change                                                                                             | Takes effect with |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------- |
| **STG-4**, **STG-5**                         | The step label opens one label row with the type label at its end; it fits the 320 px rail         | P1-152            |
| **STG-8**, **LAY-7**, **PANE-17**            | Withdrawn: there is no bottom sheet and no strip form of the pane                                  | P1-152            |
| **SMP-1**, **SMP-2**                         | The label is a tag in the meta line; its sentence moves to the end of the script and describes it  | P1-152            |
| **PANE-1**, **PANE-2**                       | The phone is 112 by at least 172 px, beside its caption                                            | P1-152            |
| **PANE-3** to **PANE-6**                     | Glyph in a disc; `idle` has a glyph; amounts in the data role; a statement entry takes two lines   | P1-152            |
| **PANE-16**, **PANE-18**                     | The pane is in the rail from 1000 px; the compare sentence is in the phone at every width          | P1-152            |
| **PANE-11**                                  | The new screen also rises 8 px. In play it waits for its event                                     | P1-152, P1-144    |
| **LAY-2** to **LAY-6**, **LAY-8**, **LAY-9** | The companion row is replaced by the rail; the predict question is the lower part of the step card | P1-152            |

Not changed: **STG-3** (the stage stays plain text, with no box), **CARD-3** (only FAILURE takes a state colour), every **PRD** rule but **PRD-16** (outlined, lettered rows), **PANE-7** to **PANE-10**, **PANE-12** to **PANE-15**, **PANE-19**, every **LNS** rule and every **COM** rule. "Predict card" in the **PRD** rules now names the predict part of the step card. `--ls-color-canvas` in **PRD-17** is the stage token, which keeps its name. The amounts of the worked lessons fit 13 characters: A1, A2 and B1 show "120.00 EUR" and B2 shows "500.00 EUR", which are 10 characters each.

## Open points

The Product and Team Lead answered these at the design gate (review of 3fb67c6 on pull request 262). None blocks P0-83 or P1-142.

1. **The pane is under the player, not beside the scene.** Replaced on 2026-12-21 by **LAY-2**: with P1-152 the pane sits in the rail beside the stage card at 1000 px and wider. The ruling below holds only until P1-152 merges. The ruling was: accepted. At 1200 px the scene is at its smallest scale, and the page shell is 1232 px wide, so there is no third column (**LAY-3**). On a 1280 by 720 screen the pane is below the fold while the scene plays. A place beside the scene needs a slot in the player's card column, which is outside ruling 1 and the files of P1-144. A slot can be decided with the camera (P1-147), when the scene viewport can give up width without shrinking text.
2. **The attacker note has no glyph of its own.** Accepted. It reuses the fault tag's broken box (**LNS-1**, **LNS-3**). A drawn glyph would be a new icon and waits for the threat grammar (P1-48).
3. **The proof is the reveal step.** Closed. Schema 1.2 gives each question a `reveal` field: a later playing step of the same scenario. The first draft of this page asked to keep the proof on the next step; the decision went the other way. **PRD-3**, **PRD-5**, **PRD-13**, **PRD-22**, **PRD-25** and the strings now speak of the reveal step and carry its number.
4. **The twelfth stage** stays open (**STG-9**). The candidates are `publish` and `clear`.
5. **Screens not in the set:** declined, refunded, and a strong-customer-authentication challenge ("Confirm it's you"). They wait for a lesson that needs them, such as B5 or D3.

Still to check on the first captures of the building tasks: that the 12 px hatch swatch of **LNS-1** reads as the scope hatch; and the order of the polite sentences at a step change, the player's first, then the pane's, then the predict card's.

## Not in this task

- Code, i18n keys and tests: P1-142 to P1-145.
- Style-guide specimens. The style guide (`packages/tokens/styleguide/index.html`) is a hand-written page with no data file, so each building task adds the specimen of its component there.
- The drawn threat overlay: P1-48 and P1-49.
- The camera, the motion accents and the tokens: the [Live Rails amendments](../design-language.md#amendments-of-2026-12-21-live-rails) to the design language give their rules; P1-147 to P1-149 build them.
