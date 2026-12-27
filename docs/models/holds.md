# Holds and available balance model (B5)

Model id: `account-holds`. Source: `crates/sim-models/src/holds.rs` (P1-39, slice B5). Bundle: `module-b5`, which lesson B5 has for itself. The module documentation has the actors, the edges and the full rules.

It reproduces MF-12 (double spend across channels) and MF-24 (orphaned hold).

**Review state:** the SME has not reviewed this page.

## The model is simplified

- One authorisation has one capture. The model has no part capture, and an authorisation cannot grow. A capture can be higher than its authorisation, and the ledger posts it.
- There is one hold. So the model cannot show a capture that ends the hold of a different payment.
- The transfer goes through the authorisation service. In many banks, a transfer does not use the card authorisation service.
- The account is a debit account with no overdraft. A credit account calculates "available" in another way.
- There is one currency, with no currency change between the authorisation and the capture.
- There is one balance authority: the account ledger. In many banks, the card processor has a second balance.
- Some core systems write a memo entry for a hold.
- The model sums all the entries for each balance. A real ledger also keeps a snapshot, which it can calculate again from the entries.
- The model does not show the later settlement with the card scheme and the other bank.
- One day is 400 ms. The hold time of 7 days is an example. The scheme, the merchant type and the kind of authorisation set the real time.
- Only the sweeper tries again. The capture has no answer.
- The release of the sweeper has the reference of the hold and no amount. The hold record has the amount.

## The records

The ledger database has two kinds of records.

| Record | What it is                                           | What can change                                                                          |
| ------ | ---------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Entry  | One side of a posting: account, `Dr` or `Cr`, amount | Nothing. The ledger only adds entries. A correction is a new posting                     |
| Hold   | Reference, amount and status. It is not a posting    | The status: `held`, then `captured`, `released` or `expired`. The amount does not change |

A posting has two entries that balance: Dr = Cr. The ledger component of P1-03 checks each posting before it adds it. Money moves only at a posting. So an authorisation, its hold and the end of the hold move no money.

## The three figures

The model calculates each figure from the records. No posting writes to it.

| Figure    | How it is calculated                                       |
| --------- | ---------------------------------------------------------- |
| Balance   | The sum of the entries of `customer`, credits minus debits |
| Held      | The sum of the holds with the status `held`                |
| Available | Balance minus held                                         |

The check of the available balance and the write of the hold are one transaction. A second channel that comes at the same time waits, and then sees the hold.

## The accounts

The bank is the issuing bank (the bank of the cardholder). A deposit is a liability of the bank: the bank owes the money to the customer. So a debit makes the balance smaller. The Fintech SME must review this table.

| Account on the scene | What it is                                          | Type      |
| -------------------- | --------------------------------------------------- | --------- |
| `customer`           | The deposit account of the customer                 | Liability |
| `cards`              | Card settlement (clearing): owed to the card scheme | Liability |
| `transfers`          | Transfers clearing: owed to the bank of the payee   | Liability |
| `bank-cash`          | The money of the bank at the central bank           | Asset     |

| Event               | Dr          | Cr          |
| ------------------- | ----------- | ----------- |
| The opening deposit | `bank-cash` | `customer`  |
| A capture           | `customer`  | `cards`     |
| A transfer          | `customer`  | `transfers` |

The opening balance is a posting too, as in lesson B2. The customer paid in this money before the story starts. So the balance is the sum of the entries, with no exception. An account name on the scene has 9 characters at most, so the names are short.

The ledger posts each capture, also when the balance is too low. The bank approved the payment. So "available is never negative" is a rule for the channels of the bank, not a guarantee.

## Designs

| `design`         | The authorisation                 | How a capture finds the hold | Expiry                        |
| ---------------- | --------------------------------- | ---------------------------- | ----------------------------- |
| `no-hold`        | Reads the balance, writes nothing | There is no hold             | None                          |
| `hold-amount`    | Writes a hold                     | An open hold of equal amount | None                          |
| `hold-reference` | Writes a hold                     | The authorisation reference  | The sweeper releases the hold |

The naive authorisation is a check with no write.

## Parameters

| Name             | Default          | Values                                                        |
| ---------------- | ---------------- | ------------------------------------------------------------- |
| `design`         | `hold-reference` | `no-hold`, `hold-amount`, `hold-reference`                    |
| `opening`        | 500.00 EUR       | 0 to 10^12 minor units, in EUR, PHP, JPY or KWD               |
| `authorised`     | 120.00 EUR       | 1 to 10^12 minor units                                        |
| `captured`       | 118.40 EUR       | 1 to 10^12 minor units                                        |
| `transfer`       | 0.00 EUR         | 0 to 10^12 minor units. Zero is no transfer                   |
| `ending`         | `capture`        | `capture`, `reversal`                                         |
| `capture-after`  | 400 ms           | 1 to 60,000. From the approval to the capture or the reversal |
| `transfer-after` | 600 ms           | 1 to 60,000. From the start to the transfer                   |
| `hold-for`       | 2,800 ms         | 1 to 60,000. From the writing of the hold to its expiry       |
| `latency`        | 20 ms            | 1 to 60,000. One way, on every edge                           |

Amounts are integer minor units. All amounts have the currency of `opening`.

## The six runs

Each run has the seed 42. The fault `late-capture` is a `delay` on `processor-to-ledger`: the processor sends the capture to the bank late.

| Run                    | Set                                                                | Fault `late-capture`  | Result                                                   |
| ---------------------- | ------------------------------------------------------------------ | --------------------- | -------------------------------------------------------- |
| `no-hold-quiet`        | `no-hold`                                                          | None                  | All invariants hold                                      |
| `no-hold-two-channels` | `no-hold`, `transfer` 450.00 EUR                                   | `by` 400 ms, 1 day    | MF-12. `available-not-negative` is violated by 68.40 EUR |
| `hold-two-channels`    | `hold-reference`, `transfer` 450.00 EUR                            | `by` 400 ms, 1 day    | All hold. The ledger refuses the transfer                |
| `hold-amount-match`    | `hold-amount`                                                      | None                  | MF-24. `holds-closed` is violated by 120.00 EUR          |
| `hold-reference-match` | `hold-reference`                                                   | None                  | All hold                                                 |
| `hold-late-capture`    | `hold-reference`, `transfer` 450.00 EUR, `transfer-after` 3,000 ms | `by` 2,800 ms, 7 days | `available-not-negative` is violated by 68.40 EUR        |

The late capture is important in the two runs with two channels. With no fault, the capture comes first. Then the ledger refuses the transfer in the naive design too, because 381.60 EUR is less than 450.00 EUR. The naive design had luck.

MF-24 has a second cause: the end of the payment is lost. The fault `lost-end` is a `drop` on `merchant-to-processor` with `nth` 2. With `hold-amount`, the hold stays and 380.00 EUR is available. With `hold-reference`, the sweeper releases the hold.

## The balances after each event

We calculated these amounts by hand. A test compares each line that changes a balance with the rows of the trace. All amounts are in EUR. An event that is not here changes no balance.

### `no-hold-quiet`

| Time   | Event                          | Calculation     | Balance | Held | Available |
| ------ | ------------------------------ | --------------- | ------: | ---: | --------: |
| 0 ms   | The account opens              | 500.00          |  500.00 | 0.00 |    500.00 |
| 60 ms  | The authorisation reads 500.00 | 500.00 ≥ 120.00 |  500.00 | 0.00 |    500.00 |
| 560 ms | The ledger posts the capture   | 500.00 - 118.40 |  381.60 | 0.00 |    381.60 |

### `no-hold-two-channels`

| Time   | Event                          | Calculation     | Balance | Held | Available |
| ------ | ------------------------------ | --------------- | ------: | ---: | --------: |
| 0 ms   | The account opens              | 500.00          |  500.00 | 0.00 |    500.00 |
| 60 ms  | The authorisation reads 500.00 | 500.00 ≥ 120.00 |  500.00 | 0.00 |    500.00 |
| 640 ms | The ledger posts the transfer  | 500.00 - 450.00 |   50.00 | 0.00 |     50.00 |
| 960 ms | The ledger posts the capture   | 50.00 - 118.40  |  -68.40 | 0.00 |    -68.40 |

### `hold-two-channels`

| Time   | Event                                          | Calculation                      | Balance |   Held | Available |
| ------ | ---------------------------------------------- | -------------------------------- | ------: | -----: | --------: |
| 0 ms   | The account opens                              | 500.00                           |  500.00 |   0.00 |    500.00 |
| 60 ms  | The ledger writes the hold                     | 500.00 - 120.00                  |  500.00 | 120.00 |    380.00 |
| 640 ms | The ledger refuses the transfer                | 380.00 < 450.00                  |  500.00 | 120.00 |    380.00 |
| 960 ms | The ledger posts the capture and ends the hold | 500.00 - 118.40, 120.00 - 120.00 |  381.60 |   0.00 |    381.60 |

### `hold-amount-match`

| Time   | Event                                           | Calculation                      | Balance |   Held | Available |
| ------ | ----------------------------------------------- | -------------------------------- | ------: | -----: | --------: |
| 0 ms   | The account opens                               | 500.00                           |  500.00 |   0.00 |    500.00 |
| 60 ms  | The ledger writes the hold                      | 500.00 - 120.00                  |  500.00 | 120.00 |    380.00 |
| 560 ms | The ledger posts the capture and the hold stays | 500.00 - 118.40, 381.60 - 120.00 |  381.60 | 120.00 |    261.60 |

### `hold-reference-match`

| Time   | Event                                          | Calculation                      | Balance |   Held | Available |
| ------ | ---------------------------------------------- | -------------------------------- | ------: | -----: | --------: |
| 0 ms   | The account opens                              | 500.00                           |  500.00 |   0.00 |    500.00 |
| 60 ms  | The ledger writes the hold                     | 500.00 - 120.00                  |  500.00 | 120.00 |    380.00 |
| 560 ms | The ledger posts the capture and ends the hold | 500.00 - 118.40, 120.00 - 120.00 |  381.60 |   0.00 |    381.60 |

### `hold-late-capture`

| Time     | Event                                      | Calculation     | Balance |   Held | Available |
| -------- | ------------------------------------------ | --------------- | ------: | -----: | --------: |
| 0 ms     | The account opens                          | 500.00          |  500.00 |   0.00 |    500.00 |
| 60 ms    | The ledger writes the hold                 | 500.00 - 120.00 |  500.00 | 120.00 |    380.00 |
| 2,880 ms | The sweeper releases the hold after 7 days | 120.00 - 120.00 |  500.00 |   0.00 |    500.00 |
| 3,040 ms | The ledger posts the transfer              | 500.00 - 450.00 |   50.00 |   0.00 |     50.00 |
| 3,360 ms | The ledger posts the capture with no hold  | 50.00 - 118.40  |  -68.40 |   0.00 |    -68.40 |

## What the scene shows

The actor `ledger` has the entries, as `post-entry` events. The actor `holds` has two tables. They are in the database of the ledger, so no message goes between the two actors.

| Table      | Row                            | `status`                                    | `amount`              |
| ---------- | ------------------------------ | ------------------------------------------- | --------------------- |
| `holds`    | `auth-1`                       | `held`, `captured`, `released` or `expired` | The authorised amount |
| `balances` | `balance`, `held`, `available` | `calculated`                                | The figure            |

The table `balances` is a view. The model calculates it after each transaction and never reads it. The row `auth-1` exists only in a design with holds.

The two entries of a posting are one `concurrent` group. The rows of one transaction are one group. In a transaction with a posting, the entries come first.

## Invariants

- `available-not-negative`: "Available balance is never negative". The discrepancy is the money that is short.
- `holds-closed`: "Each hold is captured, released or expired". The discrepancy is the money that is held for no payment. A hold must end when its capture is posted. If no end comes, it must end one sweeper period after its expiry time.
- `debits-equal-credits`: "Sum of debits equals sum of credits", from the engine. The model writes one posting at most between two checks, so this checks each posting.

## Faults

The model supports `drop`, `duplicate` and `delay`. A second copy of a message changes no balance.

## Markers

A run records each marker at most once.

| Marker              | It is on                                                                          |
| ------------------- | --------------------------------------------------------------------------------- |
| `authorise-sent`    | the authorisation that leaves the merchant                                        |
| `balance-read`      | the answer of the ledger that leaves: the balance, or the result of the hold      |
| `hold-written`      | the new row of the hold                                                           |
| `approved`          | the merchant, when it changes to `authorised`                                     |
| `declined`          | the merchant, when it changes to `declined`                                       |
| `capture-sent`      | the capture that leaves the merchant                                              |
| `capture-forwarded` | the capture that leaves the processor                                             |
| `transfer-sent`     | the transfer that leaves the app                                                  |
| `transfer-posted`   | the first entry of the transfer                                                   |
| `transfer-refused`  | the refusal that leaves the ledger                                                |
| `transfer-answered` | the app, when it gets the answer                                                  |
| `hold-not-found`    | a marker on the ledger: a capture finds no open hold                              |
| `capture-posted`    | the first entry of the capture: the first event of its transaction                |
| `hold-captured`     | the row of the hold, when it changes to `captured`: the last row                  |
| `overdrawn`         | a marker on the ledger: available is below zero                                   |
| `reversal-sent`     | the reversal that leaves the merchant                                             |
| `hold-released`     | the row of the hold, when a reversal releases it                                  |
| `sweep-started`     | the first release that leaves the sweeper                                         |
| `hold-expired`      | the row of the hold, when it changes to `expired`                                 |
| `hold-late`         | a marker on the ledger: the time of the hold is over, and its payment did not end |
| `done`              | a scene marker: the authorisation and the transfer have ended                     |
