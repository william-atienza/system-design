# C4 Caching, and what must never be cached: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: draft (P1-110.C4, batch 27 lane C). The lesson is not wired. No place on this page is measured on the renderer: each one is from the rules, by calculation. No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

Sources:

- The script: [`lessons/c4-caching-what-must-never-be-cached/`](../../../lessons/c4-caching-what-must-never-be-cached/), with 23 steps and five runs.
- The model: `balance-caching` (P1-38, `crates/sim-models/src/caching.rs`). Its page, `docs/models/caching.md`, comes with the model PR. The times and markers here are those of its run tables, read on 2026-12-26.
- The thundering herd: [book insights](../../plan/research/book-insights.md), BK-28.

## The scene at a glance

Two columns. At the left, the path of the money: Mobile app, Payments service, Wallet ledger. At the right, the 2 things that make the balance old: Balance cache, beside the service, and Standing orders, beside the ledger. The job has a rail to the ledger and no rail to the cache. That is the failure, as a picture.

## Layout

| Actor id          | Name on the node | Icon               | Zone     | Kind  | Centre x, y |
| ----------------- | ---------------- | ------------------ | -------- | ----- | ----------- |
| `app`             | Mobile app       | `mobile-app`       | customer | node  | 200, 64     |
| `payments`        | Payments service | `payments-service` | services | node  | 200, 240    |
| `cache`           | Balance cache    | `cache`            | services | store | 784, 240    |
| `ledger`          | Wallet ledger    | `ledger`           | data     | store | 200, 480    |
| `standing-orders` | Standing orders  | `scheduler`        | data     | node  | 784, 480    |

Edges, in this order (ST-16): `app-to-payments`, `payments-to-app`; `payments-to-cache`, `cache-to-payments`; `payments-to-ledger`, `ledger-to-payments`; `orders-to-ledger`, `ledger-to-orders`. All are `sync`.

Boxes at their tallest:

| Actor             | Rows                           | Box                        |
| ----------------- | ------------------------------ | -------------------------- |
| `app`             | none                           | x 64 to 336, y 32 to 96    |
| `payments`        | none                           | x 64 to 336, y 208 to 272  |
| `cache`           | 1 row; 4 rows in a herd run    | x 608 to 960, y 144 to 336 |
| `ledger`          | 1 row; 4 rows in a herd run    | x 24 to 376, y 384 to 576  |
| `standing-orders` | none                           | x 648 to 920, y 448 to 512 |

- **Grid and margins (ST-4).** Each centre is a multiple of 8. Each box is 24 px or more from each edge of the scene.
- **Height (ST-8).** 32 + 64 + 192 + 192 + 2 × 48 = 576, and the limit is 651. The first box starts at y 32 (ST-9).
- **Zone spacing (ID-10).** The app ends at y 96, and the cache with 4 rows starts at y 144. The cache ends at y 336, and the ledger with 4 rows starts at y 384. Each distance is 48 px.
- **Zone rules move (ST-5).** With 1 row, the rule of Services is at y 148 and the rule of Data is at y 388. In a herd run they are at y 112 and y 352. The centres do not move.
- **Straight pairs (ST-15).** The app, the service and the ledger have x 200. The service and the cache have y 240. The ledger and the job have y 480. So each of the 4 pairs is straight, and no pair has a bend.
- **Room for tags (ST-18).** Each of the 2 level rails is 272 px long: the limit for an amount tag and a key tag is 208 px. The tag row of an upright rail ends near x 480, and the right column starts at x 608.
- **Room below the rails (ST-19).** A stack of 2 tags ends near y 314 below the cache rail. The rule of Data is at y 352 or lower.
- **Rail lengths.** App to service: 112 px. Service to ledger: 148 px with 1 row, 112 px with 4 rows. Each is longer than 96 px, so each has its time badge (NEP-34).
- **No store without a rail (ST-17).** The cache and the ledger get messages. No box is below a box of a different column.

Decisions:

- **Zones (ST-10).** The cache is in Services, not in Data. It is a part of the payments service, and it is not a book of record. In Data, its box must be below the service, and the 2 level pairs are then not possible. The lesson teaches no zone boundary. The ledger, which holds the money, is in Data.
- **The name "Wallet ledger" (ST-12).** The plan gives the name, and D2 has it. The node shows balance rows, not `Dr` and `Cr`. E5 made the same decision for "Core banking ledger".
- **Table columns.** The cache has no `columns`. So it shows the key, `status` and `balance` (K-7). The status is the picture of the lesson: `cached`, `expired`, `deleted`. The `expiry` shows in "What changed" and in the accessible name. A trial for the wiring: `fields = ["balance", "status+expiry"]`, only if no text is cut at scale 0.72.
- **State words.** `cached`, `expired` and `deleted` are in no list of K-10: the row has ink text and no glyph. `waiting`, `done`, `failed` and `unknown` of the app have a role.
- **3 invariants.** The plan gives 3. E5 and C2 show 2, because 3 rows can put the controls below the edge of a window of 1280 x 800 px (INV-2). If the wiring measures this, the page keeps `no-cached-decision` and `ledger-reads-bounded`: the scene shows a balance below zero in the ledger row.
- **Packet labels (ST-21).** `READ`, `PAY`, `GET`, `HIT`, `MISS`, `OLD`, `SET`, `LOAD`, `ROW`, `OK`, `NO`, `PAID`, `BAL`, `POST`, `DEB` (`debit`), `STO` (`stored`), `TAK` (`taken`). **Clash:** `del` and `deleted` give `DEL`. This is a request to the model.

## Runs

| Run                  | Part                                 | Steps    | What it shows                                                     |
| -------------------- | ------------------------------------ | -------- | ----------------------------------------------------------------- |
| `cache-quiet`        | Stakes, naive                        | 1 to 4   | A miss and a fill: 500.00 EUR. A payment. Then 380.00 EUR         |
| `cache-debit-old`    | Break                                | 5 to 7   | The rent. The cache keeps 500.00 EUR. The ledger has −70.00 EUR  |
| `ledger-debit-old`   | Fix                                  | 8 to 11  | The balance with its age. The ledger refuses. 50.00 EUR           |
| `herd-same-expiry`   | Alternatives                         | 12, 13   | 12 keys expire together. 12 reads at the ledger. `UNKNOWN`        |
| `herd-spread-expiry` | Trade-offs                           | 14 to 17 | Random expiry times, one fill. The payment gets its reply         |

Steps 18 to 23 show the last frame of the fix. Compare mode puts `cache-debit-old` beside `ledger-debit-old`. At steps 12 and 13 it puts `herd-same-expiry` beside `herd-spread-expiry`.

Each message has a latency of 20 ms, so each packet travels 360 ms (MOT-2).

## Per-step table

C is "No debit decision uses a cached balance", B is "The balance is never below 0.00 EUR" and R is "The ledger gets 4 reads or fewer at one time": H is holds, V is violated. A step that binds a marker that is already used is a still (ST-29).

| #        | Step           | Run                  | Marker           | Shows                                                                                              | Focal element                    | Phone                        | C, B, R |
| -------- | -------------- | -------------------- | ---------------- | -------------------------------------------------------------------------------------------------- | -------------------------------- | ---------------------------- | ------- |
| 1        | `stakes`       | `cache-quiet`        | `start`          | `READ`, `GET`, `MISS`, `LOAD`, `ROW`, `SET`, `BAL`. The cache row appears: 500.00 EUR              | The new cache row                | Balance 500.00, no age       | H, H, H |
| 2        | `check`        | `cache-quiet`        | `pay-sent`       | `PAY`, `GET`, `HIT` 500.00 EUR                                                                     | `HIT`                            | Sending 120.00               | H, H, H |
| 3        | `debit`        | `cache-quiet`        | `cache-used`     | `DEB`; the ledger row: 380.00 EUR; `OK`, `DEL`, `PAID`; the cache row: `deleted`; a read, a `MISS` | The ledger row                   | Done 120.00                  | V, H, H |
| 4        | `next-read`    | `cache-quiet`        | `balance-after`  | `BAL` 380.00 EUR; the cache row: `cached`, 380.00 EUR                                              | The cache row                    | Balance 380.00, no age       | V, H, H |
| 5        | `rent`         | `cache-debit-old`    | `rent-sent`      | The first read again. `POST` 450.00 EUR; the ledger row: 50.00 EUR. `READ`, `HIT`, `BAL` 500.00    | The ledger row beside the cache  | Balance 500.00, no age       | H, H, H |
| 6        | `approved`     | `cache-debit-old`    | `pay-sent`       | `PAY`, `GET`, `HIT`, `DEB`; the ledger row: −70.00 EUR; `OK`, `DEL`, `PAID`; a read, a `MISS`     | The ledger row                   | Done 120.00                  | V, V, H |
| 7        | `below-zero`   | `cache-debit-old`    | `balance-after`  | `BAL` −70.00 EUR                                                                                  | `BAL`                            | Balance −70.00, no age      | V, V, H |
| 8        | `display-only` | `ledger-debit-old`   | `rent-sent`      | As step 5, but the last `BAL` is not in this step                                                  | The ledger row                   | None                         | H, H, H |
| 9        | `age`          | `ledger-debit-old`   | `balance-cached` | `BAL` 500.00 EUR with the tag `age-200-ms`                                                         | `BAL`                            | Balance 500.00, 200 ms old   | H, H, H |
| 10       | `refused`      | `ledger-debit-old`   | `pay-sent`       | `PAY`, `DEB`, `NO` 50.00 EUR, `DEL`, `NO`; chip `FAILED`; a read, a `MISS`. No `GET` for the payment | `NO` from the ledger             | Failed 120.00                | H, H, H |
| 11       | `true-balance` | `ledger-debit-old`   | `balance-after`  | `BAL` 50.00 EUR; the cache row: `cached`, 50.00 EUR                                                | `BAL`                            | Balance 50.00, updated now   | H, H, H |
| 12       | `restart`      | `herd-same-expiry`   | `herd-ready`     | 4 rows in each table. 12 `READ`, 12 `GET`                                                          | The 4 cache rows                 | None                         | H, H, H |
| 13       | `herd`         | `herd-same-expiry`   | `key-expired`    | 4 rows `expired`; 12 `MISS`, `PAY`, 12 `LOAD`, `DEB`; the replies; chip `UNKNOWN` at 480 ms        | The rail to the ledger           | Unknown                      | H, H, V |
| 14       | `spread`       | `herd-spread-expiry` | `herd-ready`     | 4 rows with different expiry times. 15 `READ`, 15 `GET`, 5 `OLD`, 10 `HIT`, `PAY`                  | The 4 cache rows                 | None                         | H, H, H |
| 15       | `one-fill`     | `herd-spread-expiry` | `one-fill`       | 2 `LOAD`, 13 `BAL`, `DEB`, 2 `ROW`, `OK`, `PAID`; chip `DONE`                                      | The 2 `LOAD` on the ledger rail  | Balance 500.00, 210 ms old   | H, H, H |
| 16, 17   | `options`, `costs` | `herd-spread-expiry` | `one-fill`   | Stills                                                                                             | None                             | None                         | H, H, H |
| 18 to 23 | `when-not`, `audit`, the decide steps | `ledger-debit-old` | `balance-after` | Stills                                                                             | None                             | None                         | H, H, H |

- When R is violated, the bar says the sentence of INV-5 with the measured count, 12, and the limit, 4. The gauge of R is the strong sign of the herd: the count goes past the limit to its end (INV-12).
- The first step of each run also holds the events before its marker (ST-27). Steps 5, 8, 12 and 14 depend on this.
- Rebinding (ST-28): `rent` and `display-only` end at different markers. In the break, the app must show 500.00 EUR before the payment, so step 6 starts at `pay-sent`. In the fix, the balance with its age has its own step, so step 9 starts at `balance-cached`.
- State colours (PAL-8): each step has In-flight and Committed. Step 10 adds Failed. Step 13 has In-flight, Waiting and Committed, and `UNKNOWN` is Muted, which is not counted.

## The herd as a picture

1. **The table.** 4 cache rows change to `expired` one after the other. The model shows 4 of the 12 keys (NEP-10).
2. **The rail.** `LOAD` packets leave Payments service for the ledger, one after the other, with no reply between them. In each other run, a `LOAD` gets its `ROW` before the next message.
3. **The gauge.** The row "The ledger gets 4 reads or fewer at one time" counts up to 12 against the limit 4, and changes to violated at read 5.
4. **The payment.** `DEB` is the last packet in the line. The chip of the app changes from `WAITING` to `UNKNOWN`, and the phone shows the `unknown` screen.

In `herd-spread-expiry`, the same rail has 2 `LOAD`, and the gauge stays below its limit.

## Complexity counts

| Budget                         | Limit | Value                                                                    |
| ------------------------------ | ----- | ------------------------------------------------------------------------ |
| Nodes, edges                   | 9, 12 | 5, 8                                                                     |
| Rows in a table                | 4     | 4 in a herd run, 1 in each other run                                     |
| State colours lit              | 3     | 3 at most (step 13)                                                      |
| Distinct keys                  | 4     | 4: the model shows `wallet-a` to `wallet-d`                              |
| Packets visible and travelling | 4, 2  | Not measured                                                             |
| SVG elements during a step     | 400   | **Not measured. Steps 12 to 15 are over the limit by calculation**       |
| Elements animating at once     | 12    | Not measured                                                             |

**The herd runs do not fit as the model has them.** `herd-same-expiry` has 102 messages, and `herd-spread-expiry` has 74. In E5, a run of 30 messages in 2 steps had 468 elements in its first step. Between `herd-sent` and `key-expired` there are 23 messages, and between `cache-filled` and `posted` there are 36, with no marker between them. The 5 runs have 258 messages: at 440 ms for each, a full play is about 113 s, and the limit is 90 s. The requests to the model are below.

## Reduced motion

- Each step shows its end state. The order badges count from 1 in each step (A11Y-3).
- Steps 1 to 11 have 14 messages or fewer. The still keeps the last 4 packets at rest (NEP-32): in steps 4, 7, 9 and 11 that is `BAL`, with its amount tag, at the app.
- Steps 12 to 15: the still shows the 4 last packets only. The gauge, the 4 rows and the chip `UNKNOWN` carry the picture. The transcript has each message.
- Reading order (A11Y-11): Mobile app; Payments service, Balance cache; Wallet ledger, Standing orders. Names with a state that the lesson teaches: "Mobile app, Customer zone, state: unknown"; "Mobile app, Customer zone, state: failed".

## Phone and narrow screens

By calculation, from the box places (RSP-5). The camera computes each window, so the wiring reads them from the built page.

| Width   | Window (scene px) | Result                                                                                                  |
| ------- | ----------------- | ------------------------------------------------------------------------------------------------------- |
| 1280 px | The whole scene   | Scale 0.72. Each box is whole                                                                           |
| 768 px  | 997 by 675        | The boxes are between x 24 and x 960: each one is whole at each step                                    |
| 375 px  | 520 by 442        | Three windows, below                                                                                    |
| 320 px  | 444 by 442        | A store with its margin is 384 px wide: it is whole                                                     |

Windows at 375 px, each with 16 px around its boxes:

- **App and service:** y 16 to 288. Both nodes and their rail.
- **Service and ledger:** x 8 to 392, y 192 to 592 with 4 rows: 384 by 400. The ledger table is whole when the balance changes (steps 3, 5, 6, 8 and 10), with the service that sent the debit.
- **Cache, and the job:** x 592 to 976, y 128 to 528: 384 by 400. The cache with 4 rows is whole when its rows change (steps 1, 3, 4, 11 to 15).
- **Service to cache, and job to ledger:** the 2 boxes are 896 px apart, and the window is 520 px. The window follows the packet (RSP-6, CAM-14).

The error form of this lesson is the chip `UNKNOWN` on the app (K-25), and `FAILED` after the refusal.

## Requests to other tasks

To the model (P1-38):

1. `del` and `deleted` give the same packet label, `DEL` (NEP-25). Rename one, or send no `deleted` and no `stored`.
2. Make the herd runs shorter: about 25 messages for each run, with a marker each 12 messages or fewer. One form: the 12 reads start in the payments service as 12 `load`, and the cache rows change in place.
3. A marker at the send of the read after the payment, so that `debit`, `approved` and `refused` can end there.
4. A way to start `cache-debit-old` and `ledger-debit-old` with a filled cache. Steps 5 and 8 then do not play the first read again.

To the wiring (P1-110.C4):

1. Measure each count of "Complexity counts", and each window.
2. Rule on 2 or 3 invariant rows (INV-2).
3. Add the new words to the word list of the authoring guide: hit, miss, fill, hot key, herd.

## The `[scene]` block

It is in [`lesson.toml`](../../../lessons/c4-caching-what-must-never-be-cached/lesson.toml). `sdc check` of the branch `task/P1-144-balance-screen` accepts the lesson file: its only reports are the 4 golden traces that do not exist before the wiring (SDC001, SDC100).

## Verification

Not done on the renderer (ST-39, ST-40): this lane builds nothing. The places are checked against ST-4, ST-8, ST-9, ST-15, ST-18, ST-19 and RSP-5 by calculation. Captures at 375, 768 and 1280 px are work of the wiring.
