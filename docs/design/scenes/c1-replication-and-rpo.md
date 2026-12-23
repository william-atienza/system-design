# C1 Replication and RPO: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: draft (batch 20 lanes B and C). The script is bound to the model and its goldens. The lesson cannot be published until [the missing pair](#the-missing-pair) has a decision.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). C1 and [C2](c2-consistency-for-balances.md) have one actor layout.

Sources:

- The script: [`lessons/c1-replication-and-rpo/`](../../../lessons/c1-replication-and-rpo/), with 23 steps and four runs. The lesson file names the source of each sentence that the model does not show.
- The model: [`ledger-replication`](../../models/replication.md).

## The missing pair

After the failover, Payments service sends `POST` to Replica database and gets `OK`. In C2, each read of the replica uses the same two edges. Each trace of the two models lists them, and the player refuses a run with an edge that the scene does not have (`scene-mismatch`).

The scene cannot have them:

1. Payments service, Primary database and Replica database have an edge pair between each two of them.
2. A pair needs one x or one y (ST-15, SDC092). So all three boxes have one x, or all three have one y.
3. Then the outer pair goes through the middle box (NEP-19, SDC094).

D3 has the same problem with its broker (#350). So the scene in `lesson.toml` has six edges and the status is `draft`.

| Option                                                     | What changes                                                                                                                                    | Effect on the lessons                                   |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 1. Permit a bent pair between top and bottom ports         | NEP-18 rule 3, ST-15, `edge-router.ts` and SDC092: the two routes of a pair bend 16 px apart, so they do not lie on each other. No model change | The text and the runs stay. The layout is the one below |
| 2. Put a hub in the two models                             | #358 and #359: each message goes through one more actor                                                                                         | New goldens, longer times, and an actor to explain      |
| 3. End each run at the failover, and have no replica in C2 | #358 and #359                                                                                                                                   | C2 has no lesson, and C1 cannot show the number 1 again |

Option 1 was tried on a local copy, outside this branch. The layout was Mobile app at 504, 64, Payments service at 504, 184, Primary database at 200, 368 and Replica database at 816, 368. At 1280 px and at 768 px no text was cut in a box that the card names, and no text was over other text. Two things need work: in reduced motion some packets rest on a box, and at 375 px some steps end on the app and cut a table.

## Names

| Actor id   | Name on the node | What it shows                                                                             |
| ---------- | ---------------- | ----------------------------------------------------------------------------------------- |
| `app`      | Mobile app       | Sends each payment, and gets one reply                                                    |
| `payments` | Payments service | Posts the payment on the current primary                                                  |
| `primary`  | Primary database | The table of payments                                                                     |
| `replica`  | Replica database | The copy of that table. After the failover it keeps its name and takes the chip `PRIMARY` |

## Layout

| Actor id   | Icon               | Zone     | Kind  | Centre x, y |
| ---------- | ------------------ | -------- | ----- | ----------- |
| `app`      | `mobile-app`       | customer | node  | 200, 64     |
| `payments` | `payments-service` | services | node  | 200, 184    |
| `primary`  | `database`         | data     | store | 200, 368    |
| `replica`  | `database`         | data     | store | 816, 368    |

- Replica database is at x 816, not at x 1000. At x 1000 its chip is on the zone label `DATA`. At x 816 the two tables also fit in the window at 768 px (997 scene px).
- The space between the two databases is 264 px: more than the 208 px of a packet with tags (ST-18).
- The two databases are in one row, so `COPY` and `ACK` have straight rails (`replication`). The other rails are `sync`.
- Each table shows the columns `status` and `seq`. `seq` is the number of the payment. The amount is on each packet and in the accessible name of the row.

## State words

`waiting`, `done`, `unknown`, `crashed`, `down`, `pending` and `posted` have a role. `idle`, `up`, `standby` and `primary` have none: the chip is ink (K-10).

## Runs

| Scenario            | Played by                           | Set                                                                                       | What it shows                                         |
| ------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `async-good`        | stakes, naive                       | `async`, 1 payment                                                                        | The copy leaves 150 ms after the commit               |
| `async-crash`       | break, compliance                   | `async`, `gap` 120 ms; `crash-after-commit` on `primary`, `nth` 2                         | `pay-1` is lost, and `pay-2` gets its number 1        |
| `sync-crash`        | fix, alternatives, when-not, decide | `sync`, the same                                                                          | `pay-1` is on the replica before the reply            |
| `sync-replica-down` | trade-offs                          | `sync`, 1 payment, `retry-after` 2,000 ms; `dependency-down` on `replica`, `for` 2,050 ms | No reply at 1,500 ms. The write completes at 2,120 ms |

With `gap` 120 ms, no message is on its way when a step ends. Compare mode puts `async-crash` beside `sync-crash`.

## Per-step table

A step that binds a marker that is already used is a still (ST-29). P is "Each paid payment is in the database" and T is "Each payment has a reply on time": H is holds, V is violated.

| #        | Step                    | Scenario            | Marker         | Shows                                                             | Ends on           | P, T |
| -------- | ----------------------- | ------------------- | -------------- | ----------------------------------------------------------------- | ----------------- | ---- |
| 1        | `stakes`                | `async-good`        | `start`        | `PAY`, `POST`                                                     | Primary database  | H, H |
| 2        | `two-databases`         | `async-good`        | `posted`       | The row, `OK`, `PAID`; then `COPY`, the row on the replica, `ACK` | The two databases | H, H |
| 3        | `reply-first`           | `async-crash`       | `start`        | `PAY`, `POST`, the row, `OK`                                      | Payments service  | H, H |
| 4        | `crash`                 | `async-crash`       | `paid`         | `PAID`; `PAY`, `POST`, row `pay-2`; `CRASHED`                     | Primary database  | H, H |
| 5, 6     | `lost`, `rpo`           | `async-crash`       | `promoted`     | `PRIMARY` on the replica, which has no row                        | Replica database  | V, H |
| 7        | `waits`                 | `sync-crash`        | `start`        | `PAY`, `POST`, the row `pending`, `COPY`                          | Replica database  | H, H |
| 8        | `confirmed`             | `sync-crash`        | `copied`       | The row on the replica, `ACK`, `posted`, `OK`                     | Payments service  | H, H |
| 9        | `crash-again`           | `sync-crash`        | `paid`         | `PAID`; `PAY`, `POST`, row `pay-2` `pending`; `CRASHED`           | Primary database  | H, H |
| 10       | `kept`                  | `sync-crash`        | `promoted`     | `PRIMARY` on the replica, which has `pay-1`                       | Replica database  | H, H |
| 11       | `sends-again`           | `sync-crash`        | `pay-retried`  | `PAY`, `POST`, row `pay-2` with number 2, `OK`, `PAID`            | Mobile app        | H, H |
| 12, 13   | The two alternatives    | `sync-crash`        | `pay-retried`  | Stills                                                            | None              | H, H |
| 14       | `replica-down`          | `sync-replica-down` | `start`        | `DOWN`; `PAY`, `POST`, the row `pending`, `COPY` lost             | The lost `COPY`   | H, H |
| 15       | `writes-stop`           | `sync-replica-down` | `answer-late`  | `UNKNOWN`                                                         | Mobile app        | H, V |
| 16, 17   | `replica-back`, `costs` | `sync-replica-down` | `copy-retried` | `COPY`, `ACK`, `OK`, `PAID`                                       | Mobile app        | H, V |
| 18       | `when-not`              | `sync-crash`        | `pay-retried`  | Still                                                             | None              | H, H |
| 19, 20   | `reference`, `audit`    | `async-crash`       | `pay-retried`  | `PAY`, `POST`, row `pay-2` with number 1, `OK`, `PAID`            | Mobile app        | V, H |
| 21 to 23 | The decide steps        | `sync-crash`        | `pay-retried`  | Stills                                                            | None              | H, H |

Each predict answer is on its reveal step: `crash` on `lost`, `crash-again` on `kept`, `replica-down` on `writes-stop`.

`promoted` and `payment-lost` have the same time, so the lesson binds only `promoted`.

## Reduced motion

Each step shows its end state, with the packets at rest and the order badges (A11Y-3). The cards say the order in words. Reading order (A11Y-11): Mobile app, Payments service, Primary database, Replica database.

## Verification

- `sdc check` and `sdc build` pass, and the goldens are committed.
- The end boxes come from the local copy of option 1. After the decision, measure them again on the built page, with the camera windows at 375 px.
- Open for the publish change: the page spec, the camera list, the home counts, the label of group `c`, `r1-actor-positions.md` and CAM-14.
