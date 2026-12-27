# B5 Holds, authorisations and available balance: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: built and published, unreviewed (P1-110.B5). No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

Sources:

- The script: [`lessons/b5-holds-and-available-balance/`](../../../lessons/b5-holds-and-available-balance/), with 24 steps and six runs.
- The model: [`account-holds`](../../models/holds.md).
- The expiry time, a capture after it, and a capture of a different amount: Adyen, [Authorisation holds](https://docs.adyen.com/issuing/payment-stages/authorisation-holds) and [Payment stages](https://docs.adyen.com/issuing/payment-stages) (read 2026-12-26). The issuer must process each capture request. The page does not say who has the loss, so the cards say "verify with SME".
- The hold for an exact amount: [PSD2 Article 75](https://www.eba.europa.eu/regulation-and-policy/single-rulebook/interactive-single-rulebook/14605), paragraph 1 (read 2026-12-26).

## Layout

| Actor id        | Name on the node | Icon               | Zone     | Kind  | Centre x, y |
| --------------- | ---------------- | ------------------ | -------- | ----- | ----------- |
| `ledger`        | Account ledger   | `ledger`           | data     | store | 200, 376    |
| `merchant`      | Merchant         | `merchant-device`  | external | node  | 200, 592    |
| `app`           | Mobile app       | `mobile-app`       | customer | node  | 784, 64     |
| `processor`     | Card processor   | `card-network`     | external | node  | 784, 592    |
| `authorisation` | Authorisation    | `payments-service` | data     | node  | 784, 376    |
| `sweeper`       | Hold sweeper     | `scheduler`        | data     | node  | 200, 176    |

- The scene has 2 columns. At the left, x 200: the sweeper, the ledger and the merchant. At the right, x 784: the app, the authorisation service and the card processor.
- The ledger and the authorisation service are one row, and the merchant and the card processor are one row. So each of the 4 pairs of rails is straight (SDC092).
- The capture has no reply. Its rail goes from the card processor to the bottom of the ledger. The release of the sweeper goes into the top of the ledger. So the amount tags of both are in the window of a phone.
- The ledger is the first actor. The camera of a phone reads the actors in order (CAM-14), so the window stays on the ledger at `swept`.
- The merchant is 216 px below the ledger. So at 375 px its chip is whole when the window has the ledger (RSP-10).
- `transfer-passes` starts when the capture leaves the card processor (`capture-forwarded`). So `capture-late` ends at the card processor, and the window of a phone has a full box there, also in Compare mode.
- The amount tag beside the card processor ends before the label of the zone "External parties" at scale 0.72 (x 784, not more).
- Each box ends before x 997, the right edge of the window at 768 px.
- The sweeper is only in the runs of the design `hold-reference`. The other runs do not draw it.
- The ledger table shows the key, `status` and `amount` (K-7). It names no columns.
- Each packet label is a full word: `AUTHORISE`, `READ BALANCE`, `BALANCE`, `APPROVED`, `HOLD`, `HELD`, `CAPTURE`, `TRANSFER`, `POSTED`, `REFUSED`, `DONE`, `RELEASE`.

Decisions:

- **Zones (ST-10).** The merchant and the card processor are external parties. The authorisation service and the sweeper are in Data, because they are in the row and the column of the ledger. A zone for services between the 2 rows has no space with straight rails. The lesson teaches no zone boundary. The SME can object to this.
- **Two invariants, not three.** The model has a third: "The ledger balance equals the sum of the postings". It holds in each run. With 3 rows, the controls are below the edge of a window of 1280 x 800 px, and INV-2 puts only 2 rows side by side. The golden traces check the third invariant.
- **The name "Account ledger" (ST-12).** The node shows rows, not `Dr` and `Cr`. The plan of batch 26 gives the name, and the node is the book of record of the balance. The model checks the journal and does not show it. This is an exception to ST-12. The Design reviewer accepted it (#427).
- **The name "Authorisation".** "Authorisation service" has 21 characters, and the limit is 20 (SDC093). The cards say "authorisation service".

## State words

`posted`, `held` and `free` are the words of the 3 balance rows. `held`, `captured` and `expired` are the words of the hold. `waiting`, `authorised` and `capture-sent` are the words of the merchant. `waiting`, `done` and `rejected` are the words of the app.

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

| #     | Step                                  | Scenario               | Marker              | Shows                                                                                                      | App view                                        |
| ----- | ------------------------------------- | ---------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 1     | `stakes`                              | `no-hold-quiet`        | `authorise-sent`    | The 3 balance rows; `AUTHORISE` to the processor and on; `READ BALANCE` to the ledger                      | Ready to pay                                    |
| 2     | `reads`                               | `no-hold-quiet`        | `balance-read`      | `BALANCE` 500.00 EUR; `APPROVED` back to the merchant                                                      | The same                                        |
| 3     | `good-day`                            | `no-hold-quiet`        | `capture-sent`      | `CAPTURE` 118.40 EUR into the ledger; the rows change to 381.60 EUR                                        | Payment taken 118.40 EUR                        |
| 4     | `no-record`                           | `no-hold-two-channels` | `approved`          | As steps 1 and 2. The rows do not change                                                                   | Ready to pay                                    |
| 5     | `capture-late`                        | `no-hold-two-channels` | `capture-sent`      | `CAPTURE` from the merchant to the card processor                                                          | The same                                        |
| 6     | `transfer-passes`                     | `no-hold-two-channels` | `capture-forwarded` | `CAPTURE` leaves; `TRANSFER` 450.00 EUR, the rows change to 50.00 EUR, `POSTED`, `DONE`; `CAPTURE` arrives | Paid 450.00 EUR                                 |
| 7     | `overdrawn`                           | `no-hold-two-channels` | `capture-posted`    | The rows change to −68.40 EUR. The first invariant is violated                                             | Payment taken 450.00 and 118.40 EUR             |
| 8     | `hold`                                | `hold-two-channels`    | `approved`          | `HOLD`, the row `auth-1`, held 120.00 EUR, available 380.00 EUR, `HELD`                                    | Pending 120.00 EUR                              |
| 9     | `refused`                             | `hold-two-channels`    | `capture-sent`      | `CAPTURE` stops on its rail; `TRANSFER`, `REFUSED`; the app is `rejected`                                  | Payment failed 450.00 EUR                       |
| 10    | `captured`                            | `hold-two-channels`    | `capture-posted`    | `auth-1` is `captured`; the rows change to 381.60 EUR                                                      | Payment taken 118.40 EUR                        |
| 11    | `by-amount`                           | `hold-amount-match`    | `approved`          | As step 8                                                                                                  | Pending 120.00 EUR                              |
| 12    | `orphan`                              | `hold-amount-match`    | `capture-sent`      | `CAPTURE` into the ledger; `auth-1` stays `held`; available 261.60 EUR. The second invariant is violated   | Payment taken 118.40 EUR and pending 120.00 EUR |
| 13    | `options`                             | `hold-amount-match`    | `capture-sent`      | Still                                                                                                      | The same                                        |
| 14    | `expiry`                              | `hold-late-capture`    | `approved`          | As step 8                                                                                                  | Pending 120.00 EUR                              |
| 15    | `swept`                               | `hold-late-capture`    | `capture-sent`      | `CAPTURE` stops on its rail; `RELEASE` from the sweeper; `auth-1` is `expired`; available 500.00 EUR       | Ready to pay                                    |
| 16    | `late-transfer`                       | `hold-late-capture`    | `transfer-sent`     | `TRANSFER`, the rows change to 50.00 EUR, `POSTED`, `DONE`; `CAPTURE` arrives                              | Paid 450.00 EUR                                 |
| 17    | `late-capture`                        | `hold-late-capture`    | `hold-not-found`    | The rows change to −68.40 EUR. The first invariant is violated                                             | Payment taken 450.00 and 118.40 EUR             |
| 18    | `costs`                               | `hold-late-capture`    | `hold-not-found`    | Still                                                                                                      | The same                                        |
| 19-24 | `when-not`, `audit`, the decide steps | `hold-two-channels`    | `capture-posted`    | Stills                                                                                                     | Payment taken 118.40 EUR                        |

The phone shows what the app tells the customer (PANE-7). At steps 4 to 6 it shows no hold, and the hotel has an approval. At step 12 it shows 2 lines for one payment. The card says the difference each time.

## Known gaps

- At 375 px with reduced motion, the amount tag of the transfer is cut after "450.00" at step 16. The window has the full ledger at that time. The card and the app view give the amount.
- At 375 px with reduced motion, the window cuts 4 px of the left border of the ledger at steps 2, 4, 8, 11 and 14. All its text is whole.
- At 375 px, steps 6 and 9 end at the app, which is the last receiver. The ledger does not change in step 9. In step 6 it changes to 50.00 EUR: the window shows this before it goes to the app, and the first invariant and the card give the amount. Step 5 ends at the card processor.
- At 375 px, a still shows the top left of the scene: the sweeper and the top of the ledger (RSP-7).
- At steps 3, 6, 9, 12 and 15, the order number of the capture is at the right of the authorisation service, far from its rail. D2 has the same gap. A correction needs player code.
- In Compare mode, a step whose marker one of the 2 runs does not have says so in the card: steps 17 and 18. No run of that pair has a capture with no hold.
- On a cloud page, the sweeper box has the name of the scheduler service. The scheduler only starts the sweeper code, and the table under the scene says so.

## Captures

Each step at 375, 768 and 1280 px, Compare mode at 1280 px, the full screen view and the cloud pages: `/mnt/project-files/batch26/b5/final/` (reduced motion, the end of each step).
