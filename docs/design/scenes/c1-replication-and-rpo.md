# C1 Replication and RPO: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: built, `unreviewed` (batch 20 lanes B and C).

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). [C2](c2-consistency-for-balances.md) has the same actors, and its three lower boxes are higher.

Sources:

- The script: [`lessons/c1-replication-and-rpo/`](../../../lessons/c1-replication-and-rpo/), with 23 steps and four runs. The lesson file names the source of each sentence that the model does not show.
- The model: [`ledger-replication`](../../models/replication.md).

## The pair with one bend

After the failover, Payments service sends `POST` to Replica database and gets `OK`. In C2, each read of the replica uses the same two edges. Payments service, Primary database and Replica database thus have an edge pair between each two of them.

Three boxes with three pairs have no straight place. So the pair between Payments service and Replica database has one bend (NEP-18 rule 3a, P1-256). It goes from the right side of Payments service to the top of Replica database. The two rails are 16 px apart, and `POST` is on the outer one. The packets and the camera go by the corner.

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
| `payments` | `payments-service` | services | node  | 200, 232    |
| `primary`  | `database`         | data     | store | 200, 496    |
| `replica`  | `database`         | data     | store | 784, 496    |

The y places come from the windows of the camera, measured on the built page:

| Distance                               | Reason                                                                                                                                  |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Mobile app to Payments service, 168 px | A `PAID` at rest does not touch Mobile app. With 160 px or less, one window at 375 px cuts the chip of Mobile app                       |
| Payments service to a database, 264 px | One window at 375 px (474 by 403 scene px) holds the two boxes. With 272 px it cannot, and it cuts a chip                               |
| The databases at y 496                 | The top window at 375 px shows no part of a database or of its chip. 8 px higher, it shows the edge of the chip `CRASHED` in the stills |

- Replica database is at x 784, not at x 1000. At x 1000 its chip is on the zone label `DATA`. At x 784 the two tables, with 16 px around them, also fit in the window at 768 px (997 scene px), so the window does not move and cut Primary database.
- The space between the two databases is 232 px: more than the 208 px of a packet with tags (ST-18).
- The two databases are in one row, so `COPY` and `ACK` have straight rails (`replication`). The other six rails are `sync`.
- Each table shows the columns `status` and `seq`. `seq` is the number of the payment. The amount is on each packet and in the accessible name of the row.

## State words

`waiting`, `timeout`, `done`, `unknown`, `crashed`, `down`, `pending` and `posted` have a role. `idle`, `up`, `standby` and `primary` have none: the chip is ink (K-10).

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

| #        | Step                    | Scenario            | Marker            | Shows                                                                     | Ends on           | P, T |
| -------- | ----------------------- | ------------------- | ----------------- | ------------------------------------------------------------------------- | ----------------- | ---- |
| 1        | `stakes`                | `async-good`        | `start`           | `PAY`, `POST`                                                             | Primary database  | H, H |
| 2        | `two-databases`         | `async-good`        | `posted`          | The row, `OK`, `PAID`; then `COPY`, the row on the replica, `ACK`         | The two databases | H, H |
| 3        | `reply-first`           | `async-crash`       | `start`           | `PAY`, `POST`, the row, `OK`                                              | Payments service  | H, H |
| 4        | `crash`                 | `async-crash`       | `paid`            | `PAID`; `PAY`, `POST`, row `pay-2`; `CRASHED`                             | Primary database  | H, H |
| 5, 6     | `lost`, `rpo`           | `async-crash`       | `primary-timeout` | `TIMEOUT` on Payments service; `PRIMARY` on the replica, which has no row | Replica database  | V, H |
| 7        | `waits`                 | `sync-crash`        | `start`           | `PAY`, `POST`, the row `pending`, `COPY`                                  | Replica database  | H, H |
| 8        | `confirmed`             | `sync-crash`        | `copied`          | The row on the replica, `ACK`, `posted`, `OK`                             | Payments service  | H, H |
| 9        | `crash-again`           | `sync-crash`        | `paid`            | `PAID`; `PAY`, `POST`, row `pay-2` `pending`; `CRASHED`                   | Primary database  | H, H |
| 10       | `kept`                  | `sync-crash`        | `primary-timeout` | `TIMEOUT`; `PRIMARY` on the replica, which has `pay-1`                    | Replica database  | H, H |
| 11       | `sends-again`           | `sync-crash`        | `pay-retried`     | `PAY`, `POST`, row `pay-2` with number 2, `OK`, `PAID`                    | Mobile app        | H, H |
| 12, 13   | The two alternatives    | `sync-crash`        | `pay-retried`     | Stills                                                                    | None              | H, H |
| 14       | `replica-down`          | `sync-replica-down` | `start`           | `DOWN`; `PAY`, `POST`                                                     | Primary database  | H, H |
| 15       | `writes-stop`           | `sync-replica-down` | `posted`          | The row `pending`, `COPY` lost, `UNKNOWN`                                 | Mobile app        | H, V |
| 16, 17   | `replica-back`, `costs` | `sync-replica-down` | `copy-retried`    | `COPY`, `ACK`, `OK`, `PAID`                                               | Mobile app        | H, V |
| 18       | `when-not`              | `sync-crash`        | `pay-retried`     | Still                                                                     | None              | H, H |
| 19, 20   | `reference`, `audit`    | `async-crash`       | `pay-retried`     | `PAY`, `POST`, row `pay-2` with number 1, `OK`, `PAID`                    | Mobile app        | V, H |
| 21 to 23 | The decide steps        | `sync-crash`        | `pay-retried`     | Stills                                                                    | None              | H, H |

Each predict answer is on its reveal step: `crash` on `lost`, `crash-again` on `kept`, `replica-down` on `writes-stop`.

Step 14 ends before `COPY` leaves. So no window at 375 px ends between the two tables, and the predict question opens before its answer.

Steps 5 and 10 start at `primary-timeout`: Payments service stops waiting for the primary, and then the replica becomes the primary. So Payments service and Replica database are lit, and the camera at 1280 px shows the whole scene. If these steps start at `promoted`, only Replica database is lit. Then the camera zooms in to it, and the edge of the window cuts Payments service and Primary database. No places of the boxes prevent that: the replica is always at the right side of the scene. On a phone, the window ends on Replica database.

## Reduced motion

Each step shows its end state, with the packets at rest and the order badges (A11Y-3). The cards say the order in words. Reading order (A11Y-11): Mobile app, Payments service, Primary database, Replica database.

## Phone and narrow screens

The built page gives these results at the end of each step:

- **375 px:** no window cuts a table, and no packet is at rest on a box. With motion, no window cuts a packet, a tag or a chip (RSP-10). In steps 2 and 7 it cuts the badge "20 ms" of the rail between the two databases, by 42 px. No places of the boxes prevent this: the rail needs the space for a packet with tags. In reduced motion the window cuts an earlier message of some steps. These steps are in the list of **CAM-14**.
- **768 px:** the window ends 7 scene px above the lower edge of a table with two rows. This occurs in the stills and in steps 11 and 19. In steps 5 and 10 it cuts 18 px of the left side of Primary database, which is not lit. The text of each row is whole. A lower scene would break the limits of the layout table.
- **1280 px:** no window cuts a box, a chip or a packet.

## Verification

- `sdc check` and `sdc build` pass, and the goldens are committed.
- `packages/site/e2e/a11y/c1-page.spec.ts` has the expectations of this page, written by hand. `camera.spec.ts` has the end of each step.
- 23 steps at 1280, 768 and 375 px, with motion and in reduced motion, in real Chromium.
- Not done: a second reader for the text, and the review of the AICPA sentence by an SME.
