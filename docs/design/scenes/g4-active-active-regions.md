# G4 Active-active regions: scene and motion specification

Owner: P1-107, then P1-289 (Motion and Visual Designer). Status: built and published, `unreviewed` (P1-110.G4, P1-292).

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). The app, the forwarder and the regions are those of [G3](g3-active-passive-disaster-recovery.md), at the same places, but Region B is 136 nearer. With less space, a `CONFIRM` at step 5 rests far from its rail at 1280 px. At x 816, the window at 768 px cuts Region A at step 5. At x 944, the window at 375 px cuts the chip of Region A when a `COPY` is lost (RSP-10). G4 has no failover controller and no lease store: its model moves no account.

Sources:

- The script: [`lessons/g4-active-active-regions/`](../../../lessons/g4-active-active-regions/), with 20 steps and four runs.
- The model: [`dr-active-active`](../../models/dr-active-active.md).

## Layout

| Actor id    | Name on the node | Icon          | Zone     | Kind                    | Centre x, y |
| ----------- | ---------------- | ------------- | -------- | ----------------------- | ----------- |
| `app`       | Mobile app       | `mobile-app`  | customer | node                    | 200, 64     |
| `forwarder` | Forwarder        | `api-gateway` | services | store, table `routes`   | 200, 264    |
| `region-a`  | Region A         | `database`    | data     | store, table `payments` | 200, 552    |
| `region-b`  | Region B         | `database`    | data     | store, table `payments` | 808, 552    |

- The pair between Forwarder and Region B has one bend (NEP-18 rule 3a). The other three pairs are straight.
- The two regions are in one row, so `COPY` and `CONFIRM` have straight rails (`replication`). The other six rails are `sync`.
- The table of Forwarder shows the rule of the run. The naive runs have one row: `all`, `nearest`. The fix has one row for each account: `acc-1` to `region-a`, `acc-2` to `region-b`. It has one field, so the scene names no columns.
- Each table of a region shows `balance`, then `status`. A run has two rows at most in a region.
- Each packet label is a full word: `PAY`, `POST`, `OK`, `NO`, `PAID`, `COPY`, `CONFIRM`.

```toml
[scene]
actors = [
  { id = "app", name = "Mobile app", icon = "mobile-app", zone = "customer", x = 200, y = 64 },
  { id = "forwarder", name = "Forwarder", icon = "api-gateway", zone = "services", x = 200, y = 264 },
  { id = "region-a", name = "Region A", icon = "database", zone = "data", x = 200, y = 552, columns = [{ table = "payments", fields = ["balance", "status"] }] },
  { id = "region-b", name = "Region B", icon = "database", zone = "data", x = 808, y = 552, columns = [{ table = "payments", fields = ["balance", "status"] }] },
]
edges = [
  { id = "app-to-forwarder", from = "app", to = "forwarder", style = "sync" },
  { id = "forwarder-to-app", from = "forwarder", to = "app", style = "sync" },
  { id = "forwarder-to-region-a", from = "forwarder", to = "region-a", style = "sync" },
  { id = "region-a-to-forwarder", from = "region-a", to = "forwarder", style = "sync" },
  { id = "region-a-to-region-b", from = "region-a", to = "region-b", style = "replication" },
  { id = "region-b-to-region-a", from = "region-b", to = "region-a", style = "replication" },
  { id = "forwarder-to-region-b", from = "forwarder", to = "region-b", style = "sync" },
  { id = "region-b-to-forwarder", from = "region-b", to = "forwarder", style = "sync" },
]
```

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

| #     | Step                                  | Scenario      | Marker        | Shows                                                                                                 |
| ----- | ------------------------------------- | ------------- | ------------- | ----------------------------------------------------------------------------------------------------- |
| 1     | `stakes`                              | `good`        | `start`       | `PAY`, `POST`                                                                                         |
| 2     | `two-regions`                         | `good`        | `posted`      | The row, `OK`, `PAID`; then `COPY`, the row on region B, `CONFIRM`                                    |
| 3     | `first-debit`                         | `two-debits`  | `start`       | Row `pay-1` on region A, `OK`                                                                         |
| 4     | `second-debit`                        | `two-debits`  | `paid`        | `PAID`; `pay-2` to region B, its row, `PAID`; `COPY`, a second row on region B, -100.00 EUR           |
| 5     | `overdrawn`                           | `two-debits`  | `overdrawn`   | `CONFIRM`; `COPY`, a second row on region A, -100.00 EUR; `CONFIRM`                                   |
| 6     | `home`                                | `home-region` | `start`       | As step 3                                                                                             |
| 7     | `sent-home`                           | `home-region` | `paid`        | `POST` of `pay-2` to region A; the row `rejected`; `NO`, `NO`; `COPY`, the row on region B, `CONFIRM` |
| 8     | `agree`                               | `home-region` | `paid`        | Still                                                                                                 |
| 9, 10 | The alternatives                      | `home-region` | `paid`        | Stills                                                                                                |
| 11    | `home-down`                           | `home-down`   | `start`       | `DOWN` on region A; two lost `POST`; `POST` of `pay-3` to region B                                    |
| 12    | `other-home`                          | `home-down`   | `posted`      | Row `pay-3`, `OK`, `PAID`; one lost `COPY`                                                            |
| 13    | `no-reply`                            | `home-down`   | `pay-retried` | `PAY` two times; two lost `POST`                                                                      |
| 14    | `unknown`                             | `home-down`   | `answer-late` | `UNKNOWN` on the app; region A `UP`; `COPY`, the row on region A, `CONFIRM`                           |
| 15    | `costs`                               | `home-down`   | `answer-late` | Still                                                                                                 |
| 16-20 | `when-not`, `audit`, the decide steps | `home-region` | `paid`        | Stills                                                                                                |

The last step of `home-down` ends with the app `unknown` and region A `up`: the state of the model. The wait of 1,200 ms before a retry gives each payment one retry in 1,500 ms. So a rail has two lost packets at most.

## Known gaps

- In Compare mode, step 4 has the full run of the fix beside a part of the break. Step 5 has the two full runs.
- In Compare mode, steps 13 to 15 are not in the two runs. The card says so. Steps 11 and 12 show the text of the run with the region down, beside the two runs of the break and the fix.

## Captures

Each step at 375, 768 and 1280 px, and Compare mode at 768 and 1280 px: `router-parts/built/` in the project files (reduced motion, the end of each step).
