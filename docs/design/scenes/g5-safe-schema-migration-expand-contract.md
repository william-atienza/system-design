# G5 Safe schema migration with expand and contract: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: built (P1-110.G5). No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

**Each id, parameter, marker, row field and time on this page is from the [model page](../../models/schema-migration.md).**

Sources:

- The script: [`lessons/g5-safe-schema-migration-expand-contract/`](../../../lessons/g5-safe-schema-migration-expand-contract/), with 23 steps and six runs.
- The model: `schema-migration` (P1-40 slice G5), in the bundle `module-g5`.
- BK-43 of the book insights: old code does not know a new field.
- The provider pages of the cloud rows are in [`lessons/clouds.toml`](../../../lessons/clouds.toml), with the words that support each claim.

## The main picture

Step 5, `wrong-amount`. The ledger table has 4 rows. The column AMOUNT reads `50000`, `50000`, `12000` and `120`. The chip of the ledger reads `IN CENTS`. The `POSTED` packet to version 1 has the amount tag `1.20 EUR`.

- Step 8, `two-columns`, is the second picture: the columns AMOUNT and AMOUNT MINOR. The row of version 2 has `120.00` and `12000`. The row of version 1 has `120.00` and a dash.
- Step 17, `payments-stop`, is the third picture. AMOUNT has a dash in each row, and the chip reads `AMOUNT REMOVED`. An `ERROR` packet goes to version 1.

## Layout

| Actor id      | Name on the node | Icon               | Zone     | Kind          | Centre x, y |
| ------------- | ---------------- | ------------------ | -------- | ------------- | ----------- |
| `app`         | Mobile app       | `mobile-app`       | customer | node          | 552, 64     |
| `job`         | Migration job    | `worker`           | services | node          | 184, 232    |
| `payments-v1` | Payments v1      | `payments-service` | services | node          | 552, 232    |
| `payments-v2` | Payments v2      | `payments-service` | services | node          | 1016, 232   |
| `ledger`      | Wallet ledger    | `database`         | data     | store, 4 rows | 552, 472    |

| Box           | Left to right | Top to bottom |
| ------------- | ------------- | ------------- |
| Mobile app    | 416 to 688    | 32 to 96      |
| Migration job | 48 to 320     | 200 to 264    |
| Payments v1   | 416 to 688    | 200 to 264    |
| Payments v2   | 880 to 1152   | 200 to 264    |
| Wallet ledger | 376 to 728    | 376 to 568    |

| Pair                     | Route (NEP-18)                                             | Length |
| ------------------------ | ---------------------------------------------------------- | ------ |
| The app and version 1    | Straight, x 544 and x 560, from y 96 to y 200              | 104 px |
| Version 1 and the ledger | Straight, x 544 and x 560, from y 264 to y 376             | 112 px |
| Version 2 and the ledger | Rule 3c: down from y 264, then left into x 728 near y 472  | 496 px |
| The job and the ledger   | Rule 3c: down from y 264, then right into x 376 near y 472 | 400 px |

- **Three columns.** The 3 writers of the ledger are in one row: the job, version 1 and version 2. The ledger is below version 1. So the scene uses the full width at 1280 px.
- **Our payment is one straight line**, from the app to the ledger.
- **The pairs of the job and of version 2 have one bend each** (rule 3c of NEP-18). They go into the 2 sides of the ledger, so no rail is in a box.
- **The columns are at x 184 and x 1016.** Nearer to the centre, the arrow heads touched the bend. Farther away, the tag of version 2 was cut at the edge of a window of 1040 px.
- **The centre column is at x 552, and not at x 600.** At 375 px a window that ends on version 2 starts at x 726. The chip of the ledger ends at x 714, so the edge does not cut it (RSP-10).
- The draft had one column at x 200, with an empty right half. The lead asks for the full width.

**The table of the ledger.** The scene names no `columns`. The player then shows the key and the first 2 fields in name order. The model gives each run the fields that it needs:

| Runs                                         | KEY                                | Column 2 | Column 3     |
| -------------------------------------------- | ---------------------------------- | -------- | ------------ |
| `one-version-quiet`, `in-place-two-versions` | `open-1`, `open-2`, `p-40`, `p-41` | AMOUNT   | CREDIT       |
| The 4 runs with `expand-contract`            | The same, and `p-42`               | AMOUNT   | AMOUNT MINOR |

- **Each column is a real field** of the ledger table of the bank. One row is one posting, with the account to debit and the account to credit. No row has a status.
- **The amount cells are text**, as the column stores them: `120.00`, `12000`, `120`. A column with no value shows a dash.
- **No run adds or removes a column** (rule of the plan). After the contract, AMOUNT has a dash in each row, and the chip reads `AMOUNT REMOVED`.

Decisions:

- **Zones (ST-10).** The job is in Services, because it is a process of the team that writes the ledger. It is in the row of the 2 versions.
- **Short names.** "Payments v1" and "Payments v2" put the version number near the start of the name. The cards explain that they are versions of one payments service.
- **A table, not T-accounts.** The plan asks for a store with double entry, and for a table with the real columns. A T-account shows `Dr` and `Cr` lines and no column. So one row is one posting with its 2 accounts, and the model checks that the 2 sides are equal. The box has the name of the plan, "Wallet ledger", as the table boxes of C4 and D4.
- **One box for the job.** Its parts (the change, the fill, the check) are steps of one job. They are not boxes that the team builds one at a time.
- **Two invariants on the page** (INV-2): `amount-as-paid` and `no-removed-column`. The model has a third, "The last check found 0 rows that differ". Before the first check it holds beside rows that differ, so the page does not show it. The chip of the job shows the result of each check.
- **No stage.** One step has the inspector: `wrong-amount`.
- **The phone (PANE-7)** is the phone of our customer, who pays through version 1 in each run. The run `contract-after-check` has no phone step.

## State words

`in-euros`, `in-cents` and `amount-removed` are the chips of the ledger: the unit of AMOUNT. `idle`, `waiting`, `done` and `failed` are the chips of the app. `differ-1` and `differ-0` are the chips of the job: the result of its last check. A row has no state word.

## Runs

| Scenario                | Played by           | Set                                 | What it shows                                                       |
| ----------------------- | ------------------- | ----------------------------------- | ------------------------------------------------------------------- |
| `one-version-quiet`     | stakes, naive       | `step` `none`                       | The row `p-41` with `120.00`. Balance 380.00 EUR                    |
| `in-place-two-versions` | break, alternatives | `in-place`, `change`                | `50000`, `12000`, `120`. `POSTED` 1.20 EUR. Balance 498.80 EUR      |
| `expand-two-versions`   | fix, decide         | `expand-contract`, `change`         | 2 columns. The fill in 2 groups. `DIFFER 0`. Balance 380.00 EUR     |
| `expand-old-writer`     | trade-offs          | `expand-contract`, `old-writer`     | A row with a dash. `DIFFER 1`, the fill, `DIFFER 0`                 |
| `contract-early`        | when-not            | `expand-contract`, `contract-early` | `AMOUNT REMOVED`. `ERROR`. The app: `FAILED`. Balance 500.00 EUR    |
| `contract-after-check`  | compliance          | `expand-contract`, `contract`       | `DIFFER 0`, then `AMOUNT REMOVED`. A new row with AMOUNT MINOR only |

Compare mode puts `in-place-two-versions` beside `expand-two-versions`. The payments of the 2 runs are at the same times, and the markers have the same names. The good day has the markers `quiet-pay-sent` and `quiet-done-sent`. So Compare mode does not play the break beside the good day.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #     | Step             | Scenario                | Marker            | Shows                                                                                                             | Phone   |
| ----- | ---------------- | ----------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------- | ------- |
| 1     | `stakes`         | `one-version-quiet`     | `ready`           | `IN EUROS`; the 2 opening rows with `500.00`                                                                      | Idle    |
| 2     | `good-day`       | `one-version-quiet`     | `quiet-pay-sent`  | `PAY`, `POST`, the row `p-41` with `120.00`, `POSTED`                                                             | Sending |
| 3     | `one-unit`       | `one-version-quiet`     | `quiet-done-sent` | `DONE`, then `BALANCE` 380.00 EUR                                                                                 | 380.00  |
| 4     | `in-place`       | `in-place-two-versions` | `ready`           | `CONVERT`; the 2 rows change to `50000`; `IN CENTS`. The predict question                                         | Idle    |
| 5     | `wrong-amount`   | `in-place-two-versions` | `new-post-sent`   | `POST` of version 2, the row `12000`; `PAY`; `POST` of version 1, the row `120`; `POSTED` 1.20 EUR. The inspector | Sending |
| 6     | `short`          | `in-place-two-versions` | `done-sent`       | `DONE`; `BALANCE` 498.80 EUR; the invariant is violated                                                           | 498.80  |
| 7     | `expand`         | `expand-two-versions`   | `ready`           | The 2 opening rows with `500.00` and a dash                                                                       | Idle    |
| 8     | `two-columns`    | `expand-two-versions`   | `new-post-sent`   | The row `120.00` and `12000`; the row `120.00` and a dash                                                         | Sending |
| 9     | `old-column`     | `expand-two-versions`   | `done-sent`       | `DONE`; `BALANCE` 380.00 EUR                                                                                      | 380.00  |
| 10    | `fill`           | `expand-two-versions`   | `fill-sent`       | `FILL`; 2 rows get `50000`; `FILLED`; `FILL`; one row gets `12000`                                                | none    |
| 11    | `check`          | `expand-two-versions`   | `fill-ended`      | `FILLED`, `CHECK`, `CHECKED`; the job: `DIFFER 0`                                                                 | none    |
| 12    | `options`        | `in-place-two-versions` | `done-sent`       | Still                                                                                                             | none    |
| 13    | `old-writer`     | `expand-old-writer`     | `ready`           | 3 rows with 2 values; the payment; the row `120.00` and a dash. The predict question                              | Done    |
| 14    | `check-finds`    | `expand-old-writer`     | `check-sent`      | `CHECK`; `DIFFER 1`; `FILL`; `CHECK`; `DIFFER 0`                                                                  | none    |
| 15    | `costs`          | `expand-old-writer`     | `check-sent`      | Still                                                                                                             | none    |
| 16    | `early-contract` | `contract-early`        | `ready`           | `DROP COLUMN`; AMOUNT has a dash in 3 rows; `AMOUNT REMOVED`. The predict question                                | Idle    |
| 17    | `payments-stop`  | `contract-early`        | `pay-sent`        | `PAY`, `POST`, `ERROR`, `FAILED`; no new row; `no-removed-column` is violated                                     | Failed  |
| 18    | `when-not`       | `contract-early`        | `read-sent`       | `READ`, `BALANCE` 500.00 EUR                                                                                      | 500.00  |
| 19    | `audit`          | `contract-after-check`  | `ready`           | `CHECK`, `DIFFER 0`; `DROP COLUMN`; a new row with a dash and `12000`                                             | none    |
| 20-23 | The decide steps | `expand-two-versions`   | `fill-ended`      | Stills                                                                                                            | none    |

- Focal element: the row `p-41` at steps 2, 5, 8 and 13; the opening rows at steps 4 and 10; the chip of the job at steps 11 and 14; the chip of the ledger at step 16; the app at step 17.
- State colours (PAL-8): 2 at most in a step. In-flight for a packet, and Failed for `ERROR`, `FAILED` or a violated invariant row.
- The plan says 22 steps or fewer. Step 9 is the one more. Without it, the step of the 2 writes was too long. Its last frame showed the app, and not the 2 columns.
- The full play has 53 messages. It is 56 s at 1x. The limit is 90 s.

## Reduced motion and small screens

- Reading order (A11Y-11): Mobile app; Migration job, Payments v1, Payments v2; Wallet ledger.
- At 375 px the window is 520 by 442 scene px. It holds version 1 and the ledger with 4 rows together (368 px high).
- At 375 px, steps 1, 2, 5, 7, 8 and 10 end on the table. Steps 4, 14 and 16 end on the job, step 13 on the app and step 19 on version 2. During the motion the window shows the changed rows. The card names each new value.
- At 768 px the window is 997 scene px wide, and the scene is 1104 px. So the edge cuts the job or version 2 in some steps.
- In reduced motion each step shows its end state. So each card names the order of the events.

## Known gaps

- **The columns of the ledger come from the default rule of the player**, not from a list. A new field with a name before `amount-minor` in name order changes the picture.
- **A removed column shows as a dash in each row.** The player cannot remove a column in a run.
- **The step `expand` shows no motion for the new column.** The card says that the picture starts after that step.
- **"Version 2" is also the next release** in the 2 contract runs. The box has one name.
- **The amount tag of `POSTED` is what the ledger recorded.** In the break it reads 1.20 EUR. The card has the number too.
- **No cloud options.** The group for `records` is in the file from earlier lessons.

## Captures

The project files have the captures: `batch29/g5/`. They show each step at 375 and 1280 px, and some at 320, 768 and 3840 px. They also show Compare mode, full screen and the cloud pages.
