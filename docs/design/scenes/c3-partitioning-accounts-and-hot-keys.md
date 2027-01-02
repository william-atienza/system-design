# C3 Partitioning accounts and hot keys: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: built (P1-110.C3). No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

Sources:

- The script: [`lessons/c3-partitioning-accounts-and-hot-keys/`](../../../lessons/c3-partitioning-accounts-and-hot-keys/), with 24 steps and six runs.
- The model: [`account-partitioning`](../../models/partitioning.md) (P1-38 slice C3), in the bundle `module-c3`.
- MF-17 and BK-27 of the plan: the failure, and why a better hash does not help for one key.
- Spanner, [Schema design best practices](https://docs.cloud.google.com/spanner/docs/schema-design), read on 2027-01-02. "Monotonic keys cause all new entries to write to the same range of your key space." The last item of the card `when-not` uses it.
- The provider pages of the cloud rows are in [`lessons/clouds.toml`](../../../lessons/clouds.toml), with the words that support each claim.

## The main picture

Step 5, `one-row`. Partition 3 has the row `m7`, and its chip reads `IN LINE 8`. Partitions 1 and 2 have no chip and are dim.

- The line is the chip of the partition, as the chip of the ledger in C4. A line for a row is not a table of the database.
- Step 11, `same-line`, is the same picture with 6 partitions: the box of partitions 4 to 6 has no chip.
- Step 8, `payment-id`, is the third picture: the same 9 credits, and each partition has the chip `IN LINE 2`.

## Layout

| Actor id            | Name on the node  | Icon               | Zone     | Kind               | Centre x, y |
| ------------------- | ----------------- | ------------------ | -------- | ------------------ | ----------- |
| `app`               | Mobile app        | `mobile-app`       | customer | node               | 520, 64     |
| `payments`          | Payments service  | `payments-service` | data     | node               | 520, 336    |
| `partition-1`       | Partition 1       | `database`         | data     | store, 1 or 2 rows | 200, 216    |
| `partition-2`       | Partition 2       | `database`         | data     | store, 1 to 4 rows | 1000, 336   |
| `partition-3`       | Partition 3       | `database`         | data     | store, 2 or 3 rows | 520, 560    |
| `partitions-1-to-3` | Partitions 1 to 3 | `database`         | data     | store, 4 rows      | 520, 552    |
| `partitions-4-to-6` | Partitions 4 to 6 | `database`         | data     | store, 4 rows      | 1000, 336   |

- The service has 4 sides, and each pair of rails needs one of them. So a run has 4 pairs at most, and the run with 6 partitions has 2 boxes.
- The pairs of the app, Partition 2 and Partition 3 are straight (SDC092). The pair of Partition 1 has one bend (NEP-18 rule 3c).
- The gap between the service and Partition 3 is 108 px. It holds 3 `POST` with their key tags and the chip `IN LINE 8`.
- Each table has 2 columns, the account key and the balance. They are columns of a table of accounts.
- An account key has 4 characters at most, because a key tag shows 4 characters: `c1`, `m1` to `m7`, and `m7/1` for a part.
- No box has a place in its name. The lesson shows partitions of one database, not replicas (C1).
- Each packet label is a full word: `PAY`, `POST`, `POSTED`, `PAID`, `BALANCE`, `PAYOUT`, `REFUSED`, `SWEEP`, `SWEPT`, `PAID OUT`.

Decisions:

- **Zones (ST-10).** The app is in Customer, and each other box is in Data, as in D4. The lesson teaches no zone boundary.
- **Tables, not T-accounts.** The lesson is about one row that 9 writes change. A T-account has lines of `Dr` and `Cr`, and no row for an account. Each payment changes 2 rows: a debit of the wallet and a credit of the merchant. The model checks that the 2 sides are equal.
- **The sweep.** A move shows the main row first, and the next one starts 8 ms later. So at 375 px step 17 ends on `m7` with 1 080.00 EUR (CAM-14).
- **A table shows some accounts only.** The wallets of the other 8 customers are not in a table. The model page says so.
- **Two invariants on the page.** The model has a third, "A payout is never more than the merchant total". With 3 rows, the controls are below the edge of a window of 1280 x 800 px (INV-2).
- **The words of the invariants.** The model has "answer" and "time limit". The page has "reply" and "timeout", the words of the word list.
- **No stage and no inspector.** The plan says that the key is on the packet.
- **The phone (PANE-7)** is the phone of our customer. The 2 payout runs have no phone step: the merchant has no phone in the scene, and the service starts the payout.

## State words

`in-line-1` to `in-line-8` and `idle` are the chips of a partition. `waiting`, `done` and `unknown` are the chips of the app. A row has no state word.

## Runs

| Scenario             | Played by               | Set                                  | What it shows                                              |
| -------------------- | ----------------------- | ------------------------------------ | ---------------------------------------------------------- |
| `spread-quiet`       | stakes, naive           | `one-row`; 6 customers, 6 merchants  | 2 payments on each partition. Balance 380.00 EUR           |
| `hot-merchant`       | break                   | `one-row`; 9 customers pay `m7`      | `IN LINE 8` on partition 3. 2 payments have no reply       |
| `hot-sub-accounts`   | fix, compliance, decide | `sub-accounts`; the same load        | 3 parts with 360.00 EUR. No late reply. Total 1 080.00 EUR |
| `hot-six-partitions` | alternatives            | `one-row`, `six`; the same load      | `IN LINE 8` on partition 3. The same 2 late payments       |
| `payout-one-part`    | trade-offs              | `sub-accounts`; payout `one-part`    | The debit of `m7/1` is refused: the part has 360.00 EUR    |
| `payout-after-sweep` | when-not                | `sub-accounts`; payout `after-sweep` | The sweep: 1 080.00 EUR on `m7`. The payout: 180.00 EUR    |

No run has a fault: the traffic causes the failure. Each run has seed 259. That seed puts 3 payments on each part, and the payment of our customer on partition 3. So the last `POST` of the break and of the fix goes to one place, and the 2 windows of Compare mode show it.

Compare mode puts `hot-merchant` beside `hot-sub-accounts`. At steps 10 to 13 it puts `hot-merchant`, at its end, at the left of `hot-six-partitions`.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #     | Step                      | Scenario             | Marker           | Shows                                                                                      | Phone   |
| ----- | ------------------------- | -------------------- | ---------------- | ------------------------------------------------------------------------------------------ | ------- |
| 1     | `stakes`                  | `spread-quiet`       | `quiet-ready`    | The rows                                                                                   | Ready   |
| 2     | `good-day`                | `spread-quiet`       | `quiet-sent`     | 6 `POST`; 5 merchants get 120.00 EUR; no chip on a partition                               | Sending |
| 3     | `two-rows`                | `spread-quiet`       | `quiet-debited`  | `c1` 380.00 EUR and `m5` 120.00 EUR; `PAID`; `BALANCE` 380.00 EUR                          | 380.00  |
| 4     | `one-merchant`            | `hot-merchant`       | `hot-ready`      | The rows. The predict question                                                             | Ready   |
| 5     | `one-row`                 | `hot-merchant`       | `hot-sent`       | 9 `POST` with the key `m7`; the chip of partition 3 goes up to `IN LINE 8`                 | Sending |
| 6     | `late`                    | `hot-merchant`       | `hot-posted`     | `m7` goes up to 1 080.00 EUR; the app: `UNKNOWN`; the invariant is violated                | Unknown |
| 7     | `parts`                   | `hot-sub-accounts`   | `hot-ready`      | The rows `m7/1` to `m7/3`                                                                  | Ready   |
| 8     | `payment-id`              | `hot-sub-accounts`   | `hot-sent`       | 9 `POST` to 3 partitions; `IN LINE 2` on each                                              | Sending |
| 9     | `in-time`                 | `hot-sub-accounts`   | `hot-posted`     | 3 rows with 360.00 EUR; `PAID`; `BALANCE` 380.00 EUR                                       | 380.00  |
| 10    | `six-partitions`          | `hot-six-partitions` | `six-ready`      | The 2 boxes with 3 partitions each. The predict question                                   | Ready   |
| 11    | `same-line`               | `hot-six-partitions` | `six-sent`       | 9 `POST` with the key `m7`; `IN LINE 8` on one box                                         | Sending |
| 12    | `same-late`               | `hot-six-partitions` | `six-posted`     | `m7` has 960.00 EUR; the app: `UNKNOWN`; the invariant is violated                         | Unknown |
| 13    | `options`                 | `hot-six-partitions` | `six-debited`    | The last posting, and the table of designs                                                 | Unknown |
| 14    | `payout`                  | `payout-one-part`    | `payout-sent`    | The 3 parts with 360.00 EUR; `PAYOUT` 900.00 EUR with the key `m7/1`. The predict question | none    |
| 15    | `payout-refused`          | `payout-one-part`    | `payout-refused` | `REFUSED` 360.00 EUR; no row changes                                                       | none    |
| 16    | `costs`                   | `payout-one-part`    | `payout-refused` | Still                                                                                      | none    |
| 17    | `sweep`                   | `payout-after-sweep` | `sweep-sent`     | 3 parts go to 0.00 EUR, and `m7` goes to 1 080.00 EUR                                      | none    |
| 18    | `payout-posted`           | `payout-after-sweep` | `sweep-done`     | `PAYOUT` with the key `m7`; `m7` goes to 180.00 EUR; `PAID OUT`                            | none    |
| 19    | `when-not`                | `payout-after-sweep` | `sweep-done`     | Still                                                                                      | none    |
| 20-24 | `audit`, the decide steps | `hot-sub-accounts`   | `hot-posted`     | Stills                                                                                     | 380.00  |

- Focal element: the chip of the hot partition at steps 5 and 11; the chips of the 3 partitions at step 8; the app at steps 6 and 12; the row `m7` at step 18.
- **The marked rows (NEP-15a).** The first step of a run marks each row that the run inserts. So the 2 payout runs show the rows of `m7` only, and each marked row at steps 14 and 17 is a row of the merchant.
- State colours (PAL-8): 2 at most in a step. In-flight for a packet, and Failed for a violated invariant row.
- The rows, the answer and the chip of one posting change together: they are one `concurrent` group of the model.
- The full play takes 83 s at 1x. Step 5 and step 6 are the longest.
- A scene in motion has 335 elements at most, and 338 on each cloud page (the limit is 400).

## Reduced motion and small screens

- Reading order (A11Y-11): Mobile app; then the boxes of Data, from left to right.
- At 375 px the window is 520 by 442 scene px. One window holds the service and the hot partition, so each step from 4 to 8 shows the line and the row together.
- At 1280 px the scene is whole.
- In reduced motion each step shows its end state. So each card names the order of the events.

## Known gaps

- **768 px.** The window is 997 scene px wide, and the scene is 1,152 px. So Partition 1 or Partition 2 is cut at the edge, and the window follows the messages.
- **320 px, steps 6, 13 and 18.** One window cannot hold the service and the hot partition. The window ends on the service, and the row of `m7` is not in it. The card and the invariant bar have the amount.
- **375 px, the stills at steps 16 and 19 to 24.** The window shows the top left of the scene (RSP-7): Partition 1, with the part `m7/2`. No step data can move the window of a still. Partition 3 cannot have this place: the hot rail needs 108 px between the service and the partition, for 3 `POST` and the chip. A correction needs a change of RSP-7.
- **The debit and the credit of a payment are one posting in the model.** A real ledger with 2 partitions needs one distributed transaction or a saga (D3). The card `two-rows` says so.
- **The age of the total between 2 sweeps** is on the card `payout-posted` only. No run shows a total with its age.
- **No cloud options.** No page of a relational service with partitions was read.

## Captures

`/mnt/project-files/batch28/c3/` of the project files (not in the repository) has each step at 375 and 1280 px, Compare mode and full screen.
