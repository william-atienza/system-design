# G4 Active-active regions: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: built and published, `unreviewed` (P1-110.G4).

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). The actors, their names and icons are those of [G3](g3-active-passive-disaster-recovery.md). The places are those of G3 too, but Region B is 16 further right.

Sources:

- The script: [`lessons/g4-active-active-regions/`](../../../lessons/g4-active-active-regions/), with 20 steps and four runs.
- The model: [`dr-active-active`](../../models/dr-active-active.md).

## Layout

| Actor id   | Name on the node | Icon          | Zone     | Kind  | Centre x, y |
| ---------- | ---------------- | ------------- | -------- | ----- | ----------- |
| `app`      | Mobile app       | `mobile-app`  | customer | node  | 200, 64     |
| `router`   | Payment router   | `api-gateway` | services | node  | 200, 232    |
| `region-a` | Region A         | `database`    | data     | store | 200, 496    |
| `region-b` | Region B         | `database`    | data     | store | 800, 496    |

- The pair between Payment router and Region B has one bend (NEP-18 rule 3a). The other three pairs are straight.
- The two regions are in one row, so `COPY` and `ACK` have straight rails (`replication`). The other six rails are `sync`.
- Region B is at x 800, not 784. `COPY` to Region A and `ACK` to Region B then have a place on their rails at 1280 px (step 14). At x 832, the window at 768 px cuts Region B.
- Each table shows `balance`, then `status`. A run has two rows at most in a region.
- Each packet label has four letters or fewer: `PAY`, `POST`, `OK`, `NO`, `PAID`, `COPY`, `ACK`.

## State words

`waiting`, `done`, `unknown` and `down` have a role. `up` has none: the chip is ink (K-10).

## Runs

| Scenario      | Played by                                       | Set                                                                                                    | What it shows                                         |
| ------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| `good`        | stakes, naive                                   | `nearest`, 1 payment                                                                                   | The copy leaves 150 ms after the row                  |
| `two-debits`  | break                                           | `nearest`, `gap` 140 ms                                                                                | Two debits: each region shows -100.00 EUR             |
| `home-region` | fix, alternatives, when-not, compliance, decide | `home`, `gap` 140 ms                                                                                   | Region A rejects `pay-2`. Each region has 200.00 EUR  |
| `home-down`   | trade-offs                                      | `home`, 3 payments of 200.00 EUR, `retry-after` 1,200 ms; `dependency-down` on `region-a` for 1,550 ms | `acc-1` has no reply at 1,500 ms. Then region A is up |

Compare mode puts `two-debits` beside `home-region`. Steps 3, 4, 6 and 7 use the markers `start` and `paid`, which the two runs have. Only the break has `overdrawn`. So the fix is complete at step 4, and it does not move at step 5. Its numbers are those of the full run from step 4 on.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #     | Step                                  | Scenario      | Marker        | Shows                                                                                             |
| ----- | ------------------------------------- | ------------- | ------------- | ------------------------------------------------------------------------------------------------- |
| 1     | `stakes`                              | `good`        | `start`       | `PAY`, `POST`                                                                                     |
| 2     | `two-regions`                         | `good`        | `posted`      | The row, `OK`, `PAID`; then `COPY`, the row on region B, `ACK`                                    |
| 3     | `first-debit`                         | `two-debits`  | `start`       | Row `pay-1` on region A, `OK`                                                                     |
| 4     | `second-debit`                        | `two-debits`  | `paid`        | `PAID`; `pay-2` to region B, its row, `PAID`; `COPY`, a second row on region B, -100.00 EUR       |
| 5     | `overdrawn`                           | `two-debits`  | `overdrawn`   | `ACK`; `COPY`, a second row on region A, -100.00 EUR; `ACK`                                       |
| 6     | `home`                                | `home-region` | `start`       | As step 3                                                                                         |
| 7     | `sent-home`                           | `home-region` | `paid`        | `POST` of `pay-2` to region A; the row `rejected`; `NO`, `NO`; `COPY`, the row on region B, `ACK` |
| 8     | `agree`                               | `home-region` | `paid`        | Still                                                                                             |
| 9, 10 | The alternatives                      | `home-region` | `paid`        | Stills                                                                                            |
| 11    | `home-down`                           | `home-down`   | `start`       | `DOWN` on region A; two lost `POST`; `POST` of `pay-3` to region B                                |
| 12    | `other-home`                          | `home-down`   | `posted`      | Row `pay-3`, `OK`, `PAID`; one lost `COPY`                                                        |
| 13    | `no-reply`                            | `home-down`   | `pay-retried` | `PAY` two times; two lost `POST`                                                                  |
| 14    | `unknown`                             | `home-down`   | `answer-late` | `UNKNOWN` on the app; region A `UP`; `COPY`, the row on region A, `ACK`                           |
| 15    | `costs`                               | `home-down`   | `answer-late` | Still                                                                                             |
| 16-20 | `when-not`, `audit`, the decide steps | `home-region` | `paid`        | Stills                                                                                            |

The last step of `home-down` ends with the app `unknown` and region A `up`: the state of the model. The wait of 1,200 ms before a retry gives each payment one retry in 1,500 ms. So a rail has two lost packets at most.

## Known gaps

- Step 5 has three packets between the two regions, and the space has room for two. One packet rests beside its rail (A11Y-33). At 768 px and in Compare mode, two do.
- Step 14, at 768 px: `ACK` rests beside its rail.
- In Compare mode, step 4 has the full run of the fix beside a part of the break. Step 5 has the two full runs.
- In Compare mode, steps 13 to 15 are not in the two runs. The card says so. Steps 11 and 12 show the text of the run with the region down, beside the two runs of the break and the fix.

## Captures

Each step at 375, 768 and 1280 px, and Compare mode at 1280 px: `/mnt/project-files/batch21/g4-final/` (reduced motion, the end of each step).
