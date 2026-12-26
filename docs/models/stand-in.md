# Stand-in processing model (E5)

Model id: `stand-in`. Source: `crates/sim-models/src/stand_in.rs` (P1-101, slice E5). Bundle: `module-e`. The module documentation has the edges and the full rules.

Core banking is down, and cards still pay. The model shows three answers: refuse each payment, approve each payment, or approve within an agreed limit.

**Review state:** the SME has not reviewed this page.

## The model is simplified

- It shows card payments only. An instant credit transfer needs its own, stricter rules. The bank cannot take it back if the bank of the payee refuses.
- A stand-in approval binds the bank. Core posts it at the replay, also when the balance is too low. The model has no "refuse at the replay".
- The account is a debit account with no overdraft, in one currency. The other accounts are one number, `others-used`.
- The limits are amounts only. Real rules also look at the card, the merchant and the number of payments. Each class of payment can have its own limit.
- There is no fraud check and no sanctions check. If a bank skips a check, it must record this.
- The used amounts do not go down. A bank sets them back to zero for each new period. A run shows one period.
- There is one region, so there is one count for each limit.
- The stand-in service writes the limits and then the log, in place. There is no message to a store.
- The two stores do not fail with core. No run stops a store.
- A message is lost only when it arrives at an actor that is down.
- One timeout opens the breaker. In lesson E1, the default is two.
- A `ping` finds the return of core. In lesson E1, a payment does this. Here, core must not get a payment before it has the approvals.
- In `stand-in-replay-first`, a live payment waits for the end of the replay: 300 ms in the run. A card terminal does not wait that long. In practice, the stand-in service continues to decide until the replay ends, with what is left of the limit.
- The model has no hold: core posts the full amount in one step. Lesson B5 shows the hold between an approval and its posting.
- Time is short: 1,500 ms show an outage of about 30 minutes.

## Designs

| `design`                | A payment that core cannot decide | When core is back                        |
| ----------------------- | --------------------------------- | ---------------------------------------- |
| `no-stand-in`           | The payments service refuses it   | The payments service calls core at once  |
| `stand-in-live-first`   | The stand-in service decides      | Live payments can come before the replay |
| `stand-in-replay-first` | The stand-in service decides      | Live payments wait for the replay to end |

There is no design with the name "approve all". It is `no-stand-in` with the fault `fail-open`: the rule "refuse" fails open. The payments service keeps its approvals only in its memory. If it stops, they are lost. The model does not show this.

The stand-in service approves a payment only if two rules are true. The used amount of the account is not more than `account-limit`. The used amount of all accounts is not more than `total-limit`. It does not know the balance. So the largest loss for one account is `account-limit`, for each period. A fault that continues into a second period can cost two limits.

## Parameters

| Name            | Default                 | Values                                                        |
| --------------- | ----------------------- | ------------------------------------------------------------- |
| `design`        | `stand-in-replay-first` | `no-stand-in`, `stand-in-live-first`, `stand-in-replay-first` |
| `opening`       | 200.00 EUR              | 0 to 10^12 minor units, in EUR, PHP, JPY or KWD               |
| `payment-1`     | 120.00 EUR              | 0 to 10^12 minor units. Zero is no payment                    |
| `payment-2`     | 120.00 EUR              | The same                                                      |
| `payment-3`     | 40.00 EUR               | The same                                                      |
| `payment-4`     | 30.00 EUR               | The same                                                      |
| `live`          | 0.00 EUR                | The same. The payment that comes when core is back            |
| `account-limit` | 150.00 EUR              | 0 to 10^12 minor units                                        |
| `total-limit`   | 1,000.00 EUR            | 0 to 10^12 minor units                                        |
| `others-used`   | 0.00 EUR                | 0 to 10^12 minor units. What the other accounts use           |
| `first-at`      | 100 ms                  | 1 to 60,000. From the start to the first payment              |
| `gap`           | 250 ms                  | 1 to 60,000. Between two payments                             |
| `live-at`       | 1,800 ms                | 1 to 60,000. From the start to the live payment               |
| `call-timeout`  | 100 ms                  | 1 to 60,000. Never less than two times `latency` and 1 ms     |
| `open-for`      | 700 ms                  | 1 to 60,000. How long the breaker stays open                  |
| `replay-after`  | 200 ms                  | 1 to 60,000. From the message `replay` to the first entry     |
| `latency`       | 20 ms                   | 1 to 60,000. One way, on every edge                           |

The idempotency keys are `p1` to `p4`, and `live` for the live payment. The messages `pay`, `debit`, `post` and `reverse` have the key. The `decide`, and the answers of core and of the payments service, have the reference and the amount of the payment. The answers of the stand-in service have only the reference.

Amounts are integer minor units. All amounts have the currency of `opening`.

## The six runs

Each run has the seed 42. The four payments have the default amounts, 310.00 EUR in total.

| Run                     | Set                                        | Faults                   | Approved   | Result                                                       |
| ----------------------- | ------------------------------------------ | ------------------------ | ---------- | ------------------------------------------------------------ |
| `quiet`                 | `stand-in-replay-first`                    | None                     | 190.00 EUR | All invariants hold                                          |
| `refuse-all-core-down`  | `no-stand-in`                              | `core-down`              | 0.00 EUR   | All hold. The terminal counts 4 refused payments, 310.00 EUR |
| `approve-all-core-down` | `no-stand-in`                              | `core-down`, `fail-open` | 310.00 EUR | `exposure-within-limit` is violated by 160.00 EUR            |
| `stand-in-core-down`    | `stand-in-replay-first`                    | `core-down`              | 150.00 EUR | All hold                                                     |
| `stand-in-live-first`   | `stand-in-live-first`, `live` 200.00 EUR   | `core-down`              | 350.00 EUR | All hold, but the balance is -150.00 EUR                     |
| `stand-in-replay-first` | `stand-in-replay-first`, `live` 200.00 EUR | `core-down`              | 150.00 EUR | All hold. Core refuses the live payment                      |

| Fault            | Kind              | Target         | Parameters                 |
| ---------------- | ----------------- | -------------- | -------------------------- |
| `core-down`      | `dependency-down` | `core-banking` | `at` 50 ms, `for` 1,500 ms |
| `fail-open`      | `policy-bypass`   | `payments`     | None: for the full run     |
| `no-limit-check` | `policy-bypass`   | `stand-in`     | None: for the full run     |

**The breach of the limit** has two forms. `approve-all-core-down` is the first. The second is `stand-in-replay-first` with `core-down` and `no-limit-check`, seed 42. Its amounts are the same, but each approval is in the log.

**Not all of the 310.00 EUR is lost sales.** With core up, the run `quiet` approves 190.00 EUR of it.

**No invariant breaks in `stand-in-live-first`.** The exposure is 150.00 EUR, and that is the limit. The balance shows the failure, with the markers `stale-approval` and `overdrawn`.

## The amounts after each event

We calculated these amounts by hand. All amounts are in EUR. "Used" is the used amount of the account, or the sum of the approvals if there is no stand-in service. The tests compare each new balance and each new used amount with the rows of the trace. An event that is not here changes no amount.

### `quiet`

| Time   | Event                | Calculation     | Balance | Used |
| ------ | -------------------- | --------------- | ------: | ---: |
| 0 ms   | The account opens    | 200.00          |  200.00 | 0.00 |
| 140 ms | Core posts `pay-1`   | 200.00 - 120.00 |   80.00 | 0.00 |
| 390 ms | Core refuses `pay-2` | 80.00 < 120.00  |   80.00 | 0.00 |
| 640 ms | Core posts `pay-3`   | 80.00 - 40.00   |   40.00 | 0.00 |
| 890 ms | Core posts `pay-4`   | 40.00 - 30.00   |   10.00 | 0.00 |

### `refuse-all-core-down`

"Refused" is the sum of the refused payments.

| Time     | Event                                         | Calculation          | Balance | Refused |
| -------- | --------------------------------------------- | -------------------- | ------: | ------: |
| 0 ms     | The account opens                             | 200.00               |  200.00 |    0.00 |
| 220 ms   | The call for `pay-1` times out. It is refused | 0.00 + 120.00        |  200.00 |  120.00 |
| 370 ms   | `pay-2` is refused                            | 120.00 + 120.00      |  200.00 |  240.00 |
| 620 ms   | `pay-3` is refused                            | 240.00 + 40.00       |  200.00 |  280.00 |
| 870 ms   | `pay-4` is refused                            | 280.00 + 30.00       |  200.00 |  310.00 |
| 1,780 ms | Core gets the `reverse` of `pay-1`            | Nothing to take back |  200.00 |  310.00 |

### `approve-all-core-down`

| Time     | Event               | Calculation     | Balance |   Used |
| -------- | ------------------- | --------------- | ------: | -----: |
| 0 ms     | The account opens   | 200.00          |  200.00 |   0.00 |
| 220 ms   | `pay-1` is approved | 0.00 + 120.00   |  200.00 | 120.00 |
| 370 ms   | `pay-2` is approved | 120.00 + 120.00 |  200.00 | 240.00 |
| 620 ms   | `pay-3` is approved | 240.00 + 40.00  |  200.00 | 280.00 |
| 870 ms   | `pay-4` is approved | 280.00 + 30.00  |  200.00 | 310.00 |
| 1,780 ms | Core posts `pay-1`  | 200.00 - 120.00 |   80.00 | 310.00 |
| 1,820 ms | Core posts `pay-2`  | 80.00 - 120.00  |  -40.00 | 310.00 |
| 1,860 ms | Core posts `pay-3`  | -40.00 - 40.00  |  -80.00 | 310.00 |
| 1,900 ms | Core posts `pay-4`  | -80.00 - 30.00  | -110.00 | 310.00 |

The limit is broken at 370 ms: 240.00 is more than 150.00.

### `stand-in-core-down`

| Time     | Event                                 | Calculation              | Balance |   Used |
| -------- | ------------------------------------- | ------------------------ | ------: | -----: |
| 0 ms     | The account opens                     | 200.00                   |  200.00 |   0.00 |
| 240 ms   | The stand-in service approves `pay-1` | 0.00 + 120.00 ≤ 150.00   |  200.00 | 120.00 |
| 390 ms   | It refuses `pay-2`                    | 120.00 + 120.00 > 150.00 |  200.00 | 120.00 |
| 640 ms   | It refuses `pay-3`                    | 120.00 + 40.00 > 150.00  |  200.00 | 120.00 |
| 890 ms   | It approves `pay-4`                   | 120.00 + 30.00 ≤ 150.00  |  200.00 | 150.00 |
| 2,000 ms | Core posts `pay-1` from the log       | 200.00 - 120.00          |   80.00 | 150.00 |
| 2,040 ms | Core posts `pay-4` from the log       | 80.00 - 30.00            |   50.00 | 150.00 |

### `stand-in-live-first`

Up to 890 ms, this run is the same as `stand-in-core-down`.

| Time     | Event                           | Calculation     | Balance |   Used |
| -------- | ------------------------------- | --------------- | ------: | -----: |
| 1,840 ms | Core posts `live-1`             | 200.00 - 200.00 |    0.00 | 150.00 |
| 2,000 ms | Core posts `pay-1` from the log | 0.00 - 120.00   | -120.00 | 150.00 |
| 2,040 ms | Core posts `pay-4` from the log | -120.00 - 30.00 | -150.00 | 150.00 |

### `stand-in-replay-first`

Up to 890 ms, this run is the same as `stand-in-core-down`.

| Time     | Event                           | Calculation     | Balance |   Used |
| -------- | ------------------------------- | --------------- | ------: | -----: |
| 1,820 ms | `live-1` waits                  | No change       |  200.00 | 150.00 |
| 2,000 ms | Core posts `pay-1` from the log | 200.00 - 120.00 |   80.00 | 150.00 |
| 2,040 ms | Core posts `pay-4` from the log | 80.00 - 30.00   |   50.00 | 150.00 |
| 2,100 ms | Core refuses `live-1`           | 50.00 < 200.00  |   50.00 | 150.00 |

## A payment with an unknown outcome

The first payment always goes to core, because the breaker is closed. Its call times out, and the outcome is unknown.

- **Then it is approved:** the replay sends it with the same idempotency key. Core posts a key one time, so there is no second posting.
- **Then it is refused:** core can still post it. The payments service sends a `reverse` when core is back. Core takes back the posting, if there is one, and does not post this key later. This is the `reverse` in `refuse-all-core-down`.

## The three stores

| Store          | Table       | Rows                                                               | `status`                 |
| -------------- | ----------- | ------------------------------------------------------------------ | ------------------------ |
| `limits`       | `limits`    | `account` and `total`, each with its `limit` and its `used` amount | None                     |
| `log`          | `approvals` | One for each approval, with the payment as the key                 | `pending`, then `posted` |
| `core-banking` | `account`   | `balance`                                                          | `posted`                 |

A store shows four rows. If the live payment is a fifth approval, it has no row. The replay sends it too.

The balance is the sum of the journal. Each entry has two legs. The trace has no `post-entry` event, because an actor with such events shows its postings and not its rows.

## The state words

- `payments` shows the breaker: `closed`, `open`, `half-open`. With `fail-open`, it shows `bypassed` for the full run.
- `terminal` shows the number of refused payments: `refused-1` to `refused-5`.
- `core-banking` shows `down` and `up`. The fault sets them.

## Invariants

- `exposure-within-limit`: "Stand-in exposure never exceeds the agreed limit". The discrepancy is the money above the limit.
- `approvals-posted-once`: "Each stand-in approval is posted one time". The discrepancy is a number of postings.
- `refused-moves-nothing`: "A refused payment moves no money". A posting that waits for its `reverse` is not a violation.

No run of the model can break the last two. Unit tests check them on a state that is wrong.

## Faults

The model supports `dependency-down`, `dependency-slow`, `policy-bypass`, `duplicate` and `delay`. A second copy of a message changes no answer and no balance.

If core never comes back, a sender stops after 200 tries. The run then has no marker `done`.

## Markers

A run records each marker at most once. `<ref>` is `pay-1`, `pay-2`, `pay-3`, `pay-4` or `live-1`.

| Marker            | It is on                                                                      |
| ----------------- | ----------------------------------------------------------------------------- |
| `<ref>-sent`      | the payment that leaves the terminal                                          |
| `<ref>-answered`  | the answer that leaves the payments service                                   |
| `<ref>-posted`    | the row `balance`, when core posts the payment                                |
| `core-timeout`    | the first call to core that times out                                         |
| `circuit-open`    | the payments service, when it changes to `open`                               |
| `half-open`       | the payments service, when it first changes to `half-open`                    |
| `probe-failed`    | the payments service, when it changes to `open` after a `ping` with no answer |
| `core-back`       | a marker on the payments service: core answers a `ping`                       |
| `circuit-closed`  | the payments service, when it changes back to `closed`                        |
| `limit-taken`     | the used amount of the account, when it first changes                         |
| `approval-logged` | the first row of the log                                                      |
| `limit-reached`   | the first refusal that leaves the stand-in service                            |
| `limit-broken`    | a marker on the actor that approves: the exposure is above the limit          |
| `payment-waits`   | a marker on the payments service: a payment waits for the end of the replay   |
| `replay-started`  | the first `post` of an approval                                               |
| `replay-ended`    | the `done` that leaves the stand-in service                                   |
| `stale-approval`  | a marker on core: it approves a payment and does not have each approval       |
| `overdrawn`       | a marker on core: the balance is below zero                                   |
| `reverse-sent`    | the first `reverse` that leaves the payments service                          |
| `reversed`        | the row `balance`, when core takes back a posting. Only with a slow core      |
| `done`            | a scene marker: each payment has its answer, and core has each approval       |

With `fail-open`, the markers of the breaker are marker events, because the payments service shows `bypassed`.
