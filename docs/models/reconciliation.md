# Reconciliation model (G1)

Model id: `reconciliation`. Source: `crates/sim-models/src/reconciliation.rs` (P1-09). Bundle: `module-g`. The module documentation has the actors, the edges and the full rules.

The model compares the ledger with the statement of an external processor. The break class names are not reviewed (verify with SME).

## Parameters

| Name         | Default    | Values                                            |
| ------------ | ---------- | ------------------------------------------------- |
| `variant`    | `exact`    | `none`, `tolerance`, `exact`                      |
| `settlement` | `net`      | `net`, `gross`                                    |
| `payments`   | 3          | 1 to 4                                            |
| `gap`        | 100 ms     | 1 to 100. The time between two payments           |
| `amount`     | 120.00 EUR | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD   |
| `fee`        | 0          | Below `amount`, in the same currency              |
| `tolerance`  | 1.00 EUR   | 0 to 10^12 minor units. For `tolerance` only      |
| `latency`    | 20 ms      | 1 to 100. One way, on every edge                  |
| `cut-off`    | 1,000 ms   | 500 to 60,000. The end of day 1 for the statement |

In `net` settlement, one line pays the amount less the fee. In `gross` settlement, one line pays the amount and a second line charges the fee.

## Matching

The reconciler matches on the reference first. Then it compares the amount, the currency and the value date. In the fix, the money tolerance is zero.

## Break classes and their faults

Each fault is on the default run.

| Break class            | Fault                                                                              | Discrepancy          |
| ---------------------- | ---------------------------------------------------------------------------------- | -------------------- |
| `missing-in-ledger`    | `drop` on `payments-to-ledger`                                                     | the line amount      |
| `missing-in-statement` | `drop` on `payments-to-processor`                                                  | the booked amount    |
| `amount-mismatch`      | `inject-message` on `payments-to-processor`: `op` `amend`, `ref`, `amount`         | the difference       |
| `duplicate`            | `duplicate` on `payments-to-processor`                                             | the second amount    |
| `timing-difference`    | `delay` on `payments-to-processor`, `by` 1,200 ms                                  | the amount (cleared) |
| `unmatched-reference`  | `inject-message` on `payments-to-processor`: `op` `collect`, a new `ref`, `amount` | the line amount      |

The row of a break shows a short word in `status`, so that the table does not cut it: `no-entry` for `missing-in-ledger`, `no-line` for `missing-in-statement`, `amount` for `amount-mismatch`, `twice` for `duplicate`, `late` for `timing-difference` and `no-match` for `unmatched-reference`. The marker keeps the name of the class.

At the day-1 close, a late item is `missing-in-statement`. The day-2 statement changes it to `timing-difference` and clears it.

`duplicate`, `unmatched-reference` and `missing-in-ledger` park the money in `suspense`.

The fee of a duplicate is disputed money, not a cost. It goes to `suspense`. In `gross` settlement, the second fee line gets its own `duplicate` row, for the amount of the fee (verify with SME). In `net` settlement, the row of the line covers the fee.

The fee of an `unmatched-reference` line posts as a cost, in `fees`. This is a simplification: that money also has no known owner (verify with SME). The lesson runs do not have this fault with a fee.

## Variants

| Variant     | Result                                                                                  |
| ----------- | --------------------------------------------------------------------------------------- |
| `none`      | No one reads the statement. Both invariants are violated                                |
| `tolerance` | A difference up to `tolerance` counts as matched. It stays in `clearing`, with no break |
| `exact`     | The fix. Both invariants hold                                                           |

## Invariants

| Id                 | Meaning                                                                           |
| ------------------ | --------------------------------------------------------------------------------- |
| `lines-classified` | Every statement line is matched or classified                                     |
| `clearing-zero`    | `clearing` and `suspense` return to zero after settlement, except for open breaks |

An open break explains the money that stays in these accounts. With no break, the two accounts are zero.

## Markers

A run records each marker at most once.

| Marker                                                                                                                  | It is on                                        |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `start`                                                                                                                 | the first `collect`                             |
| `booked`                                                                                                                | the first ledger entry                          |
| `statement`                                                                                                             | the first statement line                        |
| `unread`                                                                                                                | the first line in `none`                        |
| `matched`                                                                                                               | the first settlement entry of a matched line    |
| `tolerated`                                                                                                             | the first difference that the tolerance accepts |
| `suspense`                                                                                                              | the first entry that parks money in `suspense`  |
| `missing-in-ledger`, `missing-in-statement`, `amount-mismatch`, `duplicate`, `timing-difference`, `unmatched-reference` | the first break of that class                   |
| `cleared`                                                                                                               | the first break that is cleared                 |
| `table-full`                                                                                                            | a fifth break. The table shows four rows        |
| `cut-off`                                                                                                               | the day-1 close                                 |
| `day-1-closed`                                                                                                          | the end of the day-1 close, after its breaks    |
| `next-statement`                                                                                                        | the day-2 close                                 |
| `done`                                                                                                                  | the reconciler when the day-2 close ends        |
