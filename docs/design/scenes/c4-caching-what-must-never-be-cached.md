# C4 Caching, and what must never be cached: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: wired and published as "unreviewed" (P1-110.C4, batch 27 lane C). The places, the play time and the counts are measured on a local build of the page on 2026-12-26, and on 2026-12-27 for the gateway (P1-103.C4). No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

Sources:

- The script: [`lessons/c4-caching-what-must-never-be-cached/`](../../../lessons/c4-caching-what-must-never-be-cached/), with 29 steps and six runs.
- The model: `balance-caching` (P1-38, `crates/sim-models/src/caching.rs`). The times and markers here are those of the run tables on [its page](../../models/caching.md).
- The thundering herd: [book insights](../../plan/research/book-insights.md), BK-28.

## The scene at a glance

Two columns. At the left, the path of the money: Mobile app, Payments service, Wallet ledger. At the right, the 2 things that make the balance old: Balance cache, beside the service, and Standing orders, beside the ledger. The job has a rail to the ledger and no rail to the cache. That is the failure, as a picture.

The run of the gateway has a different right column: API gateway, beside the service, and Key cache, beside the ledger. The app has no rail to the service in this run. So each payment goes through the gateway.

## Layout

| Actor id          | Name on the node | Icon               | Zone     | Kind  | Centre x, y |
| ----------------- | ---------------- | ------------------ | -------- | ----- | ----------- |
| `app`             | Mobile app       | `mobile-app`       | customer | node  | 200, 64     |
| `payments`        | Payments service | `payments-service` | services | node  | 200, 240    |
| `cache`           | Balance cache    | `cache`            | services | store | 784, 240    |
| `ledger`          | Wallet ledger    | `ledger`           | data     | store | 200, 480    |
| `standing-orders` | Standing orders  | `scheduler`        | data     | node  | 784, 480    |
| `gateway`         | API gateway      | `api-gateway`      | services | node  | 680, 240    |
| `keys`            | Key cache        | `cache`            | data     | store | 680, 480    |

Edges, in this order (ST-16): `app-to-payments`, `payments-to-app`; `payments-to-cache`, `cache-to-payments`; `payments-to-ledger`, `ledger-to-payments`; `orders-to-ledger`; `app-to-gateway`, `gateway-to-app`; `gateway-to-keys`; `gateway-to-payments`, `payments-to-gateway`. All are `sync`. There are 12, which is the limit. So the reply of the key cache is not in the picture.

Boxes at their tallest:

| Actor             | Rows                        | Box                        |
| ----------------- | --------------------------- | -------------------------- |
| `app`             | none                        | x 64 to 336, y 32 to 96    |
| `payments`        | none                        | x 64 to 336, y 208 to 272  |
| `cache`           | 1 row; 4 rows in a herd run | x 608 to 960, y 144 to 336 |
| `ledger`          | 1 row; 4 rows in a herd run | x 24 to 376, y 384 to 576  |
| `standing-orders` | none                        | x 648 to 920, y 448 to 512 |
| `gateway`         | none                        | x 544 to 816, y 208 to 272 |
| `keys`            | 1 row                       | x 504 to 856, y 420 to 540 |

- **Grid and margins (ST-4).** Each centre is a multiple of 8. Each box is 24 px or more from each edge of the scene.
- **Height (ST-8).** 32 + 64 + 48 + 192 + 48 + 192 = 576, and the limit is 651. The first box starts at y 32 (ST-9).
- **Zone spacing (ID-10).** The app ends at y 96, and the cache with 4 rows starts at y 144. The cache ends at y 336, and the ledger with 4 rows starts at y 384. Each distance is 48 px.
- **Zone rules move (ST-5).** With 1 row, the rule of Services is at y 148 and the rule of Data is at y 388. In a herd run they are at y 112 and y 352. The centres do not move.
- **Straight pairs (ST-15).** The app, the service and the ledger have x 200. The service and the cache have y 240. The ledger and the job have y 480. So each rail is straight: 3 pairs, and one rail from the job. The run does not show the reply to the job.
- **Room for tags (ST-18).** Each of the 2 level rails is 272 px long: the limit for an amount tag and a key tag is 208 px. The tag row of an upright rail ends near x 480, and the right column starts at x 608.
- **Room below the rails (ST-19).** A stack of 2 tags ends near y 314 below the cache rail. The rule of Data is at y 352 or lower.
- **Rail lengths.** App to service: 112 px. Service to ledger: 148 px with 1 row, 112 px with 4 rows. Each is longer than 96 px, so each has its time badge (NEP-34).
- **One place, 2 runs (CMP-4).** The gateway and the balance cache cover one place, and so do the key cache and the job. No run has both. Each run draws only its own boxes and rails, and `sdc check` tests each run with its own boxes.
- **The gateway at x 680.** The window at 768 px must hold the tags of `PAY` at the gateway. At x 720 the key tag was cut. The level rails of the gateway are 208 px long, which is the limit for the tags (ST-18).
- **The bent rail.** The app and the gateway are in 2 columns, so their pair of rails has one bend.
- **No store without a rail (ST-17).** The cache and the ledger get messages. No box is below a box of a different column.

Decisions:

- **Zones (ST-10).** The cache is in Services, not in Data. It is a part of the payments service, and it is not a book of record. In Data, its box must be below the service, and the 2 level pairs are then not possible. The lesson teaches no zone boundary. The ledger, which holds the money, is in Data.
- **The name "Wallet ledger" (ST-12).** The plan gives the name, and D2 has it. The node shows balance rows, not `Dr` and `Cr`. E5 made the same decision for "Core banking ledger".
- **Table columns.** The ledger names the columns of its table `postings`: `status` and `amount`. Its table `wallets` has only the balance, so it has no named columns, and it is below the postings. The cache names `balance` and `expiry`: a cache keeps a value and an expiry time, and no status. In the 2 herd runs the column EXPIRY is the picture of the lesson: one time in 4 rows, or 4 different times. The key cache has one field, `value`, so it has 2 columns and names none.
- **No state words in a cache.** `cached`, `old` and `empty` were in the table, and no cache stores them (owner, 2026-12-27). The packets `HIT`, `MISS` and `OLD` say it. A deleted value is `none`. The word `deleted` is not possible: the player strikes the row (K-8), and the line stays after the refill.
- **The line at the ledger.** The chip of the ledger counts the requests in line: `IN LINE 1` to `IN LINE 6`. It is in the 2 herd runs only when a request waits.
- **2 invariants.** The model has 3. With 3 rows, the controls are below the edge of a window of 1280 x 800 px (INV-2). The page keeps `balance-not-negative` and `ledger-reads-bounded`: each one is broken in one part and holds in its fix. `no-cached-decision` is not on the page. It is violated also on the good day, before a card can explain it, and the cards teach its rule.
- **The key cache is in Data.** It must be below the gateway, because the service is at the left of the gateway. The card says that the ledger database is the guarantee.
- **The chips.** `REQUESTS n` on the service counts the requests that the service gets. `STOPPED n` on the gateway counts the copies that do not go on. It changes when the copy has its reply. So steps 20 and 22 end on the gateway. Together they are the effect of the gateway.
- **The key row.** The value is `in progress`, then `200 paid`. When the cache loses the key, the value is `none`. Then the gateway writes the key again. So the chip `RESTARTED` stays on the key cache, and the still of step 23 shows the loss.
- **Packet labels (ST-21).** The gateway run has `PAY`, `SET IF ABSENT`, `SET`, `DEBIT`, `OK`, `EXISTS`, `PAID` and `CONFLICT`. The other runs have `READ`, `PAY`, `GET`, `HIT`, `MISS`, `OLD`, `SET`, `LOAD`, `ROW`, `OK`, `NO`, `PAID`, `BALANCE`, `POST`, `DELETE`, `DEBIT` (`debit`). No 2 of them are equal.

## Runs

| Run                  | Part          | Steps    | Messages | What it shows                                                   |
| -------------------- | ------------- | -------- | -------- | --------------------------------------------------------------- |
| `cache-quiet`        | Stakes, naive | 1 to 4   | 21       | A miss and a fill: 500.00 EUR. A payment. Then 380.00 EUR       |
| `cache-debit-old`    | Break         | 5 to 7   | 19       | The rent. The cache keeps 500.00 EUR. The ledger has −70.00 EUR |
| `ledger-debit-old`   | Fix           | 8 to 11  | 17       | The balance with its age. The ledger refuses. 50.00 EUR         |
| `herd-same-expiry`   | Alternatives  | 12 to 14 | 15       | 9 keys expire together. 9 reads at the ledger. `UNKNOWN`        |
| `herd-spread-expiry` | Trade-offs    | 15 to 18 | 13       | Random expiry times, one fill. The payment gets its reply       |
| `gateway-key-cache`  | When not      | 19 to 25 | 28       | One payment and 5 copies. One debit                             |

Steps 24 and 25 show the last frame of the gateway run. Steps 26 to 29 show the last frame of the fix. Compare mode puts `cache-debit-old` beside `ledger-debit-old`. At steps 12 to 14 it puts `herd-spread-expiry` beside `herd-same-expiry`: the same payment is paid at the left and unknown at the right.

`cache-debit-old` and `ledger-debit-old` start with a filled cache: 500.00 EUR at 0 ms. Each message has a latency of 10 ms, so each packet travels 340 ms (MOT-2).

## Per-step table

B is "The balance is never below 0.00 EUR" and R is "The ledger gets 4 reads or fewer at one time": H is holds, V is violated. A step that binds a marker that is already used is a still (ST-29).

| #        | Step                          | Run                  | Marker           | Shows                                                                                                                                                           | Focal element                   | Phone                      | B, R |
| -------- | ----------------------------- | -------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | -------------------------- | ---- |
| 1        | `stakes`                      | `cache-quiet`        | `start`          | `READ`, `GET`, `MISS`, `LOAD`, `ROW`, `SET`, `BALANCE`. The cache row appears: 500.00 EUR                                                                       | The new cache row               | Balance 500.00, no age     | H, H |
| 2        | `check`                       | `cache-quiet`        | `day-pay`        | `PAY`, `GET`, `HIT` 500.00 EUR, `DEBIT`; chip `WAITING`                                                                                                         | `HIT`                           | Sending 120.00             | H, H |
| 3        | `debit`                       | `cache-quiet`        | `day-posted`     | The ledger row: 380.00 EUR; `OK`, `DELETE`, `PAID`; the cache row: `none`                                                                                       | The ledger row                  | Done 120.00                | H, H |
| 4        | `next-read`                   | `cache-quiet`        | `day-look`       | `READ`, `GET`, `MISS`, `LOAD`, `ROW`, `SET`, `BALANCE` 380.00 EUR; the cache row: 380.00 EUR                                                                    | The cache row                   | Balance 380.00, no age     | H, H |
| 5        | `rent`                        | `cache-debit-old`    | `rent-sent`      | The filled cache. `POST` 450.00 EUR; the ledger row: 50.00 EUR. `READ`, `GET`, `HIT`, `BALANCE` 500.00                                                          | The ledger row beside the cache | Balance 500.00, no age     | H, H |
| 6        | `approved`                    | `cache-debit-old`    | `pay-sent`       | `PAY`, `GET`, `HIT`, `DEBIT`; the ledger row: −70.00 EUR; `OK`, `DELETE`, `PAID`; the cache row: `none`                                                         | The ledger row                  | Done 120.00                | V, H |
| 7        | `below-zero`                  | `cache-debit-old`    | `last-look`      | A read with a `MISS`, as step 4. `BALANCE` −70.00 EUR                                                                                                           | `BALANCE`                       | Balance −70.00, no age     | V, H |
| 8        | `display-only`                | `ledger-debit-old`   | `rent-sent`      | As step 5, but the last `BALANCE` is not in this step                                                                                                           | The ledger row                  | None                       | H, H |
| 9        | `age`                         | `ledger-debit-old`   | `balance-cached` | `BALANCE` 500.00 EUR                                                                                                                                            | `BALANCE`                       | Balance 500.00, 300 ms old | H, H |
| 10       | `refused`                     | `ledger-debit-old`   | `pay-sent`       | `PAY`, `DEBIT`, `NO` 50.00 EUR, `DELETE`, `NO`; chip `FAILED`. No `GET` for the payment                                                                         | `NO` from the ledger            | Failed 120.00              | H, H |
| 11       | `true-balance`                | `ledger-debit-old`   | `last-look`      | A read with a `MISS`, as step 4. `BALANCE` 50.00 EUR; the cache row: 50.00 EUR                                                                                  | `BALANCE`                       | Balance 50.00, updated now | H, H |
| 12       | `restart`                     | `herd-same-expiry`   | `herd-ready`     | 4 rows in each table. EXPIRY is 130 ms in each of the 4 cache rows                                                                                              | The 4 cache rows                | None                       | H, H |
| 13       | `herd`                        | `herd-same-expiry`   | `herd-sent`      | 9 `LOAD`, one after the other; the chip of the ledger goes to `IN LINE 5`; the count goes to 9                                                                  | The rail to the ledger          | None                       | H, V |
| 14       | `late`                        | `herd-same-expiry`   | `herd-pay`       | `PAY`, `DEBIT`; `IN LINE 6`; 4 `ROW`; the 4 cache rows: a new time; `IN LINE 2`; the time is over, chip `UNKNOWN`                                               | The chip of the app             | Unknown 120.00             | H, V |
| 15       | `spread`                      | `herd-spread-expiry` | `herd-ready`     | 4 rows with different expiry times: 130, 132, 381 and 262 ms                                                                                                    | The 4 cache rows                | None                       | H, H |
| 16       | `one-fill`                    | `herd-spread-expiry` | `one-fill`       | 2 `LOAD`; `READ`, `GET`, `OLD`, `BALANCE` 500.00                                                                                                                | `OLD`                           | Balance 500.00, 200 ms old | H, H |
| 17       | `in-time`                     | `herd-spread-expiry` | `herd-pay`       | `PAY`, `DEBIT`, 2 `ROW`; the ledger row: 380.00 EUR; `OK`, `DELETE`, `PAID`; chip `DONE`                                                                        | The ledger row                  | Done 120.00                | H, H |
| 18       | `options`                     | `herd-spread-expiry` | `herd-pay`       | Still                                                                                                                                                           | None                            | None                       | H, H |
| 19       | `first-key`                   | `gateway-key-cache`  | `key-sent`       | `PAY`, `SET IF ABSENT`; the key row: `in progress`; `PAY` to the service, `DEBIT`; chip `REQUESTS 1`                                                            | The key row                     | Sending 120.00             | H, H |
| 20       | `copy-refused`                | `gateway-key-cache`  | `copy-sent`      | `PAY`, `SET IF ABSENT`, `CONFLICT`; chip `STOPPED 1`                                                                                                            | `CONFLICT`                      | Sending 120.00             | H, H |
| 21       | `reply-stored`                | `gateway-key-cache`  | `key-posted`     | The ledger rows: 380.00 EUR and the key, `posted`; `OK`, `PAID`, `SET`, `PAID`; the key row: `200 paid`                                                         | The key row                     | Done 120.00                | H, H |
| 22       | `many-copies`                 | `gateway-key-cache`  | `copies-sent`    | 3 times `PAY`, `SET IF ABSENT`, `PAID`; chips `STOPPED 4` and `REQUESTS 1`                                                                                      | `STOPPED 4`                     | Done 120.00                | H, H |
| 23       | `key-lost`                    | `gateway-key-cache`  | `key-lost`       | The key row: `none`, chip `RESTARTED`. `PAY`, `SET IF ABSENT`, `PAY`, `DEBIT`, `EXISTS`, `PAID`, `SET`, `PAID`; chip `REQUESTS 2`; the balance stays 380.00 EUR | `EXISTS`                        | Done 120.00                | H, H |
| 24, 25   | `other-customers`, `when-not` | `gateway-key-cache`  | `key-lost`       | Stills                                                                                                                                                          | None                            | None                       | H, H |
| 26 to 29 | `audit`, the decide steps     | `ledger-debit-old`   | `last-look`      | Stills                                                                                                                                                          | None                            | None                       | H, H |

- When R is violated, the bar says the sentence of INV-5 with the measured count, 9, and the limit, 4. The gauge of R is a strong sign of the herd: it goes past the limit in one step (INV-12). The count does not go down again.
- The first step of each run also holds the events before its marker (ST-27). Steps 5 and 8 depend on this.
- **Marker names.** Compare mode plays one run through all the steps, and a marker opens its first step only. So the good day has `day-pay`, `day-posted` and `day-look`, and the herds have `herd-pay`. With one name in each run, the break ended at step 4 in compare mode.
- Rebinding (ST-28): step 2 ends when the debit reaches the ledger. If it ends at `HIT`, the window at 375 px cuts the chip `WAITING` of the app (RSP-10). `rent` and `display-only` end at different markers. In the break, the app must show 500.00 EUR before the payment, so step 6 starts at `pay-sent`. In the fix, the balance with its age has its own step, so step 9 starts at `balance-cached`. Step 13 starts at `herd-sent`, so the answer of the question of step 12 is not early.
- State colours (PAL-8): each step has In-flight and Committed. Step 10 adds Failed. Steps 13 and 14 have In-flight, Waiting and Committed, and `UNKNOWN` is Muted, which is not counted.
- **The cut cards.** P1-103.C4 merges the table of `costs` into `options`. It has 2 columns, so it is the trade-off panel (LSN-13). `decide-salary` is removed, because `below-zero` teaches the same case. With 30 steps or more in these parts, the route has 2 rows. Then the scene and its controls do not fit in a window of 680 px.

## The herd as a picture

1. **The table.** 4 cache rows have one expiry time, 130 ms. The model shows 4 of the 9 keys (NEP-10).
2. **The rail.** 9 `LOAD` packets leave Payments service for the ledger, one after the other, with no reply between them. In each other run, a `LOAD` gets its `ROW` before the next message on this rail. The model sends one read each 10 ms (`read-gap`). With all the reads at one time, the packets and their other parts move together. That can be more than 12 elements (MOT-13), and then the step does not play. The herd has 9 keys and not 12: in reduced motion, the packets at rest on this short rail have a place for an order badge with 1 digit only.
3. **The line.** The chip of the ledger counts up with each read that waits: `IN LINE 1` to `IN LINE 5`.
4. **The gauge.** The row "The ledger gets 4 reads or fewer at one time" goes from 0 to 9 against the limit 4, and changes to violated.
5. **The payment.** `DEBIT` is the last packet in the line: `IN LINE 6`. The ledger answers 4 reads, and the payment still waits. The chip of the app changes from `WAITING` to `UNKNOWN`, and the phone shows the `unknown` screen.

The requests of the other 8 customers and their questions to the cache are not in the picture. In `herd-spread-expiry`, the same rail has 2 `LOAD`, the ledger has no chip, and the gauge stays below its limit.

## The gateway as a picture

1. **The filter.** 6 `PAY` packets go to the gateway. The rail from the gateway to the service has only 2.
2. **The lost key.** The second of these 2 is the copy after the key is lost. The ledger replies `EXISTS`, and the balance does not change.
3. **The limit of the picture.** A herd of different customers is not in this run. The card `other-customers` says that the gateway does not stop it, and gives the 2 rules.

## Complexity counts

| Budget                     | Limit | Value                                                                 |
| -------------------------- | ----- | --------------------------------------------------------------------- |
| Nodes, edges               | 9, 12 | 7, 12                                                                 |
| Rows in a table            | 4     | 4 in a herd run, 1 in each other run                                  |
| State colours lit          | 3     | 3 at most (steps 13 and 14)                                           |
| Distinct keys              | 4     | 4: the model shows `wallet-a` to `wallet-d`. The gateway run has 2    |
| SVG elements during a step | 400   | 259 (step 23), 264 at most on a cloud page: measured                  |
| Elements animating at once | 12    | 12 or fewer: each step plays, and the player refuses a step with more |

**Play time: 109.1 s at 1x** for the 29 steps and 113 messages. The gateway adds 25.1 s. The time to read and to answer the questions is not in it.

## Reduced motion

- Each step shows its end state. The order badges count from 1 in each step (A11Y-3).
- Each step has 14 messages or fewer. The still keeps the last 4 packets at rest (NEP-32): in steps 4, 7, 9 and 11 that is `BALANCE`, with its amount tag, at the app.
- Step 22: the still shows 2 of the 3 `PAID` packets. The chip `STOPPED 4` gives the count.
- Steps 13 and 14: the still shows the last packets only. The gauge, the rows and the chips `IN LINE` and `UNKNOWN` carry the picture. The transcript has each message.
- Reading order (A11Y-11): Mobile app; Payments service, Balance cache; Wallet ledger, Standing orders. In the gateway run: Mobile app; Payments service, API gateway; Wallet ledger, Key cache. Names with a state that the lesson teaches: "Mobile app, Customer zone, state: unknown"; "Mobile app, Customer zone, state: failed".

## Phone and narrow screens

Each window is from the box places (RSP-5), and the camera tests read it on the built page.

| Width   | Window (scene px) | Result                                                               |
| ------- | ----------------- | -------------------------------------------------------------------- |
| 1280 px | The whole scene   | Scale 0.72. Each box is whole                                        |
| 768 px  | 997 by 675        | The boxes are between x 24 and x 960: each one is whole at each step |
| 375 px  | 520 by 442        | Three windows, below                                                 |
| 320 px  | 444 by 442        | A store with its margin is 384 px wide: it is whole                  |

Windows at 375 px, each with 16 px around its boxes:

- **App and service:** y 16 to 288. Both nodes and their rail.
- **Service and ledger:** x 8 to 392, y 192 to 592 with 4 rows: 384 by 400. The ledger table is whole when the balance changes (steps 3, 5, 6, 8 and 17), with the service that sent the debit.
- **Cache, and the job:** x 592 to 976, y 128 to 528: 384 by 400. The cache with 4 rows is whole when its rows appear or change (steps 1, 3, 4, 6, 7 and 10 to 17).
- **Service to cache, and job to ledger:** the 2 boxes are 896 px apart, and the window is 520 px. The window follows the packet (RSP-6, CAM-14).

- **The gateway run:** step 19 ends on the service and the ledger. Steps 20 and 22 end on the gateway and the key cache, with `STOPPED n`. Steps 21 and 23 end on the app, with the reply. In steps 20 and 22 the edge cuts the key tag of `PAY`, which is an earlier message (CAM-14).

The error form of this lesson is the chip `UNKNOWN` on the app (K-25), and `FAILED` after the refusal.

## The `[scene]` block

It is in [`lesson.toml`](../../../lessons/c4-caching-what-must-never-be-cached/lesson.toml). `sdc check` has no problem.

## Verification

- `packages/site/e2e/a11y/c4-page.spec.ts` reads each step, run, row, screen, question and compare pair, and the windows at 768 and 375 px.
- `camera.spec.ts` has the box on which each step ends at 375 and 320 px. `cloud.spec.ts` has the boxes of the three cloud pages.
- The pictures `c4-*` in `packages/site/e2e/__screenshots__/` show the first, the failure and the last step at 375, 768 and 1280 px.
