# Model note: decimals and rounding

Task P1-73, lesson B7. The model id is `decimals`. It is in the `module-b` bundle. The rustdoc of [`decimals.rs`](../../crates/sim-models/src/decimals.rs) gives the parameters, actors, edges, calculations and markers.

## Scenarios

The seed of each scenario is 73. The model draws no random number, so the seed does not change the events. Parameters that a row does not name have their default. "Naive" and "Fixed" give the total in the ledger. All amounts are in minor units.

Lesson B7 plays `payment-float` with two lines, `fee-batch`, `statement-modes`, `refund-sign` and `fee-lines`. It also plays `fee-batch` with a rate that gives whole cents.

| Scenario          | Parameters                                                       | Catalogue          |       Correct |        Naive |         Fixed |
| ----------------- | ---------------------------------------------------------------- | ------------------ | ------------: | -----------: | ------------: |
| `payment-float`   | `calculation` `payment`, `amount` 19.99 EUR, `lines` 3           | MF-32, MF-46       |         5,997 |        5,994 |         5,997 |
| `fee-batch`       | all defaults: 2,000,000 fees of 2% on 12.70 EUR                  | MF-33              |    50,800,000 |   50,000,000 |    50,800,000 |
| `statement-modes` | `calculation` `statement`, `amount` 0.25 EUR                     | MF-48              | 8 (naive), 10 |           10 |            10 |
| `interest-daily`  | `calculation` `interest`, `amount` 1,000.00 EUR, `lines` 30      | MF-50              |           164 |          150 |           164 |
| `split-two-parts` | `calculation` `split`, `amount` 0.05 EUR                         | MF-33              |             5 |            6 |             5 |
| `refund-sign`     | `calculation` `refund`, `amount` 1.25 EUR                        | MF-54              |             0 |            1 |             0 |
| `payment-yen`     | `calculation` `payment`, `amount` 1200 JPY, `lines` 1            | MF-34 (0 decimals) |         1,200 |      120,000 |         1,200 |
| `payment-dinar`   | `calculation` `payment`, `amount` 12.000 KWD, `lines` 1          | MF-34 (3 decimals) |        12,000 |        1,200 |        12,000 |
| `fee-overflow`    | `amount` 2,000.00 EUR                                            | MF-35              | 8,000,000,000 | -589,934,592 | 8,000,000,000 |
| `fee-zero`        | `amount` 1.00 EUR, `rate` 0.003, `lines` 1,000                   | MF-53              |           300 |            0 |           300 |
| `fee-lines`       | `lines` 3                                                        | MF-57              |            76 |           75 |            76 |
| `split-thirds`    | `calculation` `split`, `split` `three-parts`, `amount` 10.00 EUR | MF-33              |         1,000 |          999 |         1,000 |

Half-up rounds a half away from zero: 2.5 gives 3, and −2.5 gives −3.

In `statement-modes`, "Correct" is the total of `control`. In the naive variant `control` rounds half-even and gets 8. In the fixed variant `control` uses the mode of the calculator, half-up, and gets 10.

## The stakes

The fee on one line is 25.4 cents, or 0.254 EUR. The naive variant posts 25 cents. The difference is 0.004 EUR. For 2,000,000 lines it is 800,000 cents, or 8,000.00 EUR.

The first three lines are separate messages. The other 1,999,997 lines are one message and one journal entry with the reference `rest`. The trace has 37 events.

## The binary float

The model has no `f64`. [`decimals_naive_f64.rs`](../../crates/sim-models/src/decimals_naive_f64.rs) does the IEEE 754 binary64 operations on integers. It calculates the exact result, then rounds it one time to 53 bits, with ties to even. This is the definition in the standard.

Two tests compare the 64 bits of each result with the `f64` of the processor:

- `binary64_agrees_with_the_hardware`: the amounts 1 to 50,000 with zero to three decimals, times 100. Then 200,000 random amounts to 10^12, with factors 1 to 1,000. It also compares the cut to an integer and the printed value.
- `binary64_agrees_with_a_text_parser`: the texts `0.01` to `200.00`.

These comparisons do not reach two lines of the rounding: the bit for a remainder, and the carry to 54 bits. Two unit tests in the module need these lines: `a_remainder_after_a_half_rounds_up` and `a_carry_keeps_53_bits`.

The two comparisons hold the only float exception of the workspace. The native trace and the WebAssembly trace are equal, because the two builds use only integers.

## Invariants

| Id                   | Rule                           | `naive`                                                                                | `fixed` |
| -------------------- | ------------------------------ | -------------------------------------------------------------------------------------- | ------- |
| `parts-equal-whole`  | Sum of parts equals the whole  | Violated, except in `refund-sign` and in `statement-modes` with `rounding` `half-even` | Holds   |
| `charge-refund-zero` | Charge plus refund equals zero | Violated in `refund-sign`                                                              | Holds   |

`expected` is the correct total of the lines that are posted. So in `fee-batch` the naive variant holds after the first line. It is wrong by one cent after the second.

With `half-even`, the calculator and `control` use the same mode, so `statement-modes` holds. A naive run also holds when each exact amount is a whole number of minor units.

Debits equal credits in each run. A rounding break does not show as an entry that does not balance.

## Limits of the model

- The table field `exact-eur` has the exact value as text, in the main unit: `0.254`. Its name has the currency code of the run, such as `exact-jpy`. Thus the header of the column has the unit.
- For a float, the text has at most four decimals of a minor unit, not rounded: `19.989999` for 19.99 times 100. The calculation uses the full value, and a test compares its text `1998.9999999999998`.
- The bulk is one line of the allocation in the fixed variant. The model does not show the division between its 1,999,997 lines.
- `control` has its own copy of the lines. The trace has no message for that copy.
- Interest uses a year of 365 days and no compounding. The loan model (P1-130) has the other conventions.
- In the fixed fee run, the table first gets each fee without its fraction. Then the first fee gets the minor unit that is left.
- The amount on a `line` message is correct in each variant. The error occurs when the calculator reads it.
- The model does not show MF-47, MF-51, MF-52 or MF-55.
