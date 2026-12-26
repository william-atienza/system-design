# B5 Holds, authorisations and available balance: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: built on a local page, not published. No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

Sources:

- The script: [`lessons/b5-holds-and-available-balance/`](../../../lessons/b5-holds-and-available-balance/), with 24 steps and six runs.
- The model: [`account-holds`](../../models/holds.md).

## Layout

| Actor id        | Name on the node | Icon               | Zone     | Kind  | Centre x, y |
| --------------- | ---------------- | ------------------ | -------- | ----- | ----------- |
| `merchant`      | Merchant         | `merchant-device`  | customer | node  | 160, 64     |
| `app`           | Mobile app       | `mobile-app`       | customer | node  | 560, 64     |
| `processor`     | Card processor   | `card-network`     | edge     | node  | 160, 176    |
| `authorisation` | Authorisation    | `payments-service` | edge     | node  | 560, 176    |
| `sweeper`       | Hold sweeper     | `scheduler`        | services | node  | 856, 288    |
| `ledger`        | Account ledger   | `ledger`           | data     | store | 560, 464    |

- The 2 paths into the bank are 2 columns. The card path is at x 160: the merchant, then the card processor. The app path is at x 560: the app, the authorisation service, then the ledger.
- The card processor and the authorisation service are one row. So each of the 4 pairs of rails is straight (SDC092).
- The capture has no reply. Its rail goes down from the card processor and enters the left side of the ledger (NEP-18 rule 3b). The release of the sweeper enters the right side.
- Each box ends before x 997, the right edge of the window at 768 px.
- The sweeper is only in the runs of the design `hold-reference`. The other runs do not draw it.
- The ledger table shows the key, `status` and `amount` (K-7). It names no columns.
- Each packet label has four letters or fewer: `AUT`, `RB`, `BAL`, `APP`, `HOLD`, `HELD`, `CAP`, `TRA`, `POS`, `REF`, `DONE`, `REL`.

Decisions:

- **Zones (ST-10).** The card processor and the authorisation service are in Edge: a message from outside enters the bank there. The merchant is in Customer. A row with the processor in External parties has no straight place: the processor needs a pair with the merchant and a pair with the authorisation service, and the app needs a pair with the authorisation service. The lesson teaches no zone boundary. The SME can object to this.
- **The name "Account ledger" (ST-12).** The node shows rows, not `Dr` and `Cr`. The plan of batch 26 gives the name, and the node is the book of record of the balance. The model checks the journal and does not show it. The Design reviewer rules on this.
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

| #     | Step                                  | Scenario               | Marker           | Shows                                                                                                | App view                                        |
| ----- | ------------------------------------- | ---------------------- | ---------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 1     | `stakes`                              | `no-hold-quiet`        | `authorise-sent` | The 3 balance rows; `AUT` to the processor and on; `RB` to the ledger                                | Ready to pay                                    |
| 2     | `reads`                               | `no-hold-quiet`        | `balance-read`   | `BAL` 500.00 EUR; `APP` back to the merchant                                                         | The same                                        |
| 3     | `good-day`                            | `no-hold-quiet`        | `capture-sent`   | `CAP` 118.40 EUR into the ledger; the rows change to 381.60 EUR                                      | Payment taken 118.40 EUR                        |
| 4     | `no-record`                           | `no-hold-two-channels` | `approved`       | As steps 1 and 2. The rows do not change                                                             | Ready to pay                                    |
| 5     | `capture-late`                        | `no-hold-two-channels` | `capture-sent`   | `CAP` stops on its rail                                                                              | The same                                        |
| 6     | `transfer-passes`                     | `no-hold-two-channels` | `transfer-sent`  | `TRA` 450.00 EUR, the rows change to 50.00 EUR, `POS`, `DONE`; `CAP` arrives                         | Paid 450.00 EUR                                 |
| 7     | `overdrawn`                           | `no-hold-two-channels` | `capture-posted` | The rows change to −68.40 EUR. The first invariant is violated                                       | Payment taken 450.00 and 118.40 EUR             |
| 8     | `hold`                                | `hold-two-channels`    | `approved`       | `HOLD`, the row `auth-1`, held 120.00 EUR, available 380.00 EUR, `HELD`                              | Pending 120.00 EUR                              |
| 9     | `refused`                             | `hold-two-channels`    | `capture-sent`   | `CAP` stops on its rail; `TRA`, `REF`; the app is `rejected`                                         | Payment failed 450.00 EUR                       |
| 10    | `captured`                            | `hold-two-channels`    | `hold-captured`  | `auth-1` is `captured`; the rows change to 381.60 EUR                                                | Payment taken 118.40 EUR                        |
| 11    | `by-amount`                           | `hold-amount-match`    | `approved`       | As step 8                                                                                            | Pending 120.00 EUR                              |
| 12    | `orphan`                              | `hold-amount-match`    | `capture-sent`   | `CAP` into the ledger; `auth-1` stays `held`; available 261.60 EUR. The second invariant is violated | Payment taken 118.40 EUR and pending 120.00 EUR |
| 13    | `options`                             | `hold-amount-match`    | `capture-sent`   | Still                                                                                                | The same                                        |
| 14    | `expiry`                              | `hold-late-capture`    | `approved`       | As step 8; `CAP` stops on its rail                                                                   | Pending 120.00 EUR                              |
| 15    | `swept`                               | `hold-late-capture`    | `sweep-started`  | `REL` from the sweeper; `auth-1` is `expired`; available 500.00 EUR                                  | Ready to pay                                    |
| 16    | `late-transfer`                       | `hold-late-capture`    | `transfer-sent`  | `TRA`, the rows change to 50.00 EUR, `POS`, `DONE`; `CAP` arrives                                    | Paid 450.00 EUR                                 |
| 17    | `late-capture`                        | `hold-late-capture`    | `hold-not-found` | The rows change to −68.40 EUR. The first invariant is violated                                       | Payment taken 450.00 and 118.40 EUR             |
| 18    | `costs`                               | `hold-late-capture`    | `hold-not-found` | Still                                                                                                | The same                                        |
| 19-24 | `when-not`, `audit`, the decide steps | `hold-two-channels`    | `hold-captured`  | Stills                                                                                               | Payment taken 118.40 EUR                        |

The phone shows what the app tells the customer (PANE-7). At steps 4 to 6 it shows no hold, and the hotel has an approval. At step 12 it shows 2 lines for one payment. The card says the difference each time.

## Known gaps

- At 375 px, the amount tag of the capture is cut at the left by about 2 characters at the end of steps 3, 6, 12 and 16. The tag of the release is cut at the right at step 15. The capture and the release enter a side of the ledger, and the window keeps the ledger whole. The card and the rows of the ledger give each amount.
- At 375 px with reduced motion, a step shows the end of its last message. At steps 8, 11 and 14 the window is then on the merchant, and the new rows of the ledger are out of the window. With motion, the window follows each packet (RSP-6). At step 9 the window is on the app, and the capture arrives out of the window.
- At 375 px, a still shows the top left of the scene: the merchant and the card processor (RSP-7).
- In Compare mode, a step whose marker one of the 2 runs does not have says so in the card: steps 2, 10, 15 and 17.
- On a cloud page, the sweeper box has the name of the scheduler service. The scheduler only starts the sweeper code, and the table under the scene says so.

## Captures

Each step at 375, 768 and 1280 px, Compare mode at 1280 px, the full screen view and the cloud pages: `/mnt/project-files/batch26/b5/` (reduced motion, the end of each step).
