# G5 Safe schema migration with expand and contract: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: draft (P1-110.G5). The model is not built. No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

**Each id, parameter, marker, row field and time on this page is from the model contract.** The script writer wrote the contract before the model (`g5-model.md` in the briefs of batch 29). The model builder follows it, and publishes it as `docs/models/schema-migration.md`. The wiring compares this page with that file.

Sources:

- The script: [`lessons/g5-safe-schema-migration-expand-contract/`](../../../lessons/g5-safe-schema-migration-expand-contract/), with 22 steps and six runs.
- The model: `schema-migration` (P1-40 slice G5), in the bundle `module-g5`.
- BK-43 of the book insights: old code does not know a new field.
- The provider pages of the cloud rows are in [`lessons/clouds.toml`](../../../lessons/clouds.toml), with the words that support each claim.

## The main picture

Step 5, `wrong-amount`. The ledger table has 4 rows. The column AMOUNT reads `50000`, `50000`, `12000` and `120`. The chip of the ledger reads `IN CENTS`. The `POSTED` packet to version 1 has the amount tag `1.20 EUR`.

- Step 8, `two-columns`, is the second picture: the columns AMOUNT and AMOUNT MINOR. The row of version 2 has `120.00` and `12000`. The row of version 1 has `120.00` and a dash.
- Step 16, `payments-stop`, is the third picture: AMOUNT has a dash in each row, the chip reads `AMOUNT REMOVED`, and an `ERROR` packet goes to version 1.

## Layout

| Actor id      | Name on the node    | Icon               | Zone     | Kind          | Centre x, y |
| ------------- | ------------------- | ------------------ | -------- | ------------- | ----------- |
| `app`         | Mobile app          | `mobile-app`       | customer | node          | 200, 64     |
| `payments-v1` | Payments service v1 | `payments-service` | services | node          | 200, 184    |
| `payments-v2` | Payments service v2 | `payments-service` | services | node          | 520, 184    |
| `ledger`      | Wallet ledger       | `database`         | data     | store, 4 rows | 200, 392    |
| `job`         | Migration job       | `worker`           | data     | node          | 200, 616    |

| Box                 | Left to right | Top to bottom |
| ------------------- | ------------- | ------------- |
| Mobile app          | 64 to 336     | 32 to 96      |
| Payments service v1 | 64 to 336     | 152 to 216    |
| Payments service v2 | 384 to 656    | 152 to 216    |
| Wallet ledger       | 24 to 376     | 296 to 488    |
| Migration job       | 64 to 336     | 584 to 648    |

| Pair                        | Route (NEP-18)                                                                   | Length      |
| --------------------------- | -------------------------------------------------------------------------------- | ----------- |
| The app and version 1       | Straight, x 192 and x 208, from y 96 to y 152                                    | 56 px       |
| Version 1 and the ledger    | Straight, x 192 and x 208, from y 216 to y 296                                   | 80 px       |
| Version 2 and the ledger    | Rule 3c: down at x 512 and x 528 from y 216, then left into x 376 at y 384 and y 400 | 304 px  |
| The job and the ledger      | Straight, x 192 and x 208, from y 488 to y 584                                   | 96 px       |

- **One column.** The app, version 1, the ledger and the job are at x 200. The path of our payment is one line from the top to the ledger.
- **Version 2 is the second box above the ledger.** Its pair has one bend (rule 3c of NEP-18). The centre of version 2 is 144 px from the right side of the ledger: the rule needs 96 px or more.
- **The job is below the ledger.** The right side of the ledger has the pair of version 2, and no other rail can use that line.
- **Checked by calculation, with the rules of `crates/sdc/src/check/scene.rs`.** Each box is 24 px or more from the sides and the bottom. Each box is 32 px or more from the top (SDC090). The 2 versions are 56 px below the app. The ledger is 80 px below them (SDC091, 48 px or more). No rail is in a box (SDC094). `sdc check` ran the pair rule (SDC092) and found no problem. It runs the 3 other rules only when the model exists.
- The rails of the app and of version 1 are shorter than 96 px, so they have no time badge (NEP-34). The hop list has the times.
- The scene uses x 24 to x 656. The right half is empty. At 768 px the window shows each box whole.
- Each packet label is a full word. The labels are in the contract.

**The table of the ledger.** The scene names no `columns`. The player then shows the key and the first 2 fields in name order. The contract gives each run the fields that it needs:

| Runs                                          | KEY                                | Column 2 | Column 3     |
| --------------------------------------------- | ---------------------------------- | -------- | ------------ |
| `one-version-quiet`, `in-place-two-versions`  | `open-1`, `open-2`, `p-40`, `p-41` | AMOUNT   | CREDIT       |
| The 4 runs with `expand-contract`             | The same, and `p-42`               | AMOUNT   | AMOUNT MINOR |

- **Each column is a real field** of the ledger table of the bank. One row is one posting, with the account to debit and the account to credit. No row has a status.
- **The amount cells are text**, as the column stores them: `120.00`, `12000`, `120`. A column with no value shows a dash.
- **No run adds or removes a column** (rule of the plan). After the contract, AMOUNT has a dash in each row, and the chip reads `AMOUNT REMOVED`.

Decisions:

- **Zones (ST-10).** The job is in Data, because it is below the ledger. The lesson teaches no zone boundary.
- **A table, not T-accounts.** The plan asks for a store with double entry, and for a table with the real columns. A T-account shows `Dr` and `Cr` lines and no column. So one row is one posting with its 2 accounts, and the model checks that the 2 sides are equal. The box has the name of the plan, "Wallet ledger", as the table boxes of C4 and D4.
- **One box for the job.** Its parts (the change, the fill, the check) are steps of one job. They are not boxes that the team builds one at a time.
- **Two invariants on the page.** The model has a third, "No version in service uses a removed column". The phone shows that failure. With 3 rows, the controls are below the edge of a window of 1280 x 800 px (INV-2).
- **No stage.** One step has the inspector: `wrong-amount`.
- **The phone (PANE-7)** is the phone of our customer, who pays through version 1 in each run. The run `contract-after-check` has no phone step.

## State words

`in-euros`, `in-cents` and `amount-removed` are the chips of the ledger: the unit of AMOUNT. `idle`, `waiting`, `done` and `failed` are the chips of the app. `differ-1` and `differ-0` are the chips of the job: the result of its last check. A row has no state word.

## Runs

| Scenario                | Played by       | Set                                | What it shows                                                            |
| ----------------------- | --------------- | ---------------------------------- | ------------------------------------------------------------------------ |
| `one-version-quiet`     | stakes, naive   | `step` `none`                      | The row `p-41` with `120.00`. Balance 380.00 EUR                         |
| `in-place-two-versions` | break, alternatives | `in-place`, `change`           | `50000`, `12000`, `120`. `POSTED` 1.20 EUR. Balance 498.80 EUR           |
| `expand-two-versions`   | fix, decide     | `expand-contract`, `change`        | 2 columns. The fill in 2 groups. `DIFFER 0`. Balance 380.00 EUR          |
| `expand-old-writer`     | trade-offs      | `expand-contract`, `old-writer`    | A row with a dash. `DIFFER 1`, the fill, `DIFFER 0`                      |
| `contract-early`        | when-not        | `expand-contract`, `contract-early` | `AMOUNT REMOVED`. `ERROR`. The app: `FAILED`. Balance 500.00 EUR        |
| `contract-after-check`  | compliance      | `expand-contract`, `contract`      | `DIFFER 0`, then `AMOUNT REMOVED`. A new row with AMOUNT MINOR only      |

Compare mode puts `in-place-two-versions` beside `expand-two-versions`. The payments of the 2 runs are at the same times, and the markers have the same names.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #     | Step             | Scenario                | Marker          | Shows                                                                                         | Phone   |
| ----- | ---------------- | ----------------------- | --------------- | --------------------------------------------------------------------------------------------- | ------- |
| 1     | `stakes`         | `one-version-quiet`     | `ready`         | `IN EUROS`; the 2 opening rows with `500.00`                                                  | Idle    |
| 2     | `good-day`       | `one-version-quiet`     | `pay-sent`      | `PAY`, `POST`, the row `p-41` with `120.00`, `POSTED`, `DONE`                                  | Done    |
| 3     | `one-unit`       | `one-version-quiet`     | `balance-sent`  | `BALANCE` 380.00 EUR                                                                          | 380.00  |
| 4     | `in-place`       | `in-place-two-versions` | `ready`         | `CONVERT`; the 2 rows change to `50000`; `IN CENTS`. The predict question                     | Idle    |
| 5     | `wrong-amount`   | `in-place-two-versions` | `new-post-sent` | `POST` of version 2, the row `12000`; `PAY`; `POST` of version 1, the row `120`; `POSTED` 1.20 EUR. The inspector | Sending |
| 6     | `short`          | `in-place-two-versions` | `done-sent`     | `DONE`; `BALANCE` 498.80 EUR; the invariant is violated                                       | 498.80  |
| 7     | `expand`         | `expand-two-versions`   | `ready`         | The 2 opening rows with `500.00` and a dash                                                   | Idle    |
| 8     | `two-columns`    | `expand-two-versions`   | `new-post-sent` | The row `120.00` and `12000`; the row `120.00` and a dash; `DONE`; `BALANCE` 380.00 EUR        | 380.00  |
| 9     | `fill`           | `expand-two-versions`   | `fill-sent`     | `FILL`; 2 rows get `50000`; `FILL`; one row gets `12000`                                      | none    |
| 10    | `check`          | `expand-two-versions`   | `check-sent`    | `CHECK`, `CHECKED`; the job: `DIFFER 0`                                                       | none    |
| 11    | `options`        | `in-place-two-versions` | `done-sent`     | Still                                                                                         | none    |
| 12    | `old-writer`     | `expand-old-writer`     | `ready`         | 3 rows with 2 values; the payment; the row `120.00` and a dash. The predict question          | Done    |
| 13    | `check-finds`    | `expand-old-writer`     | `check-sent`    | `CHECK`; `DIFFER 1`; the invariant is violated; `FILL`; `CHECK`; `DIFFER 0`                   | none    |
| 14    | `costs`          | `expand-old-writer`     | `check-sent`    | Still                                                                                         | none    |
| 15    | `early-contract` | `contract-early`        | `ready`         | `DROP COLUMN`; AMOUNT has a dash in 3 rows; `AMOUNT REMOVED`. The predict question            | Idle    |
| 16    | `payments-stop`  | `contract-early`        | `pay-sent`      | `PAY`, `POST`, `ERROR`, `FAILED`; no new row; `READ`, `BALANCE` 500.00 EUR                    | Failed  |
| 17    | `when-not`       | `contract-early`        | `pay-sent`      | Still                                                                                         | 500.00  |
| 18    | `audit`          | `contract-after-check`  | `ready`         | `CHECK`, `DIFFER 0`; `DROP COLUMN`; a new row with a dash and `12000`                         | none    |
| 19-22 | The decide steps | `expand-two-versions`   | `check-sent`    | Stills                                                                                        | none    |

- Focal element: the row `p-41` at steps 2, 5, 8 and 12; the 2 opening rows at steps 4 and 9; the chip of the job at steps 10 and 13; the chip of the ledger at step 15; the app at step 16.
- State colours (PAL-8): 2 at most in a step. In-flight for a packet, and Failed for `ERROR`, `FAILED` or a violated invariant row.
- Step 5 has 7 messages. If that is too long, the script can bind step 6 to `posted`.
- The full play must take 90 s or less at 1x. The lesson has 53 messages in all its runs. The first cut of the plan: the run `expand-old-writer` becomes one card.

## Reduced motion and small screens

- Reading order (A11Y-11): Mobile app; Payments service v1, Payments service v2; Wallet ledger, Migration job.
- At 375 px the window is 520 by 442 scene px. The app, version 1 and the ledger are between x 24 and x 376. They are 456 px high, so the window moves down with the payment (CAM-14). Version 2 and the job need a second window.
- At 768 px the window is 997 scene px wide, and the scene uses 656 px.
- In reduced motion each step shows its end state. So each card names the order of the events.

## Known gaps

- **The model is not built.** No golden trace proves a number of a card. The contract has each number, with the calculation.
- **The columns of the ledger come from the default rule of the player**, not from a list. A new field with a name before `amount-minor` in name order changes the picture. The wiring looks at each run.
- **A removed column shows as a dash in each row.** The player cannot remove a column in a run.
- **The step `expand` shows no motion for the new column.** The card says that the picture starts after that step.
- **"Version 2" is also the next release** in the 2 contract runs. The box has one name.
- **The rail from the app to version 1 is 56 px long**, as the shortest rail of a published lesson (E2). The wiring looks at the tags of a `PAY` at 375 and 1280 px.
- **The amount tag of `POSTED` is what the ledger recorded.** In the break it reads 1.20 EUR. If the tag is not clear, the card has the number.
- **No cloud options.** The group for `records` is in the file from earlier lessons.

## Captures

None. The wiring puts each step at 375 and 1280 px, Compare mode and full screen into `/mnt/project-files/batch29/g5/`.
