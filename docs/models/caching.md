# Model `balance-caching` (P1-38, lesson C4)

Source: `crates/sim-models/src/caching.rs` and `caching/gateway.rs` (bundle `module-c`). The module documentation has all
parameters, faults and rules.

## Actors, edges and tables

| Actor             | Kind      | Role                                                               |
| ----------------- | --------- | ------------------------------------------------------------------ |
| `app`             | `client`  | Mobile app of one customer, who has `wallet-a`                     |
| `payments`        | `service` | Payments service. In a herd, the reads of all customers start here |
| `cache`           | `store`   | Balance cache, table `balances`: `balance`, `expiry`               |
| `ledger`          | `store`   | Wallet ledger, table `wallets`: `balance`                          |
| `standing-orders` | `service` | The job that posts the rent. It does not know the cache            |

Edges: `app-to-payments` (`read`, `pay`), `payments-to-app` (`bal`, `paid`, `no`),
`payments-to-cache` (`get`, `set`, `del`), `cache-to-payments` (`hit`, `miss`, `old`),
`payments-to-ledger` (`load`, `debit`), `ledger-to-payments` (`row`, `ok`, `no`),
`orders-to-ledger` (`post`).

Each packet label is different: `READ`, `PAY`, `BALANCE`, `PAID`, `NO`, `GET`, `SET`, `DELETE`, `HIT`,
`MISS`, `OLD`, `LOAD`, `DEBIT`, `ROW`, `OK`, `POST`. `NO` is a refusal on two edges.

A run with a gateway has its own actors and edges: see [The gateway](#the-gateway).

The runs do not show the replies of the cache to `set` and `del`. They also do not show the reply
of the ledger to the standing order.

A table of a cache shows only what a cache keeps: a key, a value and an expiry time. A cache has no
status, so no row has the field `status`:

- Redis and Valkey: `SET key value NX PX milliseconds` writes a value with an expiry time, only if
  the key is absent. It is one command (<https://redis.io/docs/latest/commands/set/>,
  <https://valkey.io/commands/set/>).
- Hazelcast: `putIfAbsent(key, value, ttl, unit)` does the same
  (<https://docs.hazelcast.org/docs/latest/javadoc/com/hazelcast/map/IMap.html>).

`expiry` is a time of the run in milliseconds. A value is old when the time of the run is after its
`expiry`. No field of the row changes at that time. The first read that finds an old value records
the marker `keys-expired` on the cache. After a delete, `balance` and `expiry` are `none`: the engine
has no delete of a row. A table shows `wallet-a` to `wallet-d`.

## Invariants

| Id                     | Name on the screen                           | Measured                                          |
| ---------------------- | -------------------------------------------- | ------------------------------------------------- |
| `no-cached-decision`   | No debit decision uses a cached balance      | decisions from a cached balance                   |
| `balance-not-negative` | The balance is never below 0.00 EUR          | ledger balance of `wallet-a`                      |
| `ledger-reads-bounded` | The ledger gets 4 reads or fewer at one time | the most reads at one time that have no reply yet |

A lesson can show 2 of them (INV-2): C4 shows the last two. A run with a gateway also has
`posted-once`, "The ledger posts the payment 1 time or fewer". C4 does not show it.

The value of `ledger-reads-bounded` does not go down again. In a herd it changes one time, from 0
to 9 or to 2. So the screen shows the largest count at the end of the run.

## Runs

| Run                  | Parameters (other values are defaults)                                | Seed | Messages | Ends at |
| -------------------- | --------------------------------------------------------------------- | ---- | -------- | ------- |
| `cache-quiet`        | `variant = "cache-check"`, `cache-start = "empty"`, `rent` = 0.00 EUR | any  | 21       | 820 ms  |
| `cache-debit-old`    | `variant = "cache-check"`                                             | any  | 19       | 820 ms  |
| `ledger-debit-old`   | none                                                                  | any  | 17       | 800 ms  |
| `herd-same-expiry`   | `herd = "same-expiry"`, `ledger-work` = 200 ms                        | any  | 15       | 545 ms  |
| `herd-spread-expiry` | `herd = "spread-expiry"`, `ledger-work` = 200 ms                      | 9    | 13       | 505 ms  |
| `gateway-key-cache`  | `gateway = "key-cache"`                                               | any  | 28       | 640 ms  |

The times are the times of the last event. No run needs a fault: the design causes each failure.
Compare mode: `cache-debit-old` and `ledger-debit-old` have the same times until the payment
reaches the service (370 ms). Each message takes 10 ms. Each request takes 150 ms at the
ledger, and 200 ms in the 2 herds.

Each line below is: time, event, **marker**.

### `cache-quiet` (good day)

| ms  | Event                                                                               | Marker                                      |
| --- | ----------------------------------------------------------------------------------- | ------------------------------------------- |
| 0   | app sends `read`                                                                    | **start**                                   |
| 10  | payments asks the cache; 20 the cache says `miss`; 30 payments sends `load`         |                                             |
| 190 | ledger sends `row` 500.00                                                           |                                             |
| 200 | payments sends `set`, then `bal` 500.00 to the app                                  | **balance-first** (send)                    |
| 210 | cache row 500.00, expiry 1,200 ms; app gets the balance                             | **cache-filled**, **first-shown** (receive) |
| 360 | chip `waiting`; app sends `pay` 120.00                                              | **day-pay**                                 |
| 380 | cache sends `hit` 500.00                                                            |                                             |
| 390 | payments decides from the cache and sends `debit`. `no-cached-decision` is violated | **cache-used**                              |
| 550 | ledger balance 500.00 → 380.00                                                      | **day-posted**                              |
| 560 | payments sends `del`, then `paid` 120.00. It does not wait for the cache            | **paid** (send)                             |
| 570 | cache row `none`; app gets `paid`, chip `done`                                      | **key-deleted**, **paid-shown**             |
| 610 | app sends `read`; then `get`, `miss`, `load`                                        | **day-look**                                |
| 800 | ledger sends `row` 380.00                                                           |                                             |
| 810 | payments sends `set`, then `bal` 380.00                                             | **balance-after** (send)                    |
| 820 | cache row 380.00; app gets the balance                                              | **after-shown** (receive)                   |

### `cache-debit-old` (failure MF-31)

| ms  | Event                                                                      | Marker                          |
| --- | -------------------------------------------------------------------------- | ------------------------------- |
| 0   | ledger row 500.00; the cache has 500.00, filled at this time               | **cache-filled**                |
| 20  | standing-orders sends `post` 450.00                                        | **rent-sent**                   |
| 180 | ledger 500.00 → 50.00. The cache does not change                           | **rent-posted**                 |
| 270 | app sends `read`; 290 cache sends `hit` 500.00                             |                                 |
| 300 | payments sends `bal` 500.00                                                | **balance-cached** (send)       |
| 310 | app gets the old balance                                                   | **cached-shown** (receive)      |
| 360 | app sends `pay` 120.00                                                     | **pay-sent**                    |
| 390 | payments decides from the cached 500.00, sends `debit`. Invariant violated | **cache-used**                  |
| 550 | ledger 50.00 → -70.00. `balance-not-negative` is violated                  | **posted**, then **overdrawn**  |
| 560 | payments sends `del`, then `paid` 120.00                                   | **paid**                        |
| 570 | row `none`; chip `done`                                                    | **key-deleted**, **paid-shown** |
| 610 | app sends `read`; then `get`, `miss`, `load`                               | **last-look**                   |
| 810 | payments sends `set`, then `bal` -70.00                                    | **balance-after**               |
| 820 | row -70.00; app gets the balance                                           | **after-shown**                 |

### `ledger-debit-old` (fix)

As `cache-debit-old` to 360 ms. The phone shows the `bal` of 300 ms with its age, 300 ms (see
"Age of a balance"). Then:

| ms  | Event                                                                  | Marker                             |
| --- | ---------------------------------------------------------------------- | ---------------------------------- |
| 370 | payments sends `debit` 120.00 to the ledger. It does not ask the cache |                                    |
| 530 | ledger sends `no` with 50.00. Nothing is posted                        | **ledger-refused** (send)          |
| 540 | payments sends `del`, then `no` 120.00 to the app                      | **refused** (send)                 |
| 550 | row `none`; chip `failed`                                              | **key-deleted**, **refused-shown** |
| 590 | app sends `read`; then `get`, `miss`, `load`                           | **last-look**                      |
| 790 | payments sends `set`, then `bal` 50.00                                 | **balance-after**                  |
| 800 | row 50.00; app gets the balance                                        | **after-shown**                    |

### The start of a herd

The design is `ledger-check`. No rent. Each of 9 wallets has 500.00 in the ledger and in the
cache. At 170 ms each of the 9 customers looks at the balance. The run shows only the reads that
the service sends to the ledger, one for each expired key. The requests of the other customers,
the questions to the cache and the answers are not messages. The service fills their cache rows in
place.

The service starts all the reads at 170 ms, so the count of `ledger-reads-bounded` changes one
time. It sends one read each 10 ms (`read-gap`). So a picture can show each packet, and no more
than 12 elements move at one time. The ledger works on 4 requests at one time, and each one takes
200 ms in the 2 runs. The other requests wait in line. The chip of the ledger counts them:
`in-line-1` and up. It has no chip when no request waits.

### `herd-same-expiry` (the thundering herd)

All expiry times are 130 ms.

| ms         | Event                                                                                     | Marker                   |
| ---------- | ----------------------------------------------------------------------------------------- | ------------------------ |
| 0          | 4 rows in each table. The expiry in each cache row: 130 ms                                | **herd-ready**           |
| 170        | each value in the cache is old. No row changes                                            | **keys-expired**         |
| 170        | the count is 9: `ledger-reads-bounded` is violated. payments sends the first `load`       | **herd-sent** (first)    |
| 180 to 250 | payments sends the other 8 `load`, one each 10 ms                                         |                          |
| 220 to 260 | reads 5 to 9 arrive and wait. The chip of the ledger goes from `in-line-1` to `in-line-5` |                          |
| 265        | app sends `pay` 120.00, chip `waiting`                                                    | **herd-pay**             |
| 275        | payments sends `debit`                                                                    |                          |
| 285        | the debit arrives and waits behind 5 reads: `in-line-6`                                   | **pay-waits**            |
| 380 to 410 | ledger sends 4 `row`. It starts 4 of the reads in line: `in-line-2`                       |                          |
| 390 to 420 | the 4 cache rows get a new expiry, 1,390 to 1,420 ms                                      | **cache-filled** (first) |
| 545        | the app has no answer in 280 ms: a timeout, then chip `unknown`                           | **answer-late**          |

The run ends here. At this time the ledger works on reads 5 to 8. Read 9 and the debit are
in line. The debit is not stopped: the ledger can still post it later. So the outcome is unknown,
not failed (lesson A2). The ledger balance at the end of the run is 500.00.

### `herd-spread-expiry` (the two fixes), seed 9

Each expiry time has a random part of up to 1,000 ms. The key of the customer, `wallet-a`, is hot:
it has no random part. The customer looks at it while one request fills it.

| ms  | Event                                                                                | Marker                                   |
| --- | ------------------------------------------------------------------------------------ | ---------------------------------------- |
| 0   | 4 rows in each table. Expiry in the cache: 130, 132, 381 and 262 ms                  | **herd-ready**                           |
| 170 | the values of `wallet-a` and `wallet-b` are old. The other 7 are not. No row changes | **keys-expired**                         |
| 170 | the count is 2: the invariant holds. payments sends the first `load`; 180 the second | **one-fill**, then **herd-sent** (first) |
| 170 | app sends `read`; 180 `get`; 190 the cache sends `old` 500.00                        |                                          |
| 200 | a fill of `wallet-a` is in work: no second `load`. payments sends `bal` 500.00       | **old-served** (send)                    |
| 210 | app gets the old balance                                                             | **old-shown** (receive)                  |
| 265 | app sends `pay` 120.00                                                               | **herd-pay**                             |
| 275 | payments sends `debit`. It does not wait at the ledger                               |                                          |
| 380 | ledger sends 2 `row`, one each 10 ms; from 390 the 2 cache rows get a new expiry     | **cache-filled** (first)                 |
| 485 | ledger 500.00 → 380.00                                                               | **posted**                               |
| 495 | payments sends `del`, then `paid`                                                    | **paid**                                 |
| 505 | row `wallet-a` `none`; app gets `paid`, chip `done`                                  | **key-deleted**, **paid-shown**          |

The customer pays at the same time in the two runs. With one expiry time the payment is `unknown`.
With the two fixes it is `done`.

## The gateway

The parameter `gateway` puts an API gateway before the payments service. It is `none` by default.
With a gateway, the run has no looks, no rent, no herd, no balance cache and no standing order.
The parameters `variant`, `herd`, `rent` and `cache-start` have no effect.

| Actor      | Kind      | Role                                                                     |
| ---------- | --------- | ------------------------------------------------------------------------ |
| `app`      | `client`  | Mobile app of the customer                                               |
| `gateway`  | `service` | API gateway. Its chip counts the stopped copies, after each reply        |
| `keys`     | `store`   | Key cache, table `keys`: `value`. Its chip is `restarted` after a loss   |
| `payments` | `service` | Payments service. Its chip counts the requests that reached it           |
| `ledger`   | `store`   | Wallet ledger: table `wallets`, and table `postings`: `status`, `amount` |

Edges: `app-to-gateway` (`pay`), `gateway-to-app` (`conflict`, `paid`, `no`), `gateway-to-keys`
(`set-if-absent`, `set`), `gateway-to-payments` (`pay`), `payments-to-gateway` (`paid`, `no`),
`payments-to-ledger` (`debit`), `ledger-to-payments` (`ok`, `exists`, `no`). There is no edge from
the app to the service. The run does not show the reply of the key cache. It takes 10 ms.

`set-if-absent` is one step of the cache: it checks the key and writes it. So two copies cannot
both find the key absent. Then the gateway does one of these:

| The cache has         | Gateway                                                        |
| --------------------- | -------------------------------------------------------------- |
| No key                | The key gets the value `in progress`. The payment goes on      |
| `in progress`         | It refuses the copy: `conflict` (HTTP 409)                     |
| `200 paid`            | It gives the stored reply. `200 refused` is the same           |
| No key again (a loss) | As with no key: the payment goes on, and the ledger decides it |

- **`key-cache`**: the ledger keeps the key as the unique reference of the posting. It answers a
  second debit with `exists` and the first result.
- **`key-cache-only`**: the ledger has no unique reference. After the cache loses the key, the
  customer pays two times, and `posted-once` is violated. No lesson plays it. A test does.

### `gateway-key-cache`

| ms            | Event                                                                                   | Marker             |
| ------------- | --------------------------------------------------------------------------------------- | ------------------ |
| 0             | app sends `pay` 120.00 with the key `k-41`; chip `waiting`                              | **key-sent**       |
| 10            | gateway sends `set-if-absent`; 20 key row `in progress`                                 |                    |
| 30            | gateway sends `pay`; 40 payments sends `debit`, chip `requests-1`                       |                    |
| 60            | app sends the same `pay`; 70 `set-if-absent`: the key is there                          | **copy-sent**      |
| 90            | gateway sends `conflict`; 100 the app has it, and the gateway chip is `stopped-1`       |                    |
| 200           | ledger 500.00 → 380.00, and the row `k-41`: `posted`, amount 120.00                     | **key-posted**     |
| 220           | gateway sends `set`, then `paid`; 230 key row `200 paid`, app chip `done`               | **reply-stored**   |
| 270, 290, 310 | app sends 3 copies. Each one gets `paid` from the stored reply. Chip `stopped-4` at 350 | **copies-sent**    |
| 380           | the key cache restarts: key row `none`, and chip `restarted` to the end                 | **key-lost**       |
| 410           | app sends the last copy; 430 key row `in progress`; 440 gateway sends `pay`             |                    |
| 450           | payments sends `debit`, chip `requests-2`                                               |                    |
| 610           | the ledger has the reference: it sends `exists`. The balance stays 380.00               | **second-refused** |
| 630           | gateway sends `set`, then `paid`; 640 key row `200 paid`, and the app gets the reply    |                    |

6 requests come. 2 reach the service, and 1 is posted.

Limits of these runs:

- A key has no expiry time. A real key must expire later than the last retry of the app. If the
  service fails while the key is `in progress`, the expiry time also makes a new try possible.
- No request has the same key with a different amount. The gateway must refuse it (lesson B1).
- With no reply from the key cache, the gateway does nothing, and the app is `unknown`. A real
  gateway can send the payment on, because the ledger decides.
- The gateway also stores a refusal of the ledger. A real design can let a new try go on.

### Steps of 15 messages or fewer

`herd-same-expiry`: from `keys-expired` 9 messages, from `herd-pay` 6. `herd-spread-expiry`: from
`one-fill` 6, from `herd-pay` 7. `gateway-key-cache`: 4, 3, 4, 9 and 8.

### Marker names

A marker opens one step only, and compare mode plays one run through all the steps. So the good
day and the herds have names of their own for the payment, the posting and the last look: `day-pay`, `day-posted`
and `day-look` with no rent, and `herd-pay` in a herd. The runs with the rent have `pay-sent`,
`posted` and `last-look`.

## Run values

A money run value reads `amount` from the first event with a marker.

| Marker                                       | `amount` in `cache-quiet` / `cache-debit-old` / `ledger-debit-old` |
| -------------------------------------------- | ------------------------------------------------------------------ |
| `balance-first`                              | 500.00 / none / none                                               |
| `balance-cached`                             | none / 500.00 / 500.00                                             |
| `balance-after`                              | 380.00 / -70.00 / 50.00                                            |
| `pay-sent` or `day-pay`, `paid` or `refused` | 120.00                                                             |
| `rent-sent`                                  | none / 450.00 / 450.00                                             |
| `ledger-refused`                             | none / none / 50.00                                                |
| `old-served` (`herd-spread-expiry`)          | 500.00                                                             |

## Age of a balance

The age starts when the cache gets the balance. It ends at the event of the `bal`. A `balance`
screen names the first marker in `as_of` (P1-144).

| Screen shows                                   | Run value marker | `as_of` marker  | Age    |
| ---------------------------------------------- | ---------------- | --------------- | ------ |
| 500.00 after the rent, `ledger-debit-old`      | `balance-cached` | `cache-filled`  | 300 ms |
| Last balance, `ledger-debit-old`               | `balance-after`  | `balance-after` | now    |
| Old value of the hot key, `herd-spread-expiry` | `old-served`     | `herd-ready`    | 200 ms |

The screens of `cache-check` show no age: give them no `as_of`.

**Counts of a herd.** Do not write them as numbers for `herd-spread-expiry`. The strip of
`ledger-reads-bounded` shows the count of the run. A run value cannot hold a count.

## Limits

- A look needs the cache: with no answer from it, the service reads no balance. A payment in
  `ledger-check` does not need the cache.
- The service answers a payment and does not wait for the delete. A lost `del` leaves an old
  balance in the cache.
- One payments service knows that a fill is in work. A real system puts this mark in the cache,
  with a time limit.
- A fill that reads the ledger before a debit can write its old value after the delete.
- No message is sent again. A lost message leaves the app `unknown` after `answer-limit`.
- With some seeds, more than 4 keys are due at one time. Then the invariant breaks in
  `herd-spread-expiry` (about 2 seeds in 10,000). A random part makes a herd rare, not impossible.
