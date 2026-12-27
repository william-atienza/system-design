# D7 Data formats: scene and motion specification

Owner: P1-272 (Motion and Visual Designer). Status: written with the script (P1-271) and measured on a local build of the page. P1-273 wires the lesson and corrects this page if the built page differs.

This page fixes where each actor of the D7 lesson is, and what each step shows. It follows the [scene template](../scene-template.md) and the rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/d7-data-formats/`](../../../lessons/d7-data-formats/), with 25 steps and seven runs. Two more runs are for compare mode.
- The event format model (P1-270, `crates/sim-models/src/formats.rs`) and its [page](../../models/formats.md).
- The design record: [`data-formats-lesson.md`](../../plan/research/data-formats-lesson.md).

**What is measured.** The built page: each of the 25 steps at 375, 768 and 1280 px in reduced motion, and at 375 and 1280 px with motion. Each of the 6 pairs of designs in compare mode at 1280 px, at 3 steps. A script measured each text of the scene against each other text and against the frame.

## The scene at a glance

```text
x:   0  24      376        576    752    928        1200
                                                    SERVICES
y128 [ Schema registry ] <=== [ Fee service ]
       KEY  STATUS       ===>   KEY  READ AS  STATUS
         |  ^                      |  ^
y336 [ Payments service ] - - > [ Message broker ]
                                KEY  VERSION  SIZE
                                                        DATA
y520                          [ Fee records ]
                                KEY  STATUS  FEE
```

Five nodes, three pairs of rails and one single rail, two zones. The lesson needs four pictures that a viewer understands without the card:

| Picture               | Where           | What the viewer sees                                                                                            |
| --------------------- | --------------- | --------------------------------------------------------------------------------------------------------------- |
| The fee of zero       | `zero-fee`      | Fee service: row `fee_amount` says `ignored`, and row `fee` says `failed`. Fee records: 0.00 EUR. "violated"    |
| The check             | `check`         | A `NO` goes to Payments service. Schema registry keeps only the row `v1`                                        |
| The number used again | `reused-number` | Fee service: row `4` reads as `fee` and says `failed`, and row `5` says `ignored`. Fee records: 5.00 EUR        |
| The same ID           | `lost-digits`   | Fee service: row `id` says `failed`. Fee records has 1 row for 2 events. "Payments not posted once": "violated" |

## Names

| Actor id      | Name on the node | What it shows                                                        | Why this name                               |
| ------------- | ---------------- | -------------------------------------------------------------------- | ------------------------------------------- |
| `payments`    | Payments service | Writes the event; sends a new schema to the registry                 | The R1 name                                 |
| `registry`    | Schema registry  | The table `schemas`: one row, with its ID, for each accepted version | A part, not a product (fairness rule 6)     |
| `broker`      | Message broker   | The table `log`: the version and the size of each event              | The name of D1                              |
| `fees`        | Fee service      | The table `event`: the last event, field by field                    | The word of the cards                       |
| `fee-records` | Fee records      | The table `fees`: one row for each fee that is posted                | A table of statuses, so no "ledger" (ST-12) |

No name has more than 20 characters (NEP-4). Each packet label is a full word: `REGISTER`, `YES`, `NO`, `EVENT`, `CONFIRM`, `GET`, `SCHEMA`. No two are the same (NEP-25).

## Layout on the 1200 by 675 grid

The positions are in [`r1-actor-positions.md`](../r1-actor-positions.md#lessons-on-the-event-format-model) (RP-70 to RP-72).

- **The layout of D1, plus one node.** Payments service is at the left. The event path is one column at the right, with the reader above the broker. Schema registry is the new node.
- **Each pair of rails is straight** (ST-15). No pair has a bend. Schema registry and Fee service have one y. Schema registry and Payments service have one x. Fee service and the broker have one x.
- **The rail from Payments service to the broker is single** and straight: the two have one y.
- **Fee records has no edge** (ST-17): the fee service writes it in place. It is below the broker and below the zone rule, as Saga log is in D3.
- **The broker is in Services** (ST-10). In D1 it is in Data. Here it is below a service, and a later zone cannot be above an earlier one (ID-10). The lesson teaches no zone boundary. The card `audit` says that write access to the registry is a trust boundary; the scene does not draw it.
- **The rail between Fee service and the broker is 52 px long** in a run of 1 payment, and 40 px in `json-long-id`. With 60 px, the window at 375 px cuts Fee service. Thus 2 packets at rest are close on that rail: see [Known gaps](#known-gaps).

| Order | Edge id                | From, to                            | Style | Carries     |
| ----- | ---------------------- | ----------------------------------- | ----- | ----------- |
| 1     | `payments-to-registry` | Payments service to Schema registry | sync  | `REGISTER`  |
| 2     | `registry-to-payments` | Schema registry to Payments service | sync  | `YES`, `NO` |
| 3     | `payments-to-broker`   | Payments service to Message broker  | async | `EVENT`     |
| 4     | `broker-to-fees`       | Message broker to Fee service       | async | `EVENT`     |
| 5     | `fees-to-broker`       | Fee service to Message broker       | async | `CONFIRM`   |
| 6     | `fees-to-registry`     | Fee service to Schema registry      | sync  | `GET`       |
| 7     | `registry-to-fees`     | Schema registry to Fee service      | sync  | `SCHEMA`    |

Glyphs: the five icons above, the tick of a row that the step wrote, the hourglass of `WAITING`, the cross of `DOWN` and of a lost packet. No new glyph, and no format logo.

### The field table

Fee service shows the table `event`. It has 3 columns and 4 rows at most.

| Column    | Field     | Example, in `zero-fee`                                 |
| --------- | --------- | ------------------------------------------------------ |
| `KEY`     | the key   | `fee_amount`: the name, or the number in Protobuf      |
| `READ AS` | `read-as` | `fee`, or a dash if the reader does not know the field |
| `STATUS`  | `status`  | `delivered`, `ignored`, `failed`, `lost` or `empty`    |

- A wrong value has the word `failed` in its row. The invariant bar has the cross, the word "violated" and the wrong amount. Fee records shows the amount that is posted.
- The values `sent` and `read` are not columns. The payment ID has 16 digits. At scale 0.72 the table is 253 px wide, and the cell of an ID is cut ("90071…"). The cards, "What changed" and the name of each row for assistive technology give each value.
- A size is a number with "bytes", in the table of the broker. No gauge.

## Designs and runs

| Run                      | Part                          | Format and change                            | Actors not drawn | Rows: registry, Fee service, broker, Fee records |
| ------------------------ | ----------------------------- | -------------------------------------------- | ---------------- | ------------------------------------------------ |
| `json-good`              | stakes, naive                 | JSON, no change                              | Schema registry  | 0, 3, 1, 1                                       |
| `json-rename`            | break                         | JSON, `rename-fee`, no check                 | Schema registry  | 0, 4, 1, 1                                       |
| `avro-rename-checked`    | fix, decide                   | Avro, `rename-fee`                           | none             | 1, 3, 1, 1                                       |
| `protobuf-reused-number` | alternatives                  | Protobuf, `reuse-number`, no check           | Schema registry  | 0, 4, 1, 1                                       |
| `avro-registry-down`     | trade-offs                    | Avro, `add-field`, the registry down 220 ms  | none             | 2, 4, 1, 1                                       |
| `json-long-id`           | when-not                      | JSON, the ID as a number, 2 payments         | Schema registry  | 0, 3, 2, 1                                       |
| `avro-old-events`        | compliance                    | Avro, `add-field`, the reader releases first | none             | 2, 4, 1, 1                                       |
| `protobuf-rename`        | compare: `protobuf`           | Protobuf, `rename-fee`, no check             | Schema registry  | 0, 3, 1, 1                                       |
| `json-rename-checked`    | compare: `json-with-a-schema` | JSON, `rename-fee`                           | none             | 1, 3, 1, 1                                       |

A run that has no registry does not draw it, nor its rails (CMP-4). Its place stays free.

**Compare mode.** The four designs are the break, the fix, `protobuf` and `json-with-a-schema`. Each has the change `rename-fee`, 1 payment and seed 42. At 1280 px each side shows the whole scene (CMP-12), and each of the 6 pairs is readable: no text is cut, and no text is on other text.

## Complexity counts

| Budget                          | Limit | D7                                                                               |
| ------------------------------- | ----- | -------------------------------------------------------------------------------- |
| Nodes, edges                    | 9, 12 | 5, 7                                                                             |
| SVG elements in a frame         | 400   | 245 in reduced motion (`old-events`); 191 with motion                            |
| Packets visible                 | 4     | 4 (`registry-down`, `writer-schema`, `long-id`, `old-events`, in reduced motion) |
| Packets that travel at one time | 2     | 1                                                                                |
| State colours lit in a step     | 3     | 3 at most: In-flight, Committed, and Failed or Waiting                           |
| Table columns, rows             | 3, 4  | 3, 4                                                                             |

The element counts are from the built page at 1280 px.

## Per-step table

"Bar" gives the two invariants at the end of the step: "The fee posted is the fee sent", then "Payments not posted once".

| Step               | Part, run                              | Marker            | Events   | Shows                                                                                        | Focal element          | Bar             |
| ------------------ | -------------------------------------- | ----------------- | -------- | -------------------------------------------------------------------------------------------- | ---------------------- | --------------- |
| `stakes`           | stakes, `json-good`                    | `published`       | 0 to 7   | `EVENT` to the broker; log row `v1`, 71 bytes; `EVENT` to Fee service                        | The log row            | holds, holds    |
| `json-event`       | naive, `json-good`                     | `event-read`      | 8 to 16  | 3 rows `delivered`; fee 1.50 EUR; `CONFIRM`                                                  | Row `fee`              | holds, holds    |
| `rename`           | break, `json-rename`                   | `published`       | 0 to 7   | `EVENT`; log row `v2`, 78 bytes. The predict question                                        | The log row            | holds, holds    |
| `zero-fee`         | break, `json-rename`                   | `event-read`      | 8 to 17  | Rows `fee_amount` `ignored` and `fee` `failed`; fee 0.00 EUR; `CONFIRM`                      | Row `fee`              | violated, holds |
| `check`            | fix, `avro-rename-checked`             | `change-sent`     | 0 to 7   | `REGISTER`; `NO`; the registry has no new row                                                | `NO`                   | holds, holds    |
| `writer-schema`    | fix, `avro-rename-checked`             | `published`       | 8 to 18  | `EVENT`; log row `v1`, 31 bytes; `EVENT`; `GET`; `SCHEMA`                                    | `GET` and `SCHEMA`     | holds, holds    |
| `fee-right`        | fix, `avro-rename-checked`             | `event-read`      | 19 to 27 | 3 rows `delivered`; fee 1.50 EUR; `CONFIRM`                                                  | Row `fee`              | holds, holds    |
| `conditions`       | fix                                    | `event-read`      | still    | The last frame of the fix                                                                    | none                   | holds, holds    |
| `alt-protobuf`     | alternatives, `protobuf-reused-number` | `published`       | 0 to 7   | `EVENT`; log row `v3`, 32 bytes. The predict question                                        | The log row            | holds, holds    |
| `reused-number`    | alternatives, `protobuf-reused-number` | `event-read`      | 8 to 17  | Row `4` reads as `fee`, `failed`; row `5` `ignored`; fee 5.00 EUR; `CONFIRM`                 | Row `4`                | violated, holds |
| `registry-down`    | trade-offs, `avro-registry-down`       | `change-sent`     | 0 to 18  | `REGISTER`, `YES`; schema row `v2`, ID 2; `EVENT`; the registry `DOWN`; a lost `GET`         | The lost `GET`         | holds, holds    |
| `sent-again`       | trade-offs, `avro-registry-down`       | `redelivered`     | 19 to 23 | `EVENT` again; the registry `UP`; `GET`                                                      | `GET`                  | holds, holds    |
| `late-not-lost`    | trade-offs, `avro-registry-down`       | `schema-read`     | 24 to 35 | `SCHEMA`; 4 rows; fee 1.50 EUR at 320 ms; `CONFIRM`                                          | The row of Fee records | holds, holds    |
| `costs`            | trade-offs                             | `schema-read`     | still    | The last frame of the run. The pros and cons table is on the card                            | none                   | holds, holds    |
| `long-id`          | when-not, `json-long-id`               | `published`       | 0 to 12  | 2 `EVENT` to the broker; 2 log rows of 69 bytes; 2 `EVENT` to Fee service                    | The log rows           | holds, holds    |
| `same-id`          | when-not, `json-long-id`               | `event-read`      | 13 to 21 | Fee 1.50 EUR for payment 1; `CONFIRM`; row `id` changes to `failed`                          | Row `id`               | holds, holds    |
| `lost-digits`      | when-not, `json-long-id`               | `payment-skipped` | 22 to 27 | `CONFIRM` with no fee; Fee records keeps 1 row                                               | Fee records            | holds, violated |
| `places`, `limits` | when-not                               | `payment-skipped` | still    | The last frame of the run. The table of places is on the card `places`                       | none                   | holds, violated |
| `old-events`       | compliance, `avro-old-events`          | `change-sent`     | 0 to 29  | `REGISTER`, `YES`; `EVENT`; `GET`, `SCHEMA`; row `discount` `empty`; fee 1.50 EUR; `CONFIRM` | Row `discount`         | holds, holds    |
| `audit`            | compliance                             | `change-sent`     | still    | The last frame of the run                                                                    | none                   | holds, holds    |
| 4 decide steps     | decide, `avro-rename-checked`          | `event-read`      | still    | The last frame of the fix (ST-29). Each chip says `DONE`, as the model does                  | none                   | holds, holds    |

No rebinding request. Travel time: each hop has a latency of 20 ms, which gives 360 ms (MOT-2).

**Violated text (INV-5).** `zero-fee`: "violated. 0.00 EUR, expected 1.50 EUR (−1.50 EUR)". `reused-number`: "violated. 5.00 EUR, expected 1.50 EUR (+3.50 EUR)". `lost-digits`: "violated. 1 payment, expected 0 payments (+1 payment)".

**Each number of a card and its run.**

| Number on a card                   | Run                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------- |
| 71 bytes, 1.50 EUR                 | `json-good`, log row and fee row                                          |
| 0.00 EUR, and not 1.50 EUR         | `json-rename`, invariant                                                  |
| 31 bytes                           | `avro-rename-checked`, log row. The 5 bytes of the prefix: the model page |
| A default of 0: accepted, 0.00 EUR | `avro` with `fee-default` `zero` (model notes; no run of the lesson)      |
| 29 bytes with a rename             | `protobuf-rename`, log row                                                |
| 5.00 EUR, and not 1.50 EUR         | `protobuf-reused-number`, invariant                                       |
| 220 ms, 320 ms                     | `avro-registry-down`: the fault, and the time of `fee-posted`             |
| 120 ms                             | `avro-rename-checked`, the time of `fee-posted`                           |
| 9007199254740992, 9007199254740993 | `json-long-id`, row `id`                                                  |
| 1.50 EUR is missing                | `json-long-id`: 1 fee row for 2 payments                                  |

The 7 years of `decide-log` are from the task specification, not from the model. They have the tag "(verify with SME)".

## Reduced motion

Each step is its end state, and nothing travels. The packets of the step are at rest at their `to` end, with the key tag and an order badge (A11Y-1, A11Y-3). The card names the order of the events.

Example of the name of a row for assistive technology: "fee, read 0.00 EUR, read-as fee, sent —, sent-as —, status failed".

### Known gaps

1. **Closed.** A new row with the word `failed` now has the cross, not the tick (#382).
2. **`same-id`, reduced motion.** The `EVENT` of payment 2 and the `CONFIRM` of payment 1 are at rest on the 52 px rail. The `EVENT` is 5 px on the last row of Fee service. No marker is between the two messages, so the script cannot divide the step.
3. **`registry-down` and `old-events`, reduced motion.** A packet at rest is on the top line of the broker, and on no text.
4. **Closed.** The lesson names its designs in the `## Designs` section of the steps file (P1-105). Compare mode says "JSON with a schema" and "Protobuf".
5. **Closed.** The announcement of `alt-protobuf` says "Now showing Protobuf", and that of `long-id` says "Now showing the naive design" (P1-105).

## Phone and narrow screens

At 375 px the window is 474 by 403 scene px (RSP-5).

| Window | Shows whole                                                        | Steps that end there                                               |
| ------ | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| A      | Fee service, the broker and the pair between them                  | Each step that ends with an `CONFIRM` or an `EVENT` to Fee service |
| B      | Schema registry, Payments service and the pair between them        | `check`                                                            |
| C      | Schema registry or Fee service, as the target of `GET` or `SCHEMA` | `writer-schema`, `sent-again`                                      |
| D      | The lost `GET` on its rail                                         | `registry-down`                                                    |

- Each name, each table and each chip of a window is whole. No text ends in "…".
- In reduced motion, an `EVENT` at rest on the rail from Payments service is at the left edge of window A, and the edge cuts it. C1 and D1 have the same on their side rails.
- At 768 px the window is 1000 scene px wide. An order badge right of the short rail can be at its right edge.

## Requests to other tasks

- **P1-270 (model):** none that blocks. A short form of the payment ID in the `event` table would let the table show the values `sent` and `read`.
- **P1-273 (wiring):** set the notes MF-132 to MF-134 to `unreviewed` when the lesson is published; a published note needs a link from a published lesson (SDC083).
- **Lead:** none. Known gaps 1, 4 and 5 are closed.

## The `[scene]` block

The block is in [`lesson.toml`](../../../lessons/d7-data-formats/lesson.toml). `sdc check` accepts it: no SDC090 to SDC096.

## Verification

- `sdc check` and `sdc build`: no problem. The digests of the lesson and of its nine traces are in `lesson-build-digests.txt`.
- Captures of each step and each pair: `/mnt/project-files/batch23/d7/` (project files, not in the repository).
- Design-language checklist: grid and margins (ID-2, ST-4, ST-9); zone spacing (ID-10); straight pairs (ST-15); no route through a box (NEP-19); names of 20 characters or fewer (NEP-4); packet labels (NEP-24, NEP-25); 3 columns and 4 rows (NEP-10, NEP-13); 3 state colours at most (PAL-8); no meaning by colour alone, but see known gap 1; no text below 12 px outside compare mode (TYP-4, CMP-12).
