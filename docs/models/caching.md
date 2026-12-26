# Model `balance-caching` (P1-38, lesson C4)

Source: `crates/sim-models/src/caching.rs` (bundle `module-c`). The module documentation has all
parameters, faults and rules.

## Actors, edges and tables

| Actor             | Kind      | Role                                                           |
| ----------------- | --------- | -------------------------------------------------------------- |
| `app`             | `client`  | Mobile app. In a herd it stands for many customers             |
| `payments`        | `service` | Payments service                                               |
| `cache`           | `store`   | Balance cache, table `balances`: `status`, `balance`, `expiry` |
| `ledger`          | `store`   | Wallet ledger, table `wallets`: `balance`                      |
| `standing-orders` | `service` | The job that posts the rent. It does not know the cache        |

Edges: `app-to-payments` (`read`, `pay`), `payments-to-app` (`bal`, `paid`, `no`),
`payments-to-cache` (`get`, `set`, `del`), `cache-to-payments` (`hit`, `miss`, `old`, `stored`,
`deleted`), `payments-to-ledger` (`load`, `debit`), `ledger-to-payments` (`row`, `ok`, `no`),
`orders-to-ledger` (`post`), `ledger-to-orders` (`taken`, or `not-taken` if the balance is too low).

Row status in the cache: `cached`, `expired`, `deleted`. A table shows `wallet-a` to `wallet-d`.
`expiry` is a time of the run in milliseconds.

## Invariants

| Id                     | Name on the screen                           | Measured                                |
| ---------------------- | -------------------------------------------- | --------------------------------------- |
| `no-cached-decision`   | No debit decision uses a cached balance      | decisions from a cached balance         |
| `balance-not-negative` | The balance is never below 0.00 EUR          | ledger balance of `wallet-a`            |
| `ledger-reads-bounded` | The ledger gets 4 reads or fewer at one time | reads at the ledger, in work or in line |

## Runs

| Run                  | Parameters (other values are defaults)       | Seed | Ends at |
| -------------------- | -------------------------------------------- | ---- | ------- |
| `cache-quiet`        | `variant = "cache-check"`, `rent` = 0.00 EUR | any  | 820 ms  |
| `cache-debit-old`    | `variant = "cache-check"`                    | any  | 820 ms  |
| `ledger-debit-old`   | none                                         | any  | 780 ms  |
| `herd-same-expiry`   | `herd = "same-expiry"`                       | any  | 510 ms  |
| `herd-spread-expiry` | `herd = "spread-expiry"`                     | 9    | 340 ms  |

The times are the times of the last message. Timers that do nothing can fire later.
No run needs a fault: the design causes each failure. Compare mode: `cache-debit-old` and
`ledger-debit-old` have the same times until the payment reaches the service (440 ms).

Each line below is: time, event, **marker**.

### `cache-quiet` (good day)

| ms  | Event                                                                               | Marker                                      |
| --- | ----------------------------------------------------------------------------------- | ------------------------------------------- |
| 0   | app sends `read`                                                                    | **start**                                   |
| 20  | payments asks the cache; 40 the cache says `miss`; 60 payments sends `load`         |                                             |
| 140 | ledger sends `row` 500.00                                                           |                                             |
| 160 | payments sends `set`, then `bal` 500.00 to the app                                  | **balance-first** (send)                    |
| 180 | app gets the balance; cache row `cached` 500.00                                     | **first-shown** (receive), **cache-filled** |
| 420 | app sends `pay` 120.00; chip `waiting`                                              | **pay-sent**                                |
| 460 | cache sends `hit` 500.00                                                            |                                             |
| 480 | payments decides from the cache and sends `debit`. `no-cached-decision` is violated | **cache-used**                              |
| 560 | ledger balance 500.00 → 380.00                                                      | **posted**                                  |
| 580 | payments sends `del`, then `paid` 120.00. It does not wait for the cache            | **paid** (send)                             |
| 600 | cache row `deleted`; app gets `paid`, chip `done`                                   | **key-deleted**, **paid-shown**             |
| 640 | app sends `read`; `miss`, `load`, `row` 380.00                                      |                                             |
| 800 | payments sends `set`, then `bal` 380.00                                             | **balance-after** (send)                    |
| 820 | app gets it; cache row `cached` 380.00                                              | **after-shown** (receive)                   |

### `cache-debit-old` (failure MF-31)

As `cache-quiet` to 180 ms. Then:

| ms  | Event                                                                      | Marker                          |
| --- | -------------------------------------------------------------------------- | ------------------------------- |
| 200 | standing-orders sends `post` 450.00                                        | **rent-sent**                   |
| 280 | ledger 500.00 → 50.00. The cache does not change                           | **rent-posted**                 |
| 300 | app sends `read`; cache sends `hit` 500.00                                 |                                 |
| 360 | payments sends `bal` 500.00                                                | **balance-cached** (send)       |
| 380 | app gets the old balance                                                   | **cached-shown** (receive)      |
| 420 | app sends `pay` 120.00                                                     | **pay-sent**                    |
| 480 | payments decides from the cached 500.00, sends `debit`. Invariant violated | **cache-used**                  |
| 560 | ledger 50.00 → -70.00. `balance-not-negative` is violated                  | **posted**, then **overdrawn**  |
| 580 | payments sends `del`, then `paid` 120.00                                   | **paid**                        |
| 600 | row `deleted`; chip `done`                                                 | **key-deleted**, **paid-shown** |
| 800 | payments sends `bal` -70.00                                                | **balance-after**               |
| 820 | app gets it                                                                | **after-shown**                 |

### `ledger-debit-old` (fix)

As `cache-debit-old` to 420 ms. The phone shows the `bal` of 360 ms with its age, 200 ms (see
"Age of a balance"). Then:

| ms  | Event                                                                  | Marker                             |
| --- | ---------------------------------------------------------------------- | ---------------------------------- |
| 440 | payments sends `debit` 120.00 to the ledger. It does not ask the cache |                                    |
| 520 | ledger sends `no` with 50.00. Nothing is posted                        | **ledger-refused** (send)          |
| 540 | payments sends `del`, then `no` 120.00 to the app                      | **refused** (send)                 |
| 560 | row `deleted`; chip `failed`                                           | **key-deleted**, **refused-shown** |
| 600 | app sends `read`; `miss`, `load`, `row` 50.00                          |                                    |
| 760 | payments sends `bal` 50.00                                             | **balance-after**                  |
| 780 | app gets it                                                            | **after-shown**                    |

### `herd-same-expiry` (the thundering herd)

The design is `ledger-check`. No rent and no look. Each of 12 wallets has 500.00 in the cache,
with expiry at 150 ms. The ledger works on 4 requests at one time, 60 ms each.

| ms  | Event                                                                             | Marker                                            |
| --- | --------------------------------------------------------------------------------- | ------------------------------------------------- |
| 0   | 4 rows in each table                                                              | **herd-ready**                                    |
| 150 | app sends 12 `read` (`read-1` to `read-12`)                                       | **herd-sent** (first)                             |
| 190 | cache: each value is expired, 12 `miss`; 4 rows show `expired`                    | **key-expired** (first)                           |
| 200 | app sends `pay` 120.00                                                            | **pay-sent**                                      |
| 210 | payments sends 12 `load`                                                          |                                                   |
| 220 | payments sends `debit`                                                            |                                                   |
| 230 | the reads arrive; the count goes 1 to 12. `ledger-reads-bounded` is violated at 5 | **ledger-read** (first), **herd-at-ledger** (5th) |
| 240 | the debit waits in line                                                           | **pay-waits**                                     |
| 290 | rows `read-1` to `read-4`; 310 `set` and `bal` for each                           |                                                   |
| 350 | rows `read-5` to `read-8`                                                         |                                                   |
| 410 | rows `read-9` to `read-12`; the debit starts                                      |                                                   |
| 470 | ledger 500.00 → 380.00                                                            | **posted**                                        |
| 480 | the app has no answer in 280 ms; chip `unknown`                                   | **answer-late**                                   |
| 490 | payments sends `del`, then `paid`                                                 | **paid**                                          |
| 510 | row `wallet-a` `deleted`; `paid` arrives. The app does not change                 | **key-deleted**, **paid-shown**                   |

### `herd-spread-expiry` (the two fixes), seed 9

Each expiry time has a random part of up to 1,000 ms. The first key, `wallet-a`, is hot: its part
is 0, and 3 more reads ask for it (`read-13` to `read-15`).

| ms  | Event                                                                                     | Marker                                      |
| --- | ----------------------------------------------------------------------------------------- | ------------------------------------------- |
| 0   | 4 rows in each table, with different expiry times                                         | **herd-ready**                              |
| 150 | app sends 15 `read`                                                                       | **herd-sent**                               |
| 190 | cache: `old` for `read-1`, `read-2` (`wallet-b`) and `read-13` to `read-15`; `hit` for 10 | **key-expired**                             |
| 200 | app sends `pay`                                                                           | **pay-sent**                                |
| 210 | payments marks `wallet-a` as filling; 2 `load` (`read-1`, `read-2`)                       | **one-fill**                                |
| 210 | 10 `bal` from hits and 3 `bal` with the old value of `wallet-a`, each with the old value  | **old-served** (first old value, `read-13`) |
| 230 | 2 reads at the ledger. The invariant holds                                                | **ledger-read**                             |
| 290 | rows `read-1`, `read-2`                                                                   |                                             |
| 300 | ledger 500.00 → 380.00                                                                    | **posted**                                  |
| 320 | payments sends `del`, then `paid`                                                         | **paid**                                    |
| 330 | cache rows `wallet-a`, `wallet-b` `cached`                                                | **cache-filled**                            |
| 340 | row `wallet-a` `deleted`; app gets `paid`, chip `done`                                    | **key-deleted**, **paid-shown**             |

## Run values

A money run value reads `amount` from the first event with a marker.

| Marker                              | `amount` in `cache-quiet` / `cache-debit-old` / `ledger-debit-old` |
| ----------------------------------- | ------------------------------------------------------------------ |
| `balance-first`                     | 500.00 / 500.00 / 500.00                                           |
| `balance-cached`                    | none / 500.00 / 500.00                                             |
| `balance-after`                     | 380.00 / -70.00 / 50.00                                            |
| `pay-sent`, `paid` or `refused`     | 120.00                                                             |
| `rent-sent`                         | none / 450.00 / 450.00                                             |
| `ledger-refused`                    | none / none / 50.00                                                |
| `old-served` (`herd-spread-expiry`) | 500.00                                                             |

## Age of a balance

The age starts when the service reads the balance from the ledger. It ends at the event of the
`bal`. A `balance` screen names the first marker in `as_of` (P1-144).

| Screen shows                                   | Run value marker | `as_of` marker  | Age    |
| ---------------------------------------------- | ---------------- | --------------- | ------ |
| First balance, each run                        | `balance-first`  | `balance-first` | now    |
| 500.00 after the rent, `ledger-debit-old`      | `balance-cached` | `balance-first` | 200 ms |
| Last balance                                   | `balance-after`  | `balance-after` | now    |
| Old value of the hot key, `herd-spread-expiry` | `old-served`     | `herd-ready`    | 210 ms |

The screens of `cache-check` show no age: give them no `as_of`.

**Counts of a herd.** Do not write them as numbers for `herd-spread-expiry`. The strip of
`ledger-reads-bounded` shows the count of the run. A run value cannot hold a count.

## Limits

- A look needs the cache: with no answer from it, the service reads no balance. A payment in
  `ledger-check` does not need the cache.
- The service answers a payment and does not wait for the delete. A lost `del` leaves an old
  balance in the cache.
- One payments service holds the single fill. A real system puts it in the cache, with a time limit.
- A fill that reads the ledger before a debit can write its old value after the delete.
- No message is sent again. A lost message leaves the app `unknown` after `answer-limit`.
- With some seeds, more than 4 keys are due at one time. Then the invariant breaks in
  `herd-spread-expiry` (about 7 seeds in 10,000). A random part makes a herd rare, not impossible.
