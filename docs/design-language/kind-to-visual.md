# Trace event kinds and their visuals

Owner: P0-05 (Motion and Visual Designer). Status: normative. Part of the [Ledger Sheet design language](../design-language.md). Contract: [trace contract, version 1.0](../trace-contract.md). Amended on 2026-12-21 by P1-150 for Live Rails: the rail, the slip, the latency badge and the touched row. A cell that names a Live Rails rule takes effect with the task that rule names; until then the earlier form of [the amendments table](../design-language.md#amendments-of-2026-12-21-live-rails) is drawn.

A model never mentions pixels, colours or durations. The player reads the trace and applies this page. Each rule here has an identifier that begins with **K**.

- **K-1** The player must derive every visual from the trace and the lesson alone. Nothing on this page may be overridden for one lesson.
- **K-2** The state of the scene at a step must be a pure function of the events before the end of that step. A seek, a replay, the build-time prerender and the transcript must all give the same result.

## The ten kinds

Durations and easings are the tokens of [`tokens.md`](tokens.md#motion). "Gap" is `--ls-motion-gap`, which precedes every effect (**MOT-3**).

| Kind         | Scene                                                                                                                                                                       | Motion                                                                           | Timeline                                                               | Reduced motion                                                      |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `send`       | A packet appears at the `from` port of the rail and travels along the route. The rail is lit behind it (**NEP-22**, **NEP-22a**)                                            | Appear: `instant`, `ease-fade`. Travel: **MOT-2**, `ease-travel`                 | A bar starts on the sender's lane                                      | The route is lit with static chevrons and an order badge. No travel |
| `receive`    | The packet reaches the `to` port and is absorbed by the node. The rail stays lit until the next step begins and takes its latency badge (**NEP-34**)                        | Arrive: the end of the travel. Absorb: `instant`, `ease-fade`. Ring: **MOT-16**  | The bar ends and takes its outcome                                     | The packet is shown at rest at the `to` port, then fades (120 ms)   |
| `drop`       | The packet stops at the route midpoint and takes its failed form. The rail keeps its lit half in the Failed role and shows the "lost" badge (**NEP-34**)                    | Stop: `ease-stop`. Change of form: `instant`, `ease-fade`. Drop mark: **MOT-17** | The bar ends as Failed                                                 | The packet is shown at rest at the midpoint in its failed form      |
| `timeout`    | The actor's node takes the Waiting cues and the chip `TIMEOUT`. The edge of the awaited message shows an hourglass badge                                                    | `instant`, `ease-fade`                                                           | An hourglass mark on the actor's lane; the awaited bar ends as Waiting | The same, by a fade of 120 ms                                       |
| `state`      | The actor's chip changes to the new state word. The chip and the node's outline take the cues of the word's role (**PAL-15**)                                               | `instant`, `ease-fade`                                                           | A tick mark, 8 px high, on the actor's lane                            | The same, by a fade of 120 ms                                       |
| `row-insert` | A row rises and fades into the store node's table, with a tick in its gutter and the mark fill of a touched row (**NEP-15a**)                                               | `quick`, `ease-arrive`                                                           | A diamond if the row carries money, else a tick mark                   | A fade of 120 ms                                                    |
| `row-update` | Each changed cell crossfades to its new value. The row shows a glyph in its gutter and the mark fill (**NEP-15a**)                                                          | `quick`, `ease-fade`                                                             | A diamond if a changed field is money, else a tick mark                | A fade of 120 ms                                                    |
| `post-entry` | One amount appears in the `Dr` or the `Cr` column of the ledger's T-account, on a touched row (**NEP-15a**)                                                                 | `quick`, `ease-arrive`                                                           | A diamond on the ledger's lane                                         | A fade of 120 ms                                                    |
| `invariant`  | The invariant's row in the strip updates its icon, value line and gauge (**INV-11**, **INV-12**)                                                                            | `instant`, `ease-fade`                                                           | A flag when the status changes to violated                             | The same, by a fade of 120 ms                                       |
| `marker`     | Nothing in the scene. If a lesson step binds to the marker, the step begins: the card changes, the route moves to the step's stop (**LSN-5**) and the timeline's band moves | Card: `quick`, `ease-fade`. Band: `settle`, `ease-travel`                        | The band's left edge                                                   | The card fades in 120 ms; the band cuts                             |

- **K-3** Each kind must be drawn as its row says. A kind must never be drawn in any other way.
- **K-4** An event of a kind the player doesn't know (a newer minor version of the contract) must change nothing in the scene. It must appear in the transcript as "Unknown event skipped".
- **K-5** An `invariant` event whose status and measured value equal the cell's current ones must cause no motion and no announcement.
- **K-6** A `marker` event that no lesson step binds to must have no visual effect.

## Payload fields that change the visual

| Field                             | On           | Effect                                                                                                                                                 |
| --------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `amount`                          | `send`       | The packet carries an amount tag (**MON-1**)                                                                                                           |
| `key`                             | `send`       | The packet carries a key tag (**MON-4**)                                                                                                               |
| `attempt` greater than 1          | `send`       | The packet carries a sequence stamp with the attempt number                                                                                            |
| `duplicate_of`                    | `send`       | The packet is a ghost packet for its whole life (**NEP-28**)                                                                                           |
| `injected`                        | `send`       | The packet carries a fault tag `INJECTED` (**FLT-5**)                                                                                                  |
| `duplicate: true`                 | `receive`    | The delivery is drawn as a ghost packet. If it has no `send` of its own, the ghost packet travels the whole route in the minimum travel time           |
| `delayed_by` greater than 0       | `receive`    | The packet pauses at the route midpoint in its Waiting form for `--ls-motion-quick`, then continues. The edge shows an hourglass badge while it pauses |
| `reordered: true`                 | `receive`    | The packet carries a sequence stamp with its send order on that edge, so the overtaking is readable                                                    |
| `reason`                          | `drop`       | The transcript sentence only. The scene is the same for every reason                                                                                   |
| `to` is `crashed`, `cause: fault` | `state`      | The node takes the Failed cues and the chip `CRASHED` (**NEP-6**)                                                                                      |
| `key` or `ref`                    | `state`      | The chip is followed by the key tag, or by the reference in the data type role                                                                         |
| `key`                             | `row-insert` | The row's first cell is the key tag when a message in the trace carries the same key. Otherwise it is the key as data text                             |
| `concurrent`                      | any          | The events of the group start together and are joined by a bracket on the timeline (**MOT-5**, **TL-7**)                                               |

- **K-7** A store table's first column must be the row key. Its other two columns must be `status`, when a row has that field, and then the row's first money field. When either is absent, the next field in the trace's order takes its place. A lesson can name the two columns of each table in its scene (`columns`, P1-255), and they then replace this choice. In that store, the rows of each table must be together under a header of their own, and a rule in ink must separate two tables. A column can show two fields side by side, such as `500.00 EUR v1`, under the heading of the first. The header and the cells of the last column must end 8 px from the edge of the table.
- **K-8** A `row-update` that sets a field to `voided`, `deleted`, `expired` or `cancelled` must strike the row through and put a cross in its gutter (**NEP-14**). The row stays. This applies to store rows only. A posted ledger entry is never struck: its reversal is a new entry (**MON-16**).
- **K-27** A unit in the trace is a plural slug. The player must show it in words: hyphens as spaces, and at a count of 1 (or −1) without its final `s`, so "1 message" and "2 messages". A unit that ends in `ss` does not change. In a rate, the noun before "per" loses its `s`: "1 payment per second". The cell, the row's accessible name, the invariant strip and the transcript must use this one text (#310).
- **K-28** A row field with the name `seq` that holds a whole number must be drawn as a sequence stamp (**MON-9**) in its column. The row's accessible name says the number in words, as for each field (#305).
- **K-29** A row whose `resolution` field is the word `open` must show the hourglass in its gutter, and a row whose `resolution` is `cleared` must show the tick (P1-18.G1). The glyph stays on later steps. The field has no column of its own, and the row's accessible name says the word.
- **K-30** A row whose `status` is `needs-repair` must show the hourglass in its gutter in place of the tick, and keep it on later steps (P1-06). A person must look at the row, and a tick looks like a success.
- **K-31** A row with a field whose value is exactly `failed` or `wrong` must show the cross in its gutter in place of the tick, and keep it on later steps (P1-22). The cross and the word in its cell are `--ls-color-failed`, also on the mark of a touched row (**PAL-18**). The word is always there, so the colour is never the only sign. The row's accessible name says the field and the word, such as "status failed". The line of the step card for that change shows the cross too. A row that says `rejected` or `lost` keeps the tick, because that can be the correct result of a control.
- **K-9** A T-account must show one row for each `post-entry`: the account, and the amount in the column of its `side`. A 1 px rule in `--ls-color-rule` separates one journal entry from the next. The rows of a reversal entry carry the back-arrow glyph (**MON-16**).

## State vocabulary

`state.to`, a row's `status` and a message's `op` are free slugs in version 1.0 of the contract. These lists decide which palette role a word selects. A word that is in no list selects no role: the chip is ink, the node's outline is solid, and there is no glyph. That is a correct and common result, not an error.

| Role         | Words                                                                                                                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In-flight    | `sending`, `sent`, `processing`, `in-progress`, `working`, `authorising`, `authorizing`, `submitting`, `half-open`, `debiting`, `crediting`                                            |
| Committed    | `committed`, `done`, `completed`, `settled`, `posted`, `captured`, `acked`, `delivered`, `applied`, `succeeded`                                                                        |
| Failed       | `failed`, `crashed`, `rejected`, `declined`, `down`, `aborted`, `lost`, `violated`, `break`, `wrong`                                                                                   |
| Compensating | `compensating`, `compensated`, `reversing`, `reversed`, `refunding`, `refunded`, `rolling-back`, `rolled-back`, `released`, `cancelling`                                               |
| Waiting      | `waiting`, `queued`, `retrying`, `backing-off`, `timed-out`, `held`, `pending`, `blocked`, `lagging`, `authorised`, `authorized`, `open`, `slow`, `requested`, `stuck`, `needs-repair` |
| Unknown      | `unknown`                                                                                                                                                                              |

- **K-10** A chip, a node's outline and a row's gutter glyph must take the role of the state word by an exact match against this table. No other word may select a role.
- **K-11** A message is a compensating message when the first hyphen-separated part of its `op` is one of: `reverse`, `refund`, `rollback`, `compensate`, `void`, `release`, `cancel`, `chargeback`, `return`. Its packet, edge and timeline bar must take the Compensating cues.
- **K-12** A message that is neither a duplicate nor compensating must take the In-flight cues while it travels.
- **K-13** A new word enters this table only by a change to this page, reviewed like any change to the specification. `unknown` entered by that route (P0-05, issue 162). So did `open`, `slow` and `half-open` (#302): an open breaker waits for its open time, and a half-open breaker has one probe in progress. The words of the transfer saga entered with P1-06: `debiting` and `crediting` are work in progress, `cancelling` is a compensation, and `requested`, `stuck` and `needs-repair` wait. A saga that is stuck did not fail: it is not at its end. `wrong` entered with P1-22: a value that is not the value that was sent. `closed`, `up` and `in-use-0` to `in-use-8` stay in no list: the word is the message.
- **K-25** The word `unknown` means the outcome of an action is not known to the actor that took it: a request was sent, no answer came, and nobody has checked. It is not a failure and not a wait for a known reply. It selects the Unknown role. A chip and a node take its cues: the question-mark glyph, a long-dash-short outline (`--ls-dash-unknown`), the word, and `--ls-color-muted` as the colour (the palette's Muted token; no new colour, and so not one of the state colours that **PAL-8** counts). The chip word is `UNKNOWN`. A row takes the question-mark glyph in its gutter (**NEP-15**) and the word `unknown` in its status cell, and no dashed outline: a row has no box to outline. The outline and the glyph carry the role; the colour is the weakest cue of the three (**PAL-1**).
- **K-26** The transcript says "unknown" for the word, as **K-23** says for every slug ("changes from pending to unknown"). The node's accessible name says "state: unknown". Neither says "uncertain", "pending" or "failed".

## Which shape a message gets

The trace has no field that marks a reply. The player derives it.

- **K-14** A message on an `async` or `replication` edge must be an event (a hexagon).
- **K-15** A message that actor X sends to actor Y on a `sync` edge **answers an open request** when X has received more **requests** from Y on `sync` edges than X has already sent to Y as responses. A response that X receives opens nothing, so the next message of X is a request (#301). It must be a response (a notched pill).
- **K-16** Every other message on a `sync` edge must be a request (a pill).
- **K-17** A redelivery (`duplicate: true`) of a request counts as a received request in **K-15**. A dropped message does not.

## Steps and packets

- **K-18** A step must hold the events from its marker up to, but not including, the next marker that a step binds to.
- **K-19** When a `send` and its `receive` or `drop` are in different steps, the packet must rest at the route midpoint between them, or behind a packet that already rests there (**MOT-15**).
- **K-20** A `send` with no later `receive` or `drop` in the trace must travel to the route midpoint and rest there, in its in-flight form, until the end of the run.
- **K-21** The events of a step must play in `seq` order. Each event waits for the one before it to end, plus the gap, unless the two share a `concurrent` group. The events of a `concurrent` group start together, with one exception: `post-entry` events of one group are drawn in `seq` order with the gap between them (**MON-15**). The player never reorders events.

## Transcript sentences

Every event has one sentence in the transcript (**A11Y-9**). A name in braces is a value from the event. Actors are named by their lesson names, never by their ids. Amounts follow **TYP-10** to **TYP-13**. Each sentence is preceded by the simulated time, as "33 ms."

| Kind         | Template                                                                                                                 | Example                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `send`       | {from} sends {label} to {to}[, amount {amount}][, key {key}][, attempt {attempt}][, a duplicate][, injected by a fault]. | Mobile app sends PAY to Payments API, amount 120.00 EUR, key k:7f3a, attempt 1.          |
| `receive`    | {to} receives {label} from {from}[, a duplicate][, delayed by {delayed_by} ms][, out of order].                          | Payments API receives PAY from Mobile app.                                               |
| `drop`       | Message {label} from {from} to {to} is lost ({reason}).                                                                  | Message PAID from Payments API to Mobile app is lost (fault).                            |
| `timeout`    | {actor} stops waiting for the reply to {label} after {after} ms.                                                         | Mobile app stops waiting for the reply to PAY after 1 000 ms.                            |
| `state`      | {actor}[, {key or ref}] changes from {from} to {to}[, caused by a fault].                                                | Payments API, key k:7f3a, changes from checking key to replaying.                        |
| `row-insert` | {actor} adds a row to {table}: {key}, {field} {value}, and so on.                                                        | Key store adds a row to idempotency keys: k:7f3a, status in progress, amount 120.00 EUR. |
| `row-update` | {actor} changes {key} in {table}: {field} from {from} to {to}.                                                           | Key store changes k:7f3a in idempotency keys: status from in progress to done.           |
| `post-entry` | {actor} posts {side} {amount} to {account}, entry {entry}.                                                               | Ledger posts Dr 120.00 EUR to customer deposit, entry e1.                                |
| `invariant`  | {label}: holds, {measured}. Or: {label}: violated. {measured}, expected {expected} ({discrepancy}).                      | Customer charged exactly once: violated. 240.00 EUR, expected 120.00 EUR (+120.00 EUR).  |
| `marker`     | No sentence. A bound marker starts the step's heading.                                                                   | Step 3 of 7. Failure. The reply is lost.                                                 |

- **K-22** A transcript sentence must follow its kind's template. A part in square brackets appears only when its field is present.
- **K-23** A slug in a sentence must be shown with its hyphens as spaces. `Dr` and `Cr` must be written exactly so, and must be given the expansions "debit" and "credit" for assistive technology.
- **K-24** The transcript must give full values. Nothing that the scene shortens with an ellipsis may be shortened in the transcript.
