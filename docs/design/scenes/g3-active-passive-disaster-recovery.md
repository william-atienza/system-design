# G3 Active-passive disaster recovery: scene and motion specification

Owner: P1-107, then P1-289 (Motion and Visual Designer). Status: built and published, `unreviewed` (P1-110.G3, P1-292).

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). The payment router is drawn as its parts. The [design record](../../plan/research/payment-router-parts.md) says why. G4 uses the same app, forwarder and regions. Its Region B is 144 nearer.

Sources:

- The script: [`lessons/g3-active-passive-disaster-recovery/`](../../../lessons/g3-active-passive-disaster-recovery/), with 27 steps and seven runs.
- The model: [`dr-active-passive`](../../models/dr-active-passive.md).

## Layout

| Actor id      | Name on the node    | Icon          | Zone     | Kind                         | Centre x, y |
| ------------- | ------------------- | ------------- | -------- | ---------------------------- | ----------- |
| `app`         | Mobile app          | `mobile-app`  | customer | node                         | 200, 64     |
| `forwarder`   | Forwarder           | `api-gateway` | services | store, table `routes`, 1 row | 200, 264    |
| `controller`  | Failover controller | `worker`      | services | node                         | 496, 384    |
| `lease-store` | Lease store         | `database`    | services | node                         | 784, 384    |
| `region-a`    | Region A            | `database`    | data     | store, table `payments`      | 200, 552    |
| `region-b`    | Region B            | `database`    | data     | store, table `payments`      | 944, 552    |

- **Request path**: 6 rails, `sync`. The pair between Forwarder and Region B has one bend (NEP-18 rule 3a). The other pairs are straight.
- **Copies**: `COPY`, `ACK` and `LATE` have straight rails between the two regions (`replication`).
- **Control path**: `FAIL`, `DENY` and `LEAD`, `async`. `FAIL` leaves the bottom of Forwarder between the two rails of the pair. `DENY` and `LEAD` leave the bottom of Failover controller together, and enter the side of a region 24 px below its top (NEP-18 rule 3b).
- **Controller at y 384.** The design record had 388, which is not on the grid. With 384, the box is 52 px above a region of three rows, and `FAIL` bends 12 px below Forwarder.
- **Lease store.** It is a node with no table: a table does not fit between Failover controller and the rail to Region B. Its chip shows the epoch. It is in the services zone, beside the box that writes to it (ST-10).
- **No rail** for the write to Lease store and for the new route. Forwarder has a pair or a rail on three sides, so a rail for the new route has no place. The two changes show in place: the chip and the row (ST-17).
- The tables of the regions show `balance`, then `status`. A run has three rows at most. The table of Forwarder shows `region`, then `epoch`.
- The page shows two of the three invariants. They are "Each paid payment is in the primary" and "Payments are back within the RTO". With a third row, the deck is under the window at 1280 by 800 px (INV-2).
- Each packet label has four letters or fewer: `PAY`, `POST`, `OK`, `NO`, `PAID`, `COPY`, `ACK`, `LATE`, `FAIL`, `DENY`, `LEAD`.

```toml
[scene]
actors = [
  { id = "app", name = "Mobile app", icon = "mobile-app", zone = "customer", x = 200, y = 64 },
  { id = "forwarder", name = "Forwarder", icon = "api-gateway", zone = "services", x = 200, y = 264, columns = [{ table = "routes", fields = ["region", "epoch"] }] },
  { id = "controller", name = "Failover controller", icon = "worker", zone = "services", x = 496, y = 384 },
  { id = "lease-store", name = "Lease store", icon = "database", zone = "services", x = 784, y = 384 },
  { id = "region-a", name = "Region A", icon = "database", zone = "data", x = 200, y = 552, columns = [{ table = "payments", fields = ["balance", "status"] }] },
  { id = "region-b", name = "Region B", icon = "database", zone = "data", x = 944, y = 552, columns = [{ table = "payments", fields = ["balance", "status"] }] },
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
  { id = "forwarder-to-controller", from = "forwarder", to = "controller", style = "async" },
  { id = "controller-to-region-a", from = "controller", to = "region-a", style = "async" },
  { id = "controller-to-region-b", from = "controller", to = "region-b", style = "async" },
]
```

## State words

`waiting`, `done`, `timeout` and `crashed` have a role. `up`, `standby`, `primary`, `fenced`, `epoch-1` and `epoch-2` have none: the chip is ink (K-10).

## Runs

| Scenario         | Played by             | Set                                                                       | What it shows                                      |
| ---------------- | --------------------- | ------------------------------------------------------------------------- | -------------------------------------------------- |
| `good`           | stakes, naive         | `unfenced`, 1 payment                                                     | The copy arrives 300 ms after the row              |
| `slow-unfenced`  | break                 | `unfenced`; `delay` on `forwarder-to-region-a`, `nth` 2, `by` 300 ms      | Two primaries: each region shows 260.00 EUR        |
| `slow-fenced`    | fix, when-not, decide | `fenced`, the same fault                                                  | Region A replies `NO`. Region B has 140.00 EUR     |
| `long-wait-one`  | alternatives          | `fenced`, `failover-after` 600 ms, 1 payment; `delay` with `nth` 1        | No failover. One packet of each kind               |
| `long-wait-slow` | Compare mode only     | `fenced`, `failover-after` 600 ms, the same fault as the fix              | No failover, with the three payments               |
| `region-back`    | trade-offs            | `fenced`; `crash-before-commit` on `region-a`, `nth` 3, restart at 800 ms | 250 ms of lost data, a stop of 400 ms, then `LATE` |
| `long-wait`      | compliance            | `fenced`, `failover-after` 600 ms; the same crash with no restart         | A stop of 1,200 ms: 700 ms over the RTO            |

Compare mode puts `slow-unfenced` beside `slow-fenced`. Their steps use the markers `start`, `router-timeout` and `service-back`, which the two runs have. Only the fix has `pay-retried`. At step 11 the fix plays its retry. The card says that the naive run does not have this step. In the alternatives part, Compare mode puts the fix beside `long-wait-slow`.

The alternatives part plays `long-wait-one`, not `long-wait-slow`. With three payments, four packets rest in a stack at the end of step 14. Three of them are off the rail.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #      | Step                   | Scenario        | Marker           | Shows                                                                                                       |
| ------ | ---------------------- | --------------- | ---------------- | ----------------------------------------------------------------------------------------------------------- |
| 1      | `stakes`               | `good`          | `start`          | The route and `EPOCH 1`; `PAY`, `POST`                                                                      |
| 2      | `two-regions`          | `good`          | `posted`         | The row, `OK`, `PAID`; then `COPY`, the row on region B, `ACK`                                              |
| 3      | `router-parts`         | `good`          | `posted`         | Still: the card has the table of the three parts                                                            |
| 4      | `slow-link`            | `slow-unfenced` | `start`          | `pay-1` complete; the `POST` of `pay-2` waits on its rail                                                   |
| 5      | `failover`             | `slow-unfenced` | `router-timeout` | `TIMEOUT`, `FAIL`, `EPOCH 2`, `LEAD`, `PRIMARY`, the new route; `POST` of `pay-3` to region B               |
| 6      | `two-primaries`        | `slow-unfenced` | `service-back`   | Row `pay-3` on region B; row `pay-2` on region A; 3 times `PAID`                                            |
| 7      | `fence`                | `slow-fenced`   | `start`          | As step 4                                                                                                   |
| 8      | `fence-first`          | `slow-fenced`   | `router-timeout` | `TIMEOUT`, `FAIL`, `EPOCH 2`, `DENY`, `FENCED`                                                              |
| 9      | `promote`              | `slow-fenced`   | `lead-sent`      | `LEAD`, `PRIMARY`, the new route; `PAY` and `POST` of `pay-3`                                               |
| 10     | `refused`              | `slow-fenced`   | `service-back`   | Row `pay-3` on region B; `OK`, `PAID`; the late `POST`; `NO`                                                |
| 11     | `retried`              | `slow-fenced`   | `pay-retried`    | `PAY` again; row `pay-2` on region B; `OK`, `PAID`                                                          |
| 12     | `build`                | `slow-fenced`   | `service-back`   | Still: the end of the fix. The card has the build table                                                     |
| 13     | `alt-long-wait`        | `long-wait-one` | `start`          | `PAY`; the `POST` is 300 ms late                                                                            |
| 14, 15 | The alternatives       | `long-wait-one` | `posted`         | The row, `OK`, `PAID`; `COPY`, `ACK`; step 15 is still                                                      |
| 16     | `before-crash`         | `region-back`   | `start`          | Two rows on region A, one on region B; `CRASHED`                                                            |
| 17     | `lost`                 | `region-back`   | `region-crashed` | `TIMEOUT`, `FAIL`, `EPOCH 2`; `DENY` is lost; `LEAD`; `PRIMARY` on region B, which has one row              |
| 18     | `back`                 | `region-back`   | `pay-retried`    | `PAY` again, row `pay-3` on region B, `PAID`; region A `UP`; `DENY` again                                   |
| 19, 20 | `recovered`, `costs`   | `region-back`   | `fenced`         | `FENCED`; `LATE`; row `pay-2` on region B; `ACK`; step 20 is still                                          |
| 21     | `when-not`             | `slow-fenced`   | `service-back`   | Still: the end of the fix                                                                                   |
| 22     | `failover-test`        | `long-wait`     | `start`          | As step 16; then `PAY` again, and a lost `POST`                                                             |
| 23, 24 | `test-result`, `audit` | `long-wait`     | `router-timeout` | `TIMEOUT`, `FAIL`, `EPOCH 2`; a lost `DENY`; `LEAD`; `PRIMARY`; row `pay-3`, `OK`, `PAID`; step 24 is still |
| 25-27  | The decide steps       | `slow-fenced`   | `service-back`   | Stills: the end of the fix                                                                                  |

The design record had 25 steps. The build adds `router-parts`: the owner asked if the audience understands the names of the parts. The record also had `refused` and `retried` in one step at `write-refused`. The build keeps the two steps. Step 23 starts at `router-timeout`, not at `region-crashed`: with the lost `POST` in the same step, the window at 375 px cuts it (RSP-10). The stills of the fix need `service-back`, which the two runs of Compare mode have. A step must use this marker before a still can (SDC104). Each step then has four messages or fewer, except step 6.

## Known gaps

- At 375 px, step 9 ends on Region B. The new route in Forwarder is not in the window. Step 10 shows it.
- In step 18, region A shows `UP` for 180 ms before it gets `DENY`. It takes no write in that time. The card says so.
- In Compare mode, steps 6 to 10 show the fix before its retry. Step 11 has the full run: 730 ms, 20 messages.
- In Compare mode, steps 22 to 24 show the break and the fix, not the run with the wait of 600 ms. The text of the card is about that run.
- The two regions can have a different height in one run. `DENY` and `LEAD` then end at different heights.

## Captures

Each step at 375, 768 and 1280 px, and Compare mode at 768 and 1280 px: `router-parts/built/` in the project files (reduced motion, the end of each step).
