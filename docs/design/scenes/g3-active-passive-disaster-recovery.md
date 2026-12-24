# G3 Active-passive disaster recovery: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: built, `draft` (batch 21 lane B). The wiring is P1-110.G3.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). The places are those of [C1](c1-replication-and-rpo.md). G4 uses the same four actors at the same places.

Sources:

- The script: [`lessons/g3-active-passive-disaster-recovery/`](../../../lessons/g3-active-passive-disaster-recovery/), with 23 steps and six runs.
- The model: [`dr-active-passive`](../../models/dr-active-passive.md).

## Layout

| Actor id   | Name on the node | Icon          | Zone     | Kind  | Centre x, y |
| ---------- | ---------------- | ------------- | -------- | ----- | ----------- |
| `app`      | Mobile app       | `mobile-app`  | customer | node  | 200, 64     |
| `router`   | Payment router   | `api-gateway` | services | node  | 200, 232    |
| `region-a` | Region A         | `database`    | data     | store | 200, 496    |
| `region-b` | Region B         | `database`    | data     | store | 784, 496    |

- The pair between Payment router and Region B has one bend (NEP-18 rule 3a). The other three pairs are straight.
- The two regions are in one row, so `COPY`, `ACK` and `LATE` have straight rails (`replication`). The other six rails are `sync`.
- Each table shows `balance`, then `status`. A run has four rows at most.
- Each packet label has four letters or fewer: `PAY`, `POST`, `OK`, `NO`, `PAID`, `COPY`, `ACK`, `LATE`.

## State words

`waiting`, `done`, `timeout` and `crashed` have a role. `up`, `standby`, `primary` and `fenced` have none: the chip is ink (K-10).

## Runs

| Scenario         | Played by             | Set                                                                       | What it shows                                      |
| ---------------- | --------------------- | ------------------------------------------------------------------------- | -------------------------------------------------- |
| `good`           | stakes, naive         | `unfenced`, 1 payment                                                     | The copy arrives 300 ms after the row              |
| `slow-unfenced`  | break                 | `unfenced`; `delay` on `router-to-region-a`, `nth` 2, `by` 300 ms         | Two primaries: each region shows 260.00 EUR        |
| `slow-fenced`    | fix, when-not, decide | `fenced`, the same fault                                                  | Region A replies `NO`. Region B has 140.00 EUR     |
| `long-wait-slow` | alternatives          | `fenced`, `failover-after` 600 ms, the same fault                         | No failover                                        |
| `region-back`    | trade-offs            | `fenced`; `crash-before-commit` on `region-a`, `nth` 3, restart at 800 ms | 250 ms of lost data, a stop of 400 ms, then `LATE` |
| `long-wait`      | compliance            | `fenced`, `failover-after` 600 ms; the same crash with no restart         | A stop of 1,200 ms: 700 ms over the RTO            |

Compare mode puts `slow-unfenced` beside `slow-fenced`. Their steps use the markers `start`, `router-timeout` and `service-back`, which the two runs have.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #      | Step                   | Scenario         | Marker           | Shows                                                              |
| ------ | ---------------------- | ---------------- | ---------------- | ------------------------------------------------------------------ |
| 1      | `stakes`               | `good`           | `start`          | `PAY`, `POST`                                                      |
| 2      | `two-regions`          | `good`           | `posted`         | The row, `OK`, `PAID`; then `COPY`, the row on region B, `ACK`     |
| 3      | `slow-link`            | `slow-unfenced`  | `start`          | `pay-1` complete; the `POST` of `pay-2` waits on its rail          |
| 4      | `failover`             | `slow-unfenced`  | `router-timeout` | `TIMEOUT`; `PRIMARY` on region B; `POST` of `pay-3` to region B    |
| 5      | `two-primaries`        | `slow-unfenced`  | `service-back`   | Row `pay-3` on region B; row `pay-2` on region A; 3 times `PAID`   |
| 6      | `fence`                | `slow-fenced`    | `start`          | As step 3                                                          |
| 7      | `fence-first`          | `slow-fenced`    | `router-timeout` | `TIMEOUT`; `FENCED` on region A; `PRIMARY` on region B             |
| 8      | `refused`              | `slow-fenced`    | `service-back`   | Row `pay-3`; `NO`; `PAY` again; row `pay-2` on region B; `PAID`    |
| 9      | `alt-long-wait`        | `long-wait-slow` | `start`          | As step 3                                                          |
| 10, 11 | The alternatives       | `long-wait-slow` | `copied`         | Rows `pay-3` and `pay-2` on region A; the copies; step 11 is still |
| 12     | `before-crash`         | `region-back`    | `start`          | Two rows on region A, one on region B; `CRASHED`                   |
| 13     | `lost`                 | `region-back`    | `region-crashed` | `TIMEOUT`; `PRIMARY` on region B, which has one row                |
| 14     | `back`                 | `region-back`    | `pay-retried`    | `PAY` again, row `pay-3` on region B, `PAID`; region A `UP`        |
| 15, 16 | `recovered`, `costs`   | `region-back`    | `fenced`         | `FENCED`; `LATE`; row `pay-2` on region B; `ACK`; step 16 is still |
| 17     | `when-not`             | `slow-fenced`    | `service-back`   | Still                                                              |
| 18     | `failover-test`        | `long-wait`      | `start`          | As step 12                                                         |
| 19, 20 | `test-result`, `audit` | `long-wait`      | `region-crashed` | A lost `POST`; `TIMEOUT`; `PRIMARY`; row `pay-3`; step 20 is still |
| 21-23  | The decide steps       | `slow-fenced`    | `service-back`   | Stills                                                             |

## Known fault

When `ACK` rests at Region A, its amount tag is on the last 8 px of the first row. At 375 px it covers the last letter of `posted`. The balance is whole. The correction is in the player (the place of a tag at the right side of a table), and it is not in this slice.

## Captures

Each step at 375, 768 and 1280 px, and Compare mode at 1280 px: `/mnt/project-files/batch21/g3/` (reduced motion, the end of each step).
