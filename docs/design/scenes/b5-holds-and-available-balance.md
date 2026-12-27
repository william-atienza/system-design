# B5 Holds, authorisations and available balance: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: built and published, unreviewed (P1-110.B5). No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

Sources:

- The script: [`lessons/b5-holds-and-available-balance/`](../../../lessons/b5-holds-and-available-balance/), with 24 steps and six runs.
- The model: [`account-holds`](../../models/holds.md).
- The expiry time, a capture after it, and a capture of a different amount: Adyen, [Authorisation holds](https://docs.adyen.com/issuing/payment-stages/authorisation-holds) and [Payment stages](https://docs.adyen.com/issuing/payment-stages) (read 2026-12-26). The issuer must process each capture request. The page does not say who has the loss, so the cards say "verify with SME".
- The hold for an exact amount: [PSD2 Article 75](https://www.eba.europa.eu/regulation-and-policy/single-rulebook/interactive-single-rulebook/14605), paragraph 1 (read 2026-12-26).

## Layout

| Actor id        | Name on the node   | Icon               | Zone     | Kind   | Centre x, y |
| --------------- | ------------------ | ------------------ | -------- | ------ | ----------- |
| `ledger`        | Account ledger     | `ledger`           | data     | ledger | 208, 440    |
| `holds`         | Holds and balances | `database`         | data     | store  | 208, 240    |
| `merchant`      | Merchant           | `merchant-device`  | external | node   | 160, 616    |
| `app`           | Mobile app         | `mobile-app`       | customer | node   | 792, 64     |
| `processor`     | Card processor     | `card-network`     | external | node   | 792, 616    |
| `authorisation` | Authorisation      | `payments-service` | data     | node   | 792, 440    |
| `sweeper`       | Hold sweeper       | `scheduler`        | data     | node   | 624, 240    |

- At the left are the 2 tables of the ledger database, one above the other as in G1. `Holds and balances` has the 3 calculated figures and the hold. `Account ledger` has the postings.
- At the right, x 792, are the app, the authorisation service and the card processor.
- The ledger and the authorisation service are one row, and the merchant and the card processor are one row. So each of the 4 pairs of rails is straight (SDC092).
- The capture has no reply. Its rail goes from the card processor to the bottom of the ledger.
- The sweeper is in the row of the holds that it releases, between the 2 columns.
- The release has the reference of the hold and no amount. The amount is in the hold record. An amount tag there is wider than the space that a phone has beside the table.
- The space between the ledger and the merchant is 48 px. In reduced motion the capture rests nearer the ledger, clear of the chip `CAPTURE SENT` (A11Y-33).
- The 2 tables have no rail between them: the ledger writes the 2 in one transaction (ST-17).
- `Holds and balances` has 3 rows in a run with no hold, and 4 rows in the other runs. `Account ledger` has 4 lines. With 4 rows, 8 px are between the 2 boxes. The Data zone has no more height: the zones above and below it must be 48 px away (SDC091).
- The ledger and the holds are the first actors. The camera of a phone reads the actors in order (CAM-14).
- The window of a phone is 404 px high, and the 2 tables are 392 px high. So the window has the 2 tables whole, with less than the usual space around them (CAM-14). `hold` ends when the ledger writes the hold. If it ends at the merchant, the window goes there and cuts the figures. `refused` starts with the answer of the ledger (`balance-read`).
- `transfer-passes` starts when the capture leaves the card processor (`capture-forwarded`). So `capture-late` ends at the card processor, and the window of a phone has a full box there, also in Compare mode.
- The amount tag beside the card processor ends before the label of the zone "External parties" at scale 0.72 (x 792, not more).
- Each box ends before x 997, the right edge of the window at 768 px.
- The sweeper is only in the runs of the design `hold-reference`. The other runs do not draw it.
- `Holds and balances` shows the key, `status` and `amount` (K-7). It names no columns. Named columns give each of its 2 tables a header line, and there is no height for a second one.
- An account name has 9 characters at most, so that it is whole at scale 0.72: `customer`, `cards`, `transfers`, `bank cash`.
- Each packet label is a full word: `AUTHORISE`, `READ BALANCE`, `BALANCE`, `APPROVED`, `HOLD`, `HELD`, `CAPTURE`, `TRANSFER`, `POSTED`, `REFUSED`, `DONE`, `RELEASE`.

Decisions:

- **Zones (ST-10).** The merchant and the card processor are external parties. The authorisation service and the sweeper are in Data, because they are in the rows of the 2 tables. A zone for services between the 2 rows has no space with straight rails. The lesson teaches no zone boundary. The SME can object to this.
- **Two invariants, not three.** The model has a third: "Sum of debits equals sum of credits". It holds in each run. With 3 rows, the controls are below the edge of a window of 1280 x 800 px, and INV-2 puts only 2 rows side by side. The golden traces check the third invariant.
- **Double entry (a request of the owner, 2026-12-27).** The ledger showed one stored balance that changed in place. It now shows postings that are only added, with `Dr` and `Cr`. So the name "Account ledger" agrees with ST-12, and the exception of #427 is not necessary.
- **The word `calculated`.** It is the status of the 3 figures. It says that no posting writes to them.
- **The opening balance is a posting.** So the balance is the sum of the entries, with no exception. B2 does the same.
- **The name "Authorisation".** "Authorisation service" has 21 characters, and the limit is 20 (SDC093). The cards say "authorisation service".

## State words

`calculated` is the word of the 3 figures. `held`, `captured` and `expired` are the words of the hold. `waiting`, `authorised` and `capture-sent` are the words of the merchant. `waiting`, `done` and `rejected` are the words of the app.

## Runs

| Scenario               | Played by                         | Set                                                 | What it shows                                        |
| ---------------------- | --------------------------------- | --------------------------------------------------- | ---------------------------------------------------- |
| `no-hold-quiet`        | stakes, naive                     | `no-hold`                                           | Balance 381.60 EUR                                   |
| `no-hold-two-channels` | break                             | `no-hold`, transfer 450.00 EUR; LATE 1 day          | Balance −68.40 EUR                                   |
| `hold-two-channels`    | fix, when-not, compliance, decide | `hold-reference`, transfer 450.00 EUR; LATE 1 day   | Available 380.00 EUR, transfer rejected, then 381.60 |
| `hold-amount-match`    | alternatives                      | `hold-amount`                                       | The hold stays. Available 261.60 EUR                 |
| `hold-reference-match` | Compare mode only                 | `hold-reference`                                    | Balance 381.60 EUR                                   |
| `hold-late-capture`    | trade-offs                        | `hold-reference`, transfer at 3 000 ms; LATE 7 days | The hold expires. Balance −68.40 EUR                 |

LATE is a `delay` on `processor-to-ledger`: 400 ms for 1 day, 2 800 ms for 7 days. Each run has seed 42.

Compare mode puts `no-hold-two-channels` beside `hold-two-channels`. At steps 11 and 12 it puts the fix beside `hold-amount-match`, and at step 13 beside `hold-reference-match`. The app view is off in Compare mode.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #     | Step                                  | Scenario               | Marker              | Shows                                                                                                                                 | App view                                        |
| ----- | ------------------------------------- | ---------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 1     | `stakes`                              | `no-hold-quiet`        | `authorise-sent`    | The opening posting and the 3 figures; `AUTHORISE` to the processor and on; `READ BALANCE` to the ledger                              | Ready to pay                                    |
| 2     | `reads`                               | `no-hold-quiet`        | `balance-read`      | `BALANCE` 500.00 EUR; `APPROVED` back to the merchant                                                                                 | The same                                        |
| 3     | `good-day`                            | `no-hold-quiet`        | `capture-sent`      | `CAPTURE` 118.40 EUR into the ledger; Dr `customer`, Cr `cards`; the balance is 381.60 EUR                                            | Payment taken 118.40 EUR                        |
| 4     | `no-record`                           | `no-hold-two-channels` | `approved`          | As steps 1 and 2. No record changes                                                                                                   | Ready to pay                                    |
| 5     | `capture-late`                        | `no-hold-two-channels` | `capture-sent`      | `CAPTURE` from the merchant to the card processor                                                                                     | The same                                        |
| 6     | `transfer-passes`                     | `no-hold-two-channels` | `capture-forwarded` | `CAPTURE` leaves; `TRANSFER` 450.00 EUR, Dr `customer`, Cr `transfers`, the balance is 50.00 EUR, `POSTED`, `DONE`; `CAPTURE` arrives | Paid 450.00 EUR                                 |
| 7     | `overdrawn`                           | `no-hold-two-channels` | `capture-posted`    | Dr `customer`, Cr `cards`; the balance is −68.40 EUR. The first invariant is violated                                                 | Payment taken 450.00 and 118.40 EUR             |
| 8     | `hold`                                | `hold-two-channels`    | `authorise-sent`    | `HOLD`, the row `auth-1`, held 120.00 EUR, available 380.00 EUR                                                                       | Pending 120.00 EUR                              |
| 9     | `refused`                             | `hold-two-channels`    | `balance-read`      | `HELD`, `APPROVED`; `CAPTURE` stops on its rail; `TRANSFER`, `REFUSED`; the app is `rejected`                                         | Payment failed 450.00 EUR                       |
| 10    | `captured`                            | `hold-two-channels`    | `capture-posted`    | Dr `customer`, Cr `cards`; `auth-1` is `captured`; balance and available are 381.60 EUR                                               | Payment taken 118.40 EUR                        |
| 11    | `by-amount`                           | `hold-amount-match`    | `approved`          | As step 8                                                                                                                             | Pending 120.00 EUR                              |
| 12    | `orphan`                              | `hold-amount-match`    | `capture-sent`      | `CAPTURE` into the ledger; Dr `customer`, Cr `cards`; `auth-1` stays `held`; available 261.60 EUR. The second invariant is violated   | Payment taken 118.40 EUR and pending 120.00 EUR |
| 13    | `options`                             | `hold-amount-match`    | `capture-sent`      | Still                                                                                                                                 | The same                                        |
| 14    | `expiry`                              | `hold-late-capture`    | `approved`          | As step 8                                                                                                                             | Pending 120.00 EUR                              |
| 15    | `swept`                               | `hold-late-capture`    | `capture-sent`      | `CAPTURE` stops on its rail; `RELEASE` from the sweeper; `auth-1` is `expired`; available 500.00 EUR                                  | Ready to pay                                    |
| 16    | `late-transfer`                       | `hold-late-capture`    | `transfer-sent`     | `TRANSFER`, Dr `customer`, Cr `transfers`, the balance is 50.00 EUR, `POSTED`, `DONE`; `CAPTURE` arrives                              | Paid 450.00 EUR                                 |
| 17    | `late-capture`                        | `hold-late-capture`    | `hold-not-found`    | Dr `customer`, Cr `cards`; the balance is −68.40 EUR. The first invariant is violated                                                 | Payment taken 450.00 and 118.40 EUR             |
| 18    | `costs`                               | `hold-late-capture`    | `hold-not-found`    | Still                                                                                                                                 | The same                                        |
| 19-24 | `when-not`, `audit`, the decide steps | `hold-two-channels`    | `capture-posted`    | Stills                                                                                                                                | Payment taken 118.40 EUR                        |

The phone shows what the app tells the customer (PANE-7). At steps 4 to 6 it shows no hold, and the hotel has an approval. At step 12 it shows 2 lines for one payment. The card says the difference each time.

## Known gaps

- In full motion, the slip of a transfer goes over the right end of the sweeper box, on its way down.
- At 375 px with reduced motion, the window has the 2 tables whole at steps 3, 7, 8, 10, 12 and 17. At step 15 it has the table of the holds whole. It has no more height, so at steps 3 and 12 its edge cuts the slip of the capture (CAM-14).
- At 375 px with reduced motion, steps 2, 4, 11 and 14 end at the merchant. At steps 11 and 14 the window has `available` and `auth-1`, and it cuts the 2 rows above them. The cards of these steps do not give the balance. If these steps end at the ledger, as step 8 does, an order number covers an amount tag in the next step. Step 16 changes the balance to 50.00 EUR and the window cuts the top of the row `balance`. The row `available`, the first invariant and the card give the same amount.
- The slip `RELEASE` fills its rail, so it is over the arrowhead at step 15. A longer rail puts the slip out of the window at 375 px.
- At 375 px, steps 6 and 9 end at the app, which is the last receiver. The ledger does not change in step 9. In step 6 it changes to 50.00 EUR: the window shows this before it goes to the app, and the first invariant and the card give the amount. Step 5 ends at the card processor.
- At 375 px, a still that has no window before it shows the top left of the scene (RSP-7).
- At steps 3, 6, 9, 12 and 15, the order number of the capture is at the right of the authorisation service, far from its rail. D2 has the same gap. A correction needs player code.
- In Compare mode, a step whose marker one of the 2 runs does not have says so in the card: steps 17 and 18. No run of that pair has a capture with no hold.
- On a cloud page, the sweeper box has the name of the scheduler service. The scheduler only starts the sweeper code, and the table under the scene says so.

## Captures

Each step at 375, 768 and 1280 px, Compare mode at 1280 px, the full screen view and the cloud pages: `/mnt/project-files/batch26/b5/final/` (reduced motion, the end of each step). The double-entry ledger: `/mnt/project-files/morning/b5/`.
