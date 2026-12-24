# G3 Active-passive disaster recovery: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: built and published, `unreviewed` (P1-110.G3).

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). The places are those of [C1](c1-replication-and-rpo.md). G4 uses the same four actors at the same places.

Sources:

- The script: [`lessons/g3-active-passive-disaster-recovery/`](../../../lessons/g3-active-passive-disaster-recovery/), with 24 steps and seven runs.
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
- Each table shows `balance`, then `status`. A run has three rows at most.
- The page shows two of the three invariants. They are "Each paid payment is in the primary" and "Payments are back within the RTO". With a third row, the deck is under the window at 1280 by 800 px (INV-2).
- Each packet label has four letters or fewer: `PAY`, `POST`, `OK`, `NO`, `PAID`, `COPY`, `ACK`, `LATE`.

## State words

`waiting`, `done`, `timeout` and `crashed` have a role. `up`, `standby`, `primary` and `fenced` have none: the chip is ink (K-10).

## Runs

| Scenario         | Played by             | Set                                                                       | What it shows                                      |
| ---------------- | --------------------- | ------------------------------------------------------------------------- | -------------------------------------------------- |
| `good`           | stakes, naive         | `unfenced`, 1 payment                                                     | The copy arrives 300 ms after the row              |
| `slow-unfenced`  | break                 | `unfenced`; `delay` on `router-to-region-a`, `nth` 2, `by` 300 ms         | Two primaries: each region shows 260.00 EUR        |
| `slow-fenced`    | fix, when-not, decide | `fenced`, the same fault                                                  | Region A replies `NO`. Region B has 140.00 EUR     |
| `long-wait-one`  | alternatives          | `fenced`, `failover-after` 600 ms, 1 payment; `delay` with `nth` 1        | No failover. One packet of each kind               |
| `long-wait-slow` | Compare mode only     | `fenced`, `failover-after` 600 ms, the same fault as the fix              | No failover, with the three payments               |
| `region-back`    | trade-offs            | `fenced`; `crash-before-commit` on `region-a`, `nth` 3, restart at 800 ms | 250 ms of lost data, a stop of 400 ms, then `LATE` |
| `long-wait`      | compliance            | `fenced`, `failover-after` 600 ms; the same crash with no restart         | A stop of 1,200 ms: 700 ms over the RTO            |

Compare mode puts `slow-unfenced` beside `slow-fenced`. Their steps use the markers `start`, `router-timeout` and `service-back`, which the two runs have. Only the fix has `pay-retried`. At step 9 the fix plays its retry. The card says that the naive run does not have this step. In the alternatives part, Compare mode puts the fix beside `long-wait-slow`.

The alternatives part plays `long-wait-one`, not `long-wait-slow`. With three payments, four packets rest in a stack at the end of step 11. Three of them are off the rail.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #      | Step                   | Scenario        | Marker           | Shows                                                              |
| ------ | ---------------------- | --------------- | ---------------- | ------------------------------------------------------------------ |
| 1      | `stakes`               | `good`          | `start`          | `PAY`, `POST`                                                      |
| 2      | `two-regions`          | `good`          | `posted`         | The row, `OK`, `PAID`; then `COPY`, the row on region B, `ACK`     |
| 3      | `slow-link`            | `slow-unfenced` | `start`          | `pay-1` complete; the `POST` of `pay-2` waits on its rail          |
| 4      | `failover`             | `slow-unfenced` | `router-timeout` | `TIMEOUT`; `PRIMARY` on region B; `POST` of `pay-3` to region B    |
| 5      | `two-primaries`        | `slow-unfenced` | `service-back`   | Row `pay-3` on region B; row `pay-2` on region A; 3 times `PAID`   |
| 6      | `fence`                | `slow-fenced`   | `start`          | As step 3                                                          |
| 7      | `fence-first`          | `slow-fenced`   | `router-timeout` | `TIMEOUT`; `FENCED` on region A; `PRIMARY` on region B             |
| 8      | `refused`              | `slow-fenced`   | `service-back`   | Row `pay-3` on region B; `OK`, `PAID`; the late `POST`; `NO`       |
| 9      | `retried`              | `slow-fenced`   | `pay-retried`    | `PAY` again; row `pay-2` on region B; `OK`, `PAID`                 |
| 10     | `alt-long-wait`        | `long-wait-one` | `start`          | `PAY`; the `POST` is 300 ms late                                   |
| 11, 12 | The alternatives       | `long-wait-one` | `posted`         | The row, `OK`, `PAID`; `COPY`, `ACK`; step 12 is still             |
| 13     | `before-crash`         | `region-back`   | `start`          | Two rows on region A, one on region B; `CRASHED`                   |
| 14     | `lost`                 | `region-back`   | `region-crashed` | `TIMEOUT`; `PRIMARY` on region B, which has one row                |
| 15     | `back`                 | `region-back`   | `pay-retried`    | `PAY` again, row `pay-3` on region B, `PAID`; region A `UP`        |
| 16, 17 | `recovered`, `costs`   | `region-back`   | `fenced`         | `FENCED`; `LATE`; row `pay-2` on region B; `ACK`; step 17 is still |
| 18     | `when-not`             | `slow-fenced`   | `service-back`   | Still: the end of the fix                                          |
| 19     | `failover-test`        | `long-wait`     | `start`          | As step 13                                                         |
| 20, 21 | `test-result`, `audit` | `long-wait`     | `region-crashed` | A lost `POST`; `TIMEOUT`; `PRIMARY`; row `pay-3`; step 21 is still |
| 22-24  | The decide steps       | `slow-fenced`   | `service-back`   | Stills: the end of the fix                                         |

## Known gaps

- At 375 px, step 7 ends on Region B (`PRIMARY`), which changes last. The `FENCED` chip of Region A is not in the window. Step 8 shows it.
- In step 15, region A shows `UP` for 180 ms before it shows `FENCED`. The fence is active from the failover. The card says so.
- In Compare mode, steps 5 to 8 show the fix before its retry. The table then gives the fix one message and one write less. Step 9 has the full run: 730 ms, 17 messages, 4 writes.

## Captures

Each step at 375, 768 and 1280 px, and Compare mode at 1280 px: `/mnt/project-files/batch21/g3/` (reduced motion, the end of each step). The Compare captures are of the window, after the crossfade.
