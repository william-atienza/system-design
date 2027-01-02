# Backpressure and load shedding model (E3)

Model id: `backpressure`. Source: `crates/sim-models/src/backpressure.rs` (P1-101, slice E3).

Bundle: `module-e`. The module documentation has the actors, edges, parameters and rules.

Too many requests arrive for a slow ledger. The model shows a line with no limit and a line with a limit. It also shows a sender that waits for room.

**Review state:** the SME has not reviewed this page.

## The six runs

Each run has the seed 42. The fault `ledger-slow` is `dependency-slow` on `ledger`, with `at` 0 ms, `for` 2,000 ms and `by` 60 ms. With it, the ledger answers in 100 ms. With no fault, it answers in 40 ms.

| Run                    | Set                                                        | Fault         |
| ---------------------- | ---------------------------------------------------------- | ------------- |
| `quiet`                | `payments` 6, `gap` 35 ms                                  | None          |
| `no-limit-slow-ledger` | `design` `no-limit`                                        | `ledger-slow` |
| `shed-slow-ledger`     | None: the defaults                                         | `ledger-slow` |
| `shed-reads-first`     | `payments` 3, `reads` 6, `ours` 1                          | `ledger-slow` |
| `shed-payments-first`  | `design` `shed-payments-first`, and the three values above | `ledger-slow` |
| `job-backpressure`     | `design` `backpressure`, `payments` 0, `jobs` 9            | `ledger-slow` |

`shed-reads-first` is the problem: the reads come first and fill the line. `shed-payments-first` is the fix "payments first".

## What each run gives

The wallet of our customer starts at 500.00 EUR. Each payment is 120.00 EUR.

| Run                    | Largest line | Refused                                  | Late payments      | App of our customer | Balance it reads        | Last event |
| ---------------------- | -----------: | ---------------------------------------- | ------------------ | ------------------- | ----------------------- | ---------: |
| `quiet`                |            1 | None                                     | None               | `done`              | 380.00 EUR              |     335 ms |
| `no-limit-slow-ledger` |            8 | None                                     | `pay-4` to `pay-9` | `unknown`           | 380.00 EUR              |   1,155 ms |
| `shed-slow-ledger`     |            2 | `pay-4` to `pay-9`                       | None               | `rejected`          | 500.00 EUR              |     455 ms |
| `shed-reads-first`     |            2 | `read-4` to `read-6`, and all 3 payments | None               | `rejected`          | 500.00 EUR              |     460 ms |
| `shed-payments-first`  |            2 | None                                     | None               | `done`              | 380.00 EUR, with an age |     427 ms |
| `job-backpressure`     |            2 | None                                     | None               | Not in the run      | Not in the run          |     910 ms |

The play time on screen comes from the lesson, not from these times.

- **`quiet`:** 6 payments. Our customer is payment 5 and has `done` 70 ms after the send. The ledger answers each call in 40 ms.
- **`no-limit-slow-ledger`:** 9 payments in 96 ms. The line grows to 8. `pay-1` to `pay-3` have their answers in time. Our customer sends `pay-5` at 48 ms. The app stops waiting at 348 ms and sends it again with the same key. The ledger posts `pay-5` at 425 ms, one time. The app stops waiting for the second send at 648 ms. **7 answers** come after the time limit. They are for the 6 late payments and for the second send. **1 call** repeats work: the ledger had posted `pay-5`. The app then reads the balance: 380.00 EUR. The `merchant` account has 1,080.00 EUR.
- **`shed-slow-ledger`:** `pay-1` to `pay-3` are accepted. Their answers reach the app after 110, 198 and 286 ms. The service refuses `pay-4` to `pay-9`, and each refusal reaches the app in 10 ms. Our customer is refused, and no money moves. The `merchant` account has 360.00 EUR.
- **`shed-reads-first`:** `read-1` to `read-3` take the ledger and the line. The service refuses `read-4` to `read-6` and then all 3 payments.
- **`shed-payments-first`:** the 6 reads get the kept value, 500.00 EUR, at once. All 3 payments are accepted, after 110, 198 and 286 ms. Our customer is `pay-1`. The last read also gets the kept value, 380.00 EUR, which the service has from the answer to `pay-1`.
- **`job-backpressure`:** the job sends `job-1` to `job-3`, then one posting for each answer. Nothing is refused. The 9 answers are there at 910 ms. With no room rule (`shed` with 9 postings), the service refuses 6 of them.

## Markers

A lesson step binds to these names. `backpressure::MARKERS` lists them. A run records each marker at most one time.

| Marker              | It is on                                                   | Runs that have it                            |
| ------------------- | ---------------------------------------------------------- | -------------------------------------------- |
| `start`             | the first send that is not of our customer                 | all                                          |
| `our-sent`          | the payment of our customer leaves the app                 | all but the job                              |
| `waits`             | the first request that waits in line                       | all                                          |
| `line-full`         | the line reaches `line-limit`                              | `shed-*`, job                                |
| `refused`           | a marker on the payments service: the first refusal        | `shed-slow-ledger`, `shed-reads-first`       |
| `read-refused`      | the first refusal of a read                                | `shed-reads-first`                           |
| `payment-refused`   | the first refusal of a payment of another customer         | `shed-slow-ledger`, `shed-reads-first`       |
| `our-refused`       | the refusal leaves for our customer                        | `shed-slow-ledger`, `shed-reads-first`       |
| `our-refused-shown` | the app of our customer changes to `rejected`              | `shed-slow-ledger`, `shed-reads-first`       |
| `old-served`        | the first kept value leaves for a read                     | `shed-payments-first`                        |
| `our-posted`        | the first entry of the payment of our customer             | `quiet`, `no-limit-*`, `shed-payments-first` |
| `our-answered`      | the first `done` leaves for our customer                   | `quiet`, `no-limit-*`, `shed-payments-first` |
| `our-done`          | the app of our customer changes to `done`                  | `quiet`, `shed-payments-first`               |
| `our-timeout`       | the app stops waiting the first time                       | `no-limit-slow-ledger`                       |
| `sent-again`        | the second send leaves                                     | `no-limit-slow-ledger`                       |
| `gave-up`           | the app stops waiting for the second send                  | `no-limit-slow-ledger`                       |
| `late-answer`       | a marker on the app: the first answer after the time limit | `no-limit-slow-ledger`                       |
| `repeated-work`     | a marker on the ledger: a call for a posted payment        | `no-limit-slow-ledger`                       |
| `job-waits`         | the last posting that the job sends before it waits        | job                                          |
| `job-next`          | a marker on the job: an answer gives room for one more     | job                                          |
| `job-done`          | the job has each answer                                    | job                                          |
| `look-sent`         | our customer reads the balance                             | all but the job                              |
| `balance-shown`     | the balance leaves for the app                             | all but the job                              |

## Invariants

- `refused-moves-nothing`: "A refused request moves no money". No run breaks it.
- `answer-in-time`: "Each accepted payment has its answer in its time limit". Only `no-limit-slow-ledger` breaks it.
- `line-bounded`: "The line has 2 requests or fewer". Only `no-limit-slow-ledger` breaks it.

Only `pay` has a time limit. A read and a posting of the job have none.

## The refusal on the wire

The message `try-later` is an HTTP response: the status `503`, the header `Retry-After: 1` (seconds) and the body field `reference`.

## The model is simplified

- The service has one call to the ledger at a time.
- Only the app of our customer sends again. The other late customers would do it too, and the line would be longer.
- No refused sender sends again in a run.
- The balances of the other customers are one account, `others`. A read of another customer shows the opening balance.
- "Payments first" is here a rule for reads only: a read takes no place in the line. It is a business decision.
- Time is short: the run shows a burst of one second.
- There is one currency and no fee.
