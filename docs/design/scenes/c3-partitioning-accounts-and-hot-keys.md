# C3 Partitioning accounts and hot keys: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: draft (P1-110.C3). The model is not built. No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

**Each actor id, parameter name, marker name, row field and time on this page is a request to the model.** No file of the model was there to read on 2027-01-02. The wiring replaces each one with the name and the figure of `docs/models/partitioning.md`.

Sources:

- The script: [`lessons/c3-partitioning-accounts-and-hot-keys/`](../../../lessons/c3-partitioning-accounts-and-hot-keys/), with 22 steps and six runs.
- The model: `partitioning` (P1-38 slice C3), in the bundle `module-c3`.
- MF-17 and BK-27 of the plan: the failure, and why a better hash does not help for one key.
- Spanner, [Schema design best practices](https://docs.cloud.google.com/spanner/docs/schema-design), read on 2027-01-02. "Monotonic keys cause all new entries to write to the same range of your key space." The last item of the card `when-not` uses it.
- The provider pages of the cloud rows are in [`lessons/clouds.toml`](../../../lessons/clouds.toml), with the words that support each claim.

## The main picture

Step 5, `one-row`. Partition 3 has the row `m-7`, and its chip reads `IN LINE 8`. Partitions 1 and 2 have no chip.

- The line is the chip of the partition, as the chip of the ledger in C4. A line for a row is not a table of the database.
- Step 11, `same-line`, is the same picture with 6 boxes: 5 partitions have no chip.
- Step 9, `in-time`, is the third picture: 3 rows `m-7/1`, `m-7/2` and `m-7/3` with 360.00 EUR each, and no chip above `IN LINE 2`.

## Layout

| Actor id      | Name on the node | Icon               | Zone     | Kind              | Centre x, y |
| ------------- | ---------------- | ------------------ | -------- | ----------------- | ----------- |
| `app`         | Mobile app       | `mobile-app`       | customer | node              | 200, 64     |
| `payments`    | Payments service | `payments-service` | services | node              | 200, 176    |
| `partition-1` | Partition 1      | `database`         | data     | store, 4 rows     | 200, 352    |
| `partition-2` | Partition 2      | `database`         | data     | store, 4 rows     | 600, 352    |
| `partition-3` | Partition 3      | `database`         | data     | store, 4 rows     | 1000, 352   |
| `partition-4` | Partition 4      | `database`         | data     | store, in one run | 200, 552    |
| `partition-5` | Partition 5      | `database`         | data     | store, in one run | 600, 552    |
| `partition-6` | Partition 6      | `database`         | data     | store, in one run | 1000, 552   |

- **The payments service writes each partition in place** (ST-17), as the wallet service of D4 writes its 2 tables. So the scene has one pair of rails: the app and the service. The key is on the `PAY` packet, and the row that changes shows the partition.
- The reason: the run `hot-six-partitions` must show 6 partitions. A pair of rails for each partition gives 14 edges, and the limit is 12. Rails to 3 boxes in one row have no straight place also (SDC092).
- The partitions are 2 rows of 3 boxes. A box with 4 rows is 192 px high: row 1 is from y 256 to y 448, and row 2 from y 456 to y 648. The 2 rows are 8 px apart, as the 2 tables of B5.
- Partitions 4 to 6 are only in the run `hot-six-partitions`. The other runs do not draw them.
- The app is 48 px above the service, and the service is 48 px above row 1 (ID-10).
- Each partition names its columns: the account key, `postings` and `balance`. A row reads `m-7`, `9 postings`, `1 080.00 EUR`. The tables are tables of the bank, so the author selects the columns.
- An account key has 9 characters at most, so that it is whole at scale 0.72: `w-1` to `w-9` for the wallets, `m-1` to `m-7` for the merchants, `m-7/1` for a part. The wallet of our customer is `w-5`.
- A box shows 4 rows at most. In the run `hot-merchant`, the 9 wallets and `m-7` are 10 rows on 3 partitions, so one partition or more has a `+n` count. The row `m-7` must be a row that shows.
- No box has a place in its name. The lesson shows partitions of one database, not replicas (C1).
- Each packet label is a full word: `PAY`, `DONE`, `READ`, `BALANCE`.

Decisions:

- **Zones (ST-10).** The app is in Customer, the service is in Services, and each partition is in Data. The lesson teaches no zone boundary.
- **Tables, not T-accounts.** The plan asks for a store with double entry and the columns ACCOUNT and BALANCE. A T-account shows 4 lines of `Dr` and `Cr`, and no row for an account. The lesson is about one row that 9 writes change. So each partition is a table with one row for each account. Each payment changes 2 rows: a debit of the wallet and a credit of the merchant. The model checks that the 2 sides are equal. The name of a box has no word "ledger" (ST-12).
- **Six boxes in one run.** The plan names 5 actors. The scene has 8, so that the learner sees that 5 of 6 partitions have no line. If the model cannot draw partitions 4 to 6, the card `six-partitions` must say that the picture shows 3 of 6.
- **Two invariants on the page.** The model has a third, "A payout is never more than the merchant total". With 3 rows, the controls are below the edge of a window of 1280 x 800 px (INV-2).
- **The words of the invariants.** The plan writes "has its answer in its time limit". The word list has "reply" and "timeout".
- **No stage and no inspector.** The plan says that the key is on the packet.
- **The phone (PANE-7)** is the phone of our customer. The 2 payout runs have no phone step: the merchant has no phone in the scene, and the service starts the payout.

If the model sends a message to each partition, this layout does not work. The nearest layout with rails has the service at 600, 280, Partition 1 at 200, 280, Partition 2 at 1000, 280, Partition 3 at 600, 496 and the app at 600, 64, with each box in Data but the app. Each pair is then straight. The 2 side rails are 88 px long, which is short for an amount tag and a key tag (ST-18), and partitions 4 to 6 have no place.

## State words

`in-line-1` to `in-line-8` are the chips of a partition. `waiting`, `done` and `unknown` are the chips of the app. A row has no state word: its cells are the count of postings and the balance.

## Runs

| Scenario             | Played by               | Set                                      | What it shows                                              |
| -------------------- | ----------------------- | ---------------------------------------- | ---------------------------------------------------------- |
| `spread-quiet`       | stakes, naive           | `one-row`; 6 customers, 6 merchants      | 2 payments on each partition. Balance 380.00 EUR           |
| `hot-merchant`       | break                   | `one-row`; 9 customers pay `m-7`         | `IN LINE 8` on partition 3. The last apps: "unknown"       |
| `hot-sub-accounts`   | fix, compliance, decide | `sub-accounts`; the same load            | 3 parts with 360.00 EUR. No late reply. Total 1 080.00 EUR |
| `hot-six-partitions` | alternatives            | `one-row`; 6 partitions; the same load   | `IN LINE 8` on one partition of 6. The same late payments  |
| `payout-one-part`    | trade-offs              | `sub-accounts`; a payout of 1 000.00 EUR | The debit of `m-7/1` is rejected: the part has 360.00 EUR  |
| `payout-after-sweep` | when-not                | `sub-accounts-sweep`; the same payout    | The sweep: 1 080.00 EUR on `m-7`. The payout: 80.00 EUR    |

No run has a fault: the design causes each failure, as in C4. If the model needs a fault to send the 9 payments in one moment, it is `concurrent-pair`. Each run has seed 42 and ends at 1,200 ms or before. The 2 payout runs start with 360.00 EUR in each part.

Compare mode puts `hot-merchant` beside `hot-sub-accounts`. At steps 10 to 12 it puts `hot-merchant` at the left of `hot-six-partitions`.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #     | Step                      | Scenario             | Marker            | Shows                                                                                         | Phone   |
| ----- | ------------------------- | -------------------- | ----------------- | --------------------------------------------------------------------------------------------- | ------- |
| 1     | `stakes`                  | `spread-quiet`       | `start`           | `PAY` 120.00 EUR with the key of the merchant; 2 rows change; `DONE`                          | Sending |
| 2     | `good-day`                | `spread-quiet`       | `others-sent`     | 5 more `PAY`; 2 rows change on each partition; no chip                                        | Done    |
| 3     | `two-rows`                | `spread-quiet`       | `balance-read`    | `READ`, `BALANCE` 380.00 EUR                                                                  | 380.00  |
| 4     | `one-merchant`            | `hot-merchant`       | `start`           | 9 `PAY` with the key `m-7`, in one moment. The predict question                               | Sending |
| 5     | `one-row`                 | `hot-merchant`       | `row-waits`       | The chip of partition 3 goes up to `IN LINE 8`; the row `m-7` changes one time each turn      | Sending |
| 6     | `late`                    | `hot-merchant`       | `timer-out`       | The app: `UNKNOWN`; the invariant is violated; the last credits post                          | Unknown |
| 7     | `parts`                   | `hot-sub-accounts`   | `start`           | The 3 rows `m-7/1` to `m-7/3`; 9 `PAY`                                                        | Sending |
| 8     | `payment-id`              | `hot-sub-accounts`   | `part-selected`   | The credits go to the 3 rows; no chip above `IN LINE 2`; `DONE`                               | Done    |
| 9     | `in-time`                 | `hot-sub-accounts`   | `total-read`      | 3 rows with 360.00 EUR; the total 1 080.00 EUR; `READ`, `BALANCE` 380.00 EUR                  | 380.00  |
| 10    | `six-partitions`          | `hot-six-partitions` | `start`           | 6 boxes; 9 `PAY` with the key `m-7`. The predict question                                     | Sending |
| 11    | `same-line`               | `hot-six-partitions` | `row-waits`       | `IN LINE 8` on one partition; 5 partitions have no chip; the app: `UNKNOWN`                   | Unknown |
| 12    | `options`                 | `hot-six-partitions` | `row-waits`       | Still                                                                                         | none    |
| 13    | `payout`                  | `payout-one-part`    | `start`           | The 3 parts with 360.00 EUR; the service starts a debit of 1 000.00 EUR. The predict question | none    |
| 14    | `payout-rejected`         | `payout-one-part`    | `payout-rejected` | The chip of the service: `REJECTED`; no row changes                                           | none    |
| 15    | `costs`                   | `payout-one-part`    | `payout-rejected` | Still                                                                                         | none    |
| 16    | `sweep`                   | `payout-after-sweep` | `start`           | 3 parts go to 0.00 EUR, and `m-7` goes to 1 080.00 EUR; then `m-7` goes to 80.00 EUR          | none    |
| 17    | `when-not`                | `payout-after-sweep` | `start`           | Still                                                                                         | none    |
| 18-22 | `audit`, the decide steps | `hot-sub-accounts`   | `total-read`      | Stills                                                                                        | none    |

- Focal element: the chip of the hot partition at steps 5 and 11; the rows of the parts at steps 8, 9 and 16; the app at step 6; the row `m-7/1` at step 14.
- State colours (PAL-8): 2 at most in a step. In-flight for a packet, and Failed for `UNKNOWN`, `REJECTED` or a violated invariant row.
- One badge counts the 9 `PAY` of a burst. A count has one digit (#404).
- Steps 13 to 17 have no packet if the service starts the payout and the sweep. Then the row changes are the motion. The model can send the payout from the app box of a merchant in a later lesson (I8).
- The full play must take 90 s or less at 1x. The wiring prints the time. The first cut of the plan: the 2 payout runs become one card.

## Reduced motion and small screens

- Reading order (A11Y-11): Mobile app; Payments service; Partition 1, Partition 2, Partition 3; Partition 4, Partition 5, Partition 6.
- At 375 px the window is 520 by 442 scene px. One window holds the service and Partition 1: 352 by 304 px. The hot partition is Partition 3, at the right. So the window goes from the `PAY` to the row `m-7` (CAM-14).
- At 768 px the window is 997 scene px wide. Partition 3 ends at x 1176, so the window follows the change.
- At 1280 px the scene is whole.
- In reduced motion each step shows its end state. So each card names the order of the events.

## Known gaps

- **The model is not built.** No golden trace proves a number of a card. The script has the numbers of the plan.
- **The hot partition is at the right edge.** On a phone, the service and the hot row are not in one window. A hash that puts `m-7` on Partition 1 corrects this, but the plan says partition 3.
- **Each part has 360.00 EUR** only if the hash of the 9 payment IDs puts 3 payments on each part. The model must select payment IDs, or a seed, that do this.
- **The debit and the credit of a payment are one posting in the model.** A real ledger with 2 partitions needs a saga (D3). The card `two-rows` says so.
- **The age of the total between 2 sweeps** is on the card `sweep` only. No run shows a total with its age.
- **The rail between the app and the service is 48 px long.** The shortest one of a published lesson is 56 px (E2). With 2 rows of boxes that have 4 rows each, the scene has no more height. The wiring looks at the tags of a `PAY` at 375 and 1280 px.
- **No cloud options.** No page of a relational service with partitions was read.

## Captures

None. The wiring puts each step at 375 and 1280 px, Compare mode and full screen into `/mnt/project-files/batch28/c3/`.
