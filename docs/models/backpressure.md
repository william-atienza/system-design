# Backpressure and load shedding model (E3)

Model id: `backpressure`. Source: `crates/sim-models/src/backpressure.rs` (P1-101, slice E3).

Bundle: `module-e`. The module documentation has the actors, edges, parameters and rules.

Too many requests arrive for a slow ledger. The model shows a line with no limit and a line with a limit. It also shows a sender that waits for room.

**Review state:** the SME has not reviewed this page.

## The six runs

Each run has the seed 42. The fault `ledger-slow` is `dependency-slow` on `ledger`, with `at` 0 ms, `for` 2,000 ms and `by` 60 ms. With it, the ledger answers in 100 ms. With no fault, it answers in 40 ms.

The loads are small: lesson E3 plays all six runs, and its full play must take 90 s or less (batch 28). The defaults of the model are larger: 9 payments, and our customer is payment 5.

| Run                    | Set                                                               | Fault         |
| ---------------------- | ----------------------------------------------------------------- | ------------- |
| `quiet`                | `design` `no-limit`, `payments` 2, `ours` 2, `gap` 60 ms          | None          |
| `no-limit-slow-ledger` | `design` `no-limit`, `payments` 6                                 | `ledger-slow` |
| `shed-slow-ledger`     | `payments` 6                                                      | `ledger-slow` |
| `shed-reads-first`     | `payments` 1, `reads` 3, `ours` 1, `look-after` 0                 | `ledger-slow` |
| `shed-payments-first`  | `design` `shed-payments-first`, `payments` 1, `reads` 3, `ours` 1 | `ledger-slow` |
| `job-backpressure`     | `design` `backpressure`, `payments` 0, `jobs` 4                   | `ledger-slow` |

`shed-reads-first` is the problem: the reads come first and fill the line. `shed-payments-first` is the fix "payments first". With `look-after` 0, our customer does not read the balance at the end.

## What each run gives

The wallet of our customer starts at 500.00 EUR. Each payment is 120.00 EUR.

| Run                    | Largest line | Refused            | Late payments      | App of our customer | Balance it reads        | Last event |
| ---------------------- | -----------: | ------------------ | ------------------ | ------------------- | ----------------------- | ---------: |
| `quiet`                |            0 | None               | None               | `done`              | 380.00 EUR              |     195 ms |
| `no-limit-slow-ledger` |            5 | None               | `pay-4` to `pay-6` | `unknown`           | 380.00 EUR              |     855 ms |
| `shed-slow-ledger`     |            2 | `pay-4` to `pay-6` | None               | `rejected`          | 500.00 EUR              |     455 ms |
| `shed-reads-first`     |            2 | `pay-1`            | None               | `rejected`          | It does not read        |     310 ms |
| `shed-payments-first`  |            0 | None               | None               | `done`              | 380.00 EUR, with an age |     191 ms |
| `job-backpressure`     |            2 | None               | None               | Not in the run      | Not in the run          |     410 ms |

The play time on screen comes from the lesson, not from these times.

- **`quiet`:** 2 payments. No request waits. Our customer is payment 2 and has `done` 50 ms after the send. The ledger answers each call in 40 ms.
- **`no-limit-slow-ledger`:** 6 payments in 60 ms. The line grows to 5. `pay-1` to `pay-3` have their answers in time. Our customer sends `pay-5` at 48 ms. The app stops waiting at 348 ms and sends it again with the same key. The ledger posts `pay-5` at 425 ms, one time. The app stops waiting for the second send at 648 ms. **4 answers** come after the time limit. They are for the 3 late payments and for the second send. **1 call** repeats work: the ledger had posted `pay-5`. The app then reads the balance: 380.00 EUR. The `merchant` account has 720.00 EUR.
- **`shed-slow-ledger`:** `pay-1` to `pay-3` are accepted. Their answers reach the app after 110, 198 and 286 ms. The service refuses `pay-4` to `pay-6`, and each refusal reaches the app in 10 ms. Our customer is `pay-5`: refused, and no money moves. The `merchant` account has 360.00 EUR.
- **`shed-reads-first`:** `read-1` to `read-3` take the ledger and the line. The service refuses `pay-1`, the payment of our customer. Then the 3 reads get 500.00 EUR.
- **`shed-payments-first`:** the 3 reads get the kept value, 500.00 EUR, at once. `pay-1`, the payment of our customer, is accepted and has `done` after 110 ms. The last read also gets the kept value, 380.00 EUR, which the service has from the answer to `pay-1`.
- **`job-backpressure`:** the job sends `job-1` to `job-3`, then `job-4` when the first answer comes. Nothing is refused. The 4 answers are there at 410 ms. With no room rule (`shed` with 9 postings), the service refuses 6 of them.

With 5 payments in `no-limit-slow-ledger`, the second send of our customer has its answer before its time limit, and the app shows `done`. So the run has 6.

## Actors and groups

- A run has only the senders that send. The app is not in `job-backpressure`, and the payroll job is only in that run.
- The opening balance of our customer is a posting. The opening balances of the other customers are not in the run. So the account `others` shows only what the run changes.
- The events of one moment at one actor are one `concurrent` group, and the player starts them together (MOT-5). Examples are an arrival with its new line, and a call with its two entries and its answer.

## Markers

A lesson step binds to these names. `backpressure::MARKERS` lists them. A run records each marker at most one time.

| Marker              | It is on                                                            | Runs that have it                            |
| ------------------- | ------------------------------------------------------------------- | -------------------------------------------- |
| `start`             | the first send that is not of our customer                          | all                                          |
| `our-sent`          | the app changes to `waiting`, as the payment of our customer leaves | all but the job                              |
| `first-answered`    | the first answer leaves for another customer or the job             | all but `shed-payments-first`                |
| `waits`             | the first request that waits in line                                | all but `quiet` and `shed-payments-first`    |
| `line-full`         | the line reaches `line-limit`                                       | `shed-slow-ledger`, `shed-reads-first`, job  |
| `refused`           | a marker on the payments service: the first refusal                 | `shed-slow-ledger`, `shed-reads-first`       |
| `read-refused`      | the first refusal of a read                                         | none of the six: it needs 4 reads or more    |
| `payment-refused`   | the first refusal of a payment of another customer                  | `shed-slow-ledger`                           |
| `our-refused`       | the refusal leaves for our customer                                 | `shed-slow-ledger`, `shed-reads-first`       |
| `our-refused-shown` | the app of our customer changes to `rejected`                       | `shed-slow-ledger`, `shed-reads-first`       |
| `old-served`        | the first kept value leaves for a read                              | `shed-payments-first`                        |
| `our-debit`         | the debit of the payment of our customer leaves                     | `quiet`, `no-limit-*`, `shed-payments-first` |
| `our-posted`        | the first entry of the payment of our customer                      | `quiet`, `no-limit-*`, `shed-payments-first` |
| `our-answered`      | the first `done` leaves for our customer                            | `quiet`, `no-limit-*`, `shed-payments-first` |
| `our-done`          | the app of our customer changes to `done`                           | `quiet`, `shed-payments-first`               |
| `our-timeout`       | the app stops waiting the first time                                | `no-limit-slow-ledger`                       |
| `sent-again`        | the second send leaves                                              | `no-limit-slow-ledger`                       |
| `gave-up`           | the app stops waiting for the second send                           | `no-limit-slow-ledger`                       |
| `late-answer`       | a marker on the app: the first answer after the time limit          | `no-limit-slow-ledger`                       |
| `repeated-work`     | a marker on the ledger: a call for a posted payment                 | `no-limit-slow-ledger`                       |
| `job-waits`         | the last posting that the job sends before it waits                 | job                                          |
| `job-next`          | a marker on the job: an answer gives room for one more              | job                                          |
| `job-done`          | the job has each answer                                             | job                                          |
| `look-sent`         | our customer reads the balance                                      | all but the job and `shed-reads-first`       |
| `balance-shown`     | the balance leaves for the app                                      | all but the job and `shed-reads-first`       |

## Invariants

- `refused-moves-nothing`: "A refused request moves no money". No run breaks it.
- `answer-in-time`: "Each accepted payment has its answer in its time limit". Only `no-limit-slow-ledger` breaks it.
- `line-bounded`: "The line has 2 requests or fewer". It measures the requests above the limit. Only `no-limit-slow-ledger` breaks it: 3 requests above 2.

Only `pay` has a time limit. A read and a posting of the job have none.

## The refusal on the wire

The message `try-later` is an HTTP response: the status `503`, the header `Retry-After: 1` (seconds) and the body field `reference`.

## The model is simplified

- The service has one call to the ledger at a time.
- Only the app of our customer sends again. The other late customers would do it too, and the line would be longer.
- No refused sender sends again in a run. The model keeps a refusal: a payment that it refused is refused again, also after the wait time. Many real services do the work at a later send with the same key. So no card says what a second send with the same key gives after a refusal.
- The balances of the other customers are one account, `others`. A read of another customer shows the opening balance.
- "Payments first" is here a rule for reads only: a read takes no place in the line. It is a business decision.
- Time is short: the run shows a burst of one second.
- There is one currency and no fee.
