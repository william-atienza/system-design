# G4 Active-active regions: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: built, `draft` (batch 21 lane B). The wiring is P1-110.G4.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). The actors, their names, icons and places are those of [G3](g3-active-passive-disaster-recovery.md).

Sources:

- The script: [`lessons/g4-active-active-regions/`](../../../lessons/g4-active-active-regions/), with 19 steps and four runs.
- The model: [`dr-active-active`](../../models/dr-active-active.md).

## Layout

| Actor id   | Name on the node | Icon          | Zone     | Kind  | Centre x, y |
| ---------- | ---------------- | ------------- | -------- | ----- | ----------- |
| `app`      | Mobile app       | `mobile-app`  | customer | node  | 200, 64     |
| `router`   | Payment router   | `api-gateway` | services | node  | 200, 232    |
| `region-a` | Region A         | `database`    | data     | store | 200, 496    |
| `region-b` | Region B         | `database`    | data     | store | 784, 496    |

- The pair between Payment router and Region B has one bend (NEP-18 rule 3a). The other three pairs are straight.
- The two regions are in one row, so `COPY` and `ACK` have straight rails (`replication`). The other six rails are `sync`.
- Each table shows `balance`, then `status`. A run has two rows at most in a region.
- Each packet label has four letters or fewer: `PAY`, `POST`, `OK`, `NO`, `PAID`, `COPY`, `ACK`.

## State words

`waiting`, `done`, `unknown` and `down` have a role. The model has no other state word.

## Runs

| Scenario      | Played by                                       | Set                                                               | What it shows                                        |
| ------------- | ----------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------- |
| `good`        | stakes, naive                                   | `nearest`, 1 payment                                              | The copy leaves 150 ms after the row                 |
| `two-debits`  | break                                           | `nearest`                                                         | Two debits: each region shows -100.00 EUR            |
| `home-region` | fix, alternatives, when-not, compliance, decide | `home`                                                            | Region A rejects `pay-2`. Each region has 200.00 EUR |
| `home-down`   | trade-offs                                      | `home`, 3 payments of 200.00 EUR; `dependency-down` on `region-a` | `acc-1` has no reply at 1,500 ms                     |

Compare mode puts `two-debits` beside `home-region`. Their steps use the markers `start`, `paid` and `copied`, which the two runs have.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #     | Step                                  | Scenario      | Marker        | Shows                                                                |
| ----- | ------------------------------------- | ------------- | ------------- | -------------------------------------------------------------------- |
| 1     | `stakes`                              | `good`        | `start`       | `PAY`, `POST`                                                        |
| 2     | `two-regions`                         | `good`        | `posted`      | The row, `OK`, `PAID`; then `COPY`, the row on region B, `ACK`       |
| 3     | `first-debit`                         | `two-debits`  | `start`       | Row `pay-1` on region A, `OK`                                        |
| 4     | `second-debit`                        | `two-debits`  | `paid`        | `PAID`; `pay-2` to region B, its row, `PAID`; `COPY` leaves region A |
| 5     | `overdrawn`                           | `two-debits`  | `copied`      | The two copies: a second row in each region, -100.00 EUR             |
| 6     | `home`                                | `home-region` | `start`       | As step 3                                                            |
| 7     | `sent-home`                           | `home-region` | `paid`        | `POST` of `pay-2` to region A; the row `rejected`; `NO`              |
| 8     | `rejected`                            | `home-region` | `copied`      | Row `pay-1` on region B; `NO` to the app; `ACK`                      |
| 9, 10 | The alternatives                      | `home-region` | `copied`      | Stills                                                               |
| 11    | `home-down`                           | `home-down`   | `start`       | `DOWN` on region A; two lost `POST`; `POST` of `pay-3` to region B   |
| 12    | `no-reply`                            | `home-down`   | `posted`      | Row `pay-3`, `PAID`; four lost `POST`; two lost `COPY`               |
| 13    | `unknown`                             | `home-down`   | `answer-late` | `UNKNOWN` on the app; two lost `COPY`                                |
| 14    | `costs`                               | `home-down`   | `answer-late` | Still                                                                |
| 15-19 | `when-not`, `audit`, the decide steps | `home-region` | `copied`      | Stills                                                               |

The last step of `home-down` ends with the app `unknown` and region A `down`: the state of the model.

## Known faults

- As in G3: when `ACK` rests at Region A, its amount tag is on the last 8 px of the first row, and it covers the last letter of `posted` (steps 2 and 5).
- Steps 12 and 13: the tags of the lost `COPY` rest at the left side of Region B. They cover the heading `KEY` and the first letters of `pay-3`. The balance and the status are whole. The still of step 14 shows the row with no tag.
- Step 12: the tags of the four lost `POST` are in one column below Payment router, and two of them overlap.

The correction is in the player (the place of a tag at the side of a table, and of lost packets on one rail). It is not in this slice.

## Captures

Each step at 375, 768 and 1280 px, and Compare mode at 1280 px: `/mnt/project-files/batch21/g4/` (reduced motion, the end of each step).
