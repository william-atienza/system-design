# E1 Circuit breaker and bulkhead: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: slice E1, single view and compare view.

This page fixes where each actor of the E1 lesson sits, and what each step lights and moves. It also says how the scene reads in reduced motion and on a phone. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/e1-circuit-breaker-bulkhead/`](../../../lessons/e1-circuit-breaker-bulkhead/), in the same pull request: 23 steps and five golden traces.
- The circuit breaker model (P1-07, `crates/sim-models/src/breaker.rs` on `main`, `breaker::MARKERS`) and its note, [`docs/models/breaker.md`](../../models/breaker.md).
- The design language: [`design-language.md`](../../design-language.md), [`kind-to-visual.md`](../../design-language/kind-to-visual.md) and [`tokens.md`](../../design-language/tokens.md).

The positions, the zone rules, the chip words, the accessible names, the order badges and the measured element counts on this page are the renderer's. The renderer of `main` at bd1a1fd drew each step from the five golden traces. See [Verification](#verification) for what was captured and what was not.

## The scene at a glance

```text
x:   0        200          520        720           1040     1200
                                                          CUSTOMER
y 64                               [ Mobile app ]
                                        |  ^            rule y = 120
                                                          SERVICES
y224 [ Wallet ledger ] <========== [ Payments service ]  [ Shared pool ]
       Dr        Cr    ==========>      |  ^
y352 [ Wallet pool ]  [ Core banking pool ]  |  ^        [ Circuit breaker ]
                                        v  |            rule y = 424
                                                  EXTERNAL PARTIES
y552                          [ Core banking ledger ]
                                 Dr           Cr
```

Eight nodes, six rails, three trust zones. The app, the payments service and core banking are in one column. The wallet is on the row of the payments service. Four nodes have no rail: each shows one state word on a chip. Two of them are beside the path to core banking, which they guard: Core banking pool on its left and Circuit breaker on its right.

The lesson needs three pictures that a viewer understands without the card:

| Picture                      | Where                             | What the viewer sees                                                                                                                                              |
| ---------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One pool, and it is full     | `slow-core`, `wallet-waits`       | Shared pool shows `IN USE 2`. Two `OK` rest on the rail from core banking, which shows `SLOW`. A `PAY` arrives from the app, and no `DEB` goes to the wallet      |
| Two pools, one full          | `rejected-full`, `wallet-on-time` | Core banking pool shows `IN USE 1`, and a `REJ` goes back to the app. Then the wallet's `DEB` and `OK` cross the row, and Wallet pool goes to `IN USE 1` and back |
| The breaker opens and closes | `breaker-open` to `probe`         | Circuit breaker shows `OPEN`, and a `REJ` goes back with no `DEB`. Then `HALF OPEN`, one `DEB` to core banking, an `OK` back, and `CLOSED`                        |

## Names

| Actor id       | Name on the node    | What it shows                                    | Why this name                                                                            |
| -------------- | ------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `app`          | Mobile app          | The customer's app                               | The R1 name (RP-1)                                                                       |
| `payments`     | Payments service    | The service that calls the two systems           | The R1 name (RP-1)                                                                       |
| `wallet`       | Wallet ledger       | The wallet's journal entries                     | It shows `Dr` and `Cr` (ST-12). The cards say "the wallet"                               |
| `core-banking` | Core banking ledger | The journal entries of the core banking system   | The R1 name (RP-3). The cards say "core banking system", then "core banking": no product |
| `shared-pool`  | Shared pool         | Slots in use in the one pool of the naive design | The cards say "one pool"                                                                 |
| `wallet-pool`  | Wallet pool         | Slots in use in the wallet's pool                | The cards say "the wallet pool"                                                          |
| `core-pool`    | Core banking pool   | Slots in use in the pool of core banking         | The cards say "the core banking pool". 17 characters (NEP-4)                             |
| `breaker`      | Circuit breaker     | The state of the breaker                         | The lesson's title                                                                       |

Actor ids are the model's (ST-14). The cards use the words that the scene shows: "reject" for `REJ`, "slot" for a pool, and "closed", "open" and "half-open" for the breaker.

## Layout on the 1200 by 675 grid

### One column and one row, and why

The breaker model has no API gateway. The payments service has three pairs of edges: with the app, with the wallet and with core banking. A pair joins two nodes with one x or one y (ST-15, SDC092).

- The app and core banking are in other zones than the payments service, so each shares its x. The column has x 720.
- The wallet is the third pair, so it shares the y of the payments service, and its zone is Services. That is correct for the lesson: the wallet is the firm's own system, and core banking is the system that the firm does not control (RP-5).
- Wallet ledger is a T-account of two lines, 144 px high. The Services rule stays at y 120 (RP-9), so the row has y 224, not 184.
- The row needs 208 px between Wallet ledger and Payments service: a `DEB` with its amount tag and an `OK` rest there in reduced motion. With the wallet at its lowest x (200), the column is at x 720. A column at x 648 leaves 136 px, and there the two packets and the tag lie on each other.
- So Mobile app is 552 px right of its R1 place, and Payments service and Core banking ledger are 72 px right of theirs. Payments service is 40 px lower. The R1 page records this as RP-23 (RP-12).

### Zones

| Zone             | Actors                                                            | Band (ID-11)      | Zone rule at y               | Label (ID-12)                         |
| ---------------- | ----------------------------------------------------------------- | ----------------- | ---------------------------- | ------------------------------------- |
| Customer         | Mobile app                                                        | first: no fill    | none                         | `CUSTOMER`, right edge at x 1188      |
| Services         | Payments service, Wallet ledger, the three pools, Circuit breaker | second: band fill | 120 (RP-9)                   | `SERVICES`, baseline 18 px under rule |
| External parties | Core banking ledger                                               | third: no fill    | 424; 448 in the good-day run | `EXTERNAL PARTIES`, as above          |

- Vertical budget (ST-8): 32 + 64 + 232 + 192 + 48 × 2 = 616, under 651. The Services zone has two rows, from y 152 to y 384.
- The External parties rule is at y 424 in the four runs with a fault: Core banking ledger has four lines there. In the good-day run it has two lines, and the rule is at y 448 (ST-5).
- The Edge zone and the Data zone are not drawn (RP-4). No table of this model is in Data.
- No box is right of x 1176, and the three labels are right-aligned at x 1188 above the boxes. No node, chip or rail touches a label (NEP-19).

### Actors

| Actor id       | Name                | Icon               | Zone     | Kind (from the trace)               | Centre x, y | Box: x range, y range            |
| -------------- | ------------------- | ------------------ | -------- | ----------------------------------- | ----------- | -------------------------------- |
| `app`          | Mobile app          | `mobile-app`       | customer | `client`: node                      | 720, 64     | 584 to 856, 32 to 96             |
| `wallet`       | Wallet ledger       | `ledger`           | services | `service`, with entries: T-account  | 200, 224    | 24 to 376, 152 to 296 (2 lines)  |
| `payments`     | Payments service    | `payments-service` | services | `service`: node                     | 720, 224    | 584 to 856, 192 to 256           |
| `shared-pool`  | Shared pool         | `worker`           | services | `service`: node                     | 1040, 224   | 904 to 1176, 192 to 256          |
| `wallet-pool`  | Wallet pool         | `worker`           | services | `service`: node                     | 200, 352    | 64 to 336, 320 to 384            |
| `core-pool`    | Core banking pool   | `worker`           | services | `service`: node                     | 520, 352    | 384 to 656, 320 to 384           |
| `breaker`      | Circuit breaker     | `worker`           | services | `service`: node                     | 1040, 352   | 904 to 1176, 320 to 384          |
| `core-banking` | Core banking ledger | `core-banking`     | external | `external`, with entries: T-account | 720, 552    | 544 to 896, 456 to 648 (4 lines) |

Checks:

- Each centre is on the 8 px grid, and each box keeps 24 px from the scene's edges (ST-4). The first box starts at y 32 (ST-9).
- Zone spacing (ID-10): 56 px between the app and the Services row, and 72 px between the pools and Core banking ledger.
- Core banking pool ends 56 px left of the request rail at x 712. Circuit breaker starts 176 px right of the reply rail at x 728. The tag row of a `DEB` at rest reaches x 828 at scale 1, and it rests at the ledger end, below the pools' row.
- Wallet pool is 24 px under Wallet ledger. It is a node, not a table, so it does not read as a second table of the wallet (ST-17).
- `sdc check` accepts the block: SDC090 to SDC095 report nothing in any of the five runs.
- The icon `worker` is the nearest existing icon for a pool and for the breaker (ST-26). See [Requests](#requests-to-other-tasks), item 3.

### Edges

| Order | Edge id              | Route (scene px)    | Length | Carries                       | Latency | Travel time (MOT-2) |
| ----- | -------------------- | ------------------- | ------ | ----------------------------- | ------- | ------------------- |
| 1     | `app-to-payments`    | x 712, y 96 to 192  | 96     | `pay`                         | 10 ms   | 340 ms              |
| 2     | `payments-to-app`    | x 728, y 192 to 96  | 96     | `paid`, `rejected`, `pending` | 10 ms   | 340 ms              |
| 3     | `payments-to-wallet` | y 216, x 584 to 376 | 208    | `debit`                       | 20 ms   | 360 ms              |
| 4     | `wallet-to-payments` | y 232, x 376 to 584 | 208    | `ok`                          | 20 ms   | 360 ms              |
| 5     | `payments-to-core`   | x 712, y 256 to 456 | 200    | `debit`                       | 20 ms   | 360 ms              |
| 6     | `core-to-payments`   | x 728, y 456 to 256 | 200    | `ok`                          | 20 ms   | 360 ms              |

- All six rails are `sync`: a bed and a solid line (NEP-16). The first of each pair is shifted up or left (ST-16).
- **The late reply.** While core banking is slow, its `OK` takes 2,020 ms. The travel time is 900 ms, the most that MOT-2 gives. The `OK` goes to the midpoint of its rail and rests there with the hourglass glyph until its `receive`, which is in the last step of the run (MOT-15). This packet at rest is the picture of "slow".
- `pay` and `debit` carry the amount `120.00 EUR`, so their packets have one tag. No message carries a key.

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element         | Where in E1                                                                                                                                 | Rule                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Packet labels   | `PAY` (`pay`), `DEB` (`debit`), `OK` (`ok`), `PAID` (`paid`), `REJ` (`rejected`), `PEN` (`pending`). Six ops, six labels: no clash (SDC095) | NEP-24, NEP-25        |
| T-accounts      | ACCOUNT, Dr, Cr. Wallet ledger: 2 lines. Core banking ledger: 2 lines for each payment that it posts, 4 lines shown, then `+4`              | NEP-10, NEP-13        |
| Touched lines   | The two lines of a new entry take the mark fill and the tick, for that step                                                                 | NEP-15, NEP-15a       |
| Breaker chip    | `CLOSED`, `OPEN`, `HALF OPEN`, on Circuit breaker                                                                                           | NEP-7a, K-10          |
| Pool chips      | `IN USE 0`, `IN USE 1`, `IN USE 2`, on each pool                                                                                            | NEP-7a, K-10          |
| Fault chip      | `SLOW`, then `UP`, on Core banking ledger                                                                                                   | NEP-7a                |
| Timeout chip    | `TIMEOUT` with the hourglass on Payments service, from a `timeout` event to the next `PAID` or `REJ`, or the next late `OK`. Then `UP`      | K-10                  |
| Invariant strip | Two rows. Each expects 0 payments, so no row has a gauge                                                                                    | INV-3, INV-11, INV-12 |
| Amount tag      | `120.00 EUR` on `PAY` and `DEB`                                                                                                             | MON-1                 |

### State words and colour roles

The state vocabulary (K-10, K-13) has these roles since #302. The column "Before" is the chip before that change.

| Word                     | On                  | Before        | Role      | Cue (existing token and glyph)                      | Why                                                                     |
| ------------------------ | ------------------- | ------------- | --------- | --------------------------------------------------- | ----------------------------------------------------------------------- |
| `closed`                 | Circuit breaker     | ink, no glyph | none      | The word only                                       | The usual state. A colour here spends one of the three of PAL-8         |
| `open`                   | Circuit breaker     | ink, no glyph | Waiting   | `--ls-color-waiting`, the hourglass, dotted outline | The breaker waits for the open time. It is not a failure of the breaker |
| `half-open`              | Circuit breaker     | ink, no glyph | In-flight | `--ls-color-in-flight`, the chevron, solid outline  | One probe is in progress                                                |
| `slow`                   | Core banking ledger | ink, no glyph | Waiting   | As `open`                                           | `lagging` is in the same row of the vocabulary                          |
| `up`                     | Core banking ledger | ink, no glyph | none      | The word only                                       | The usual state                                                         |
| `in-use-0` to `in-use-8` | The three pools     | ink, no glyph | none      | The word only                                       | The count is the message. The word does not say that the pool is full   |

- With these roles a step lights at most Waiting and In-flight, so PAL-8 holds in each step.
- `REJ` is In-flight while it travels (K-12). The reject differs from `PAID` by its label, never by colour alone.
- Failed is not the role of `open`. The cross of that role is on the app's side of a failure in the other R1 lessons, and an open breaker is the design at work.

## Designs and runs

| Scenario                | Played by                                                   | Variant and numbers                   | Events | Markers, in trace order                                                                                                                                  |
| ----------------------- | ----------------------------------------------------------- | ------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared-pool-quiet`     | stakes, naive                                               | shared pool, 2 slots, no fault        | 26     | `start`, `wallet-start`, `wallet-paid`                                                                                                                   |
| `shared-pool-slow`      | break                                                       | shared pool, 2 slots                  | 73     | `start`, `pool-full`, `wallet-start`, `wallet-queued`, `deadline-missed`, `timeout`, `wallet-paid`                                                       |
| `breaker-bulkhead-slow` | fix, alternatives, trade-offs, when-not, compliance, decide | two pools of 1 slot, breaker limit 1  | 54     | `start`, `pool-full`, `rejected-full`, `wallet-start`, `wallet-paid`, `timeout`, `breaker-open`, `rejected-open`, `half-open`, `probe`, `breaker-closed` |
| `bulkhead-only-slow`    | compare mode only (the first alternative)                   | two pools of 1 slot, breaker limit 10 | 53     | `start`, `pool-full`, `rejected-full`, `wallet-start`, `wallet-paid`, `timeout`                                                                          |
| `larger-pool-slow`      | compare mode only (the second alternative)                  | shared pool, 4 slots                  | 69     | `start`, `wallet-start`, `wallet-paid`, `timeout`                                                                                                        |

- The four runs with a fault have the same traffic and the same fault: 4 account payments, one each 200 ms, and 1 wallet payment at 240 ms. Core banking is slow from 0 ms to 500 ms.
- These are the smallest numbers that show each state of the breaker. The default scenario of the model has 125 to 173 events.
- **What each run proves.** The cards give each mechanism only what its run shows.

| Run                     | Wallet payment          | Account payments 1 to 4                            | Shown by                     |
| ----------------------- | ----------------------- | -------------------------------------------------- | ---------------------------- |
| `shared-pool-slow`      | 140 ms: deadline missed | unknown, unknown, unknown, paid                    | The break                    |
| `breaker-bulkhead-slow` | 60 ms                   | unknown, rejected (pool), rejected (breaker), paid | The fix                      |
| `bulkhead-only-slow`    | 60 ms                   | unknown, rejected (pool), unknown, rejected (pool) | The bulkhead with no breaker |
| `larger-pool-slow`      | 60 ms                   | unknown, unknown, unknown, paid                    | Four shared slots            |

- The bulkhead keeps the wallet payment on time: the second and the third run. The breaker changes account payments 3 and 4: the reject of payment 3 comes at 410 ms, while core banking is slow, and the probe finds a free slot.
- Each actor is declared once and drawn in each run, at the same place (CMP-4). A run of the shared pool draws Wallet pool, Core banking pool and Circuit breaker with no chip. A run of the fix draws Shared pool with no chip. See [Known gaps](#known-gaps), item 1.

## Complexity counts

| Budget                      | Limit | E1, single view                                        | How measured                                                                                                                                                                                       |
| --------------------------- | ----- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nodes                       | 9     | 8                                                      | Count                                                                                                                                                                                              |
| Edges                       | 12    | 6                                                      | Count                                                                                                                                                                                              |
| SVG elements, still frame   | 400   | 104 (first frame) to 209 (reduced motion, `paid-late`) | The renderer of `main`: the end frame of each step, both motion modes, scale 1 and 0.72. Full motion: 157 at most                                                                                  |
| SVG elements, Live Rails    | 400   | 283 at most, by the allowances of PERF-2               | An estimate: 6 nodes at 12, 2 T-accounts at 14 and 7 for each of 6 lines, 2 lit rails at 12 and 4 at 6, 4 packets at 12, 3 zones at 3, 6 latency badges at 3, 10 order badges at 3, 28 definitions |
| Elements animating at once  | 12    | 9 at most, on each arrival                             | An estimate: the slip, the rail fill, one flow-dash group, the ring, the node bump, the camera, the card, the chip and one line fill                                                               |
| Packets visible, travelling | 4, 2  | 3 and 1 in full motion; 4 at rest in reduced motion    | The traces: no two messages travel at one time. Up to two late `OK` rest at one midpoint (see Known gaps, item 2)                                                                                  |
| State colours lit at once   | 3     | 2 at most: In-flight and Waiting                       | The [per-step table](#per-step-table)                                                                                                                                                              |
| Distinct keys               | 4     | 0                                                      | Count                                                                                                                                                                                              |

- Compare mode draws two scenes. Twice the count is 418 today, for the last step of the naive run beside a larger-pool run. The limit of 400 applies to each scene (CMP-10), and each scene is under it: 209 at most.
- The limit of MOT-13 applies to the page in compare mode: two arrivals in one frame are 18. The wiring task must measure this.
- On a phone the counts are those of the single view. The camera crops the scene and adds one animated element, which is in the 9.
- The wiring task must measure the Live Rails counts on the renderer after P1-148 (ST-39).

## Per-step table

How to read it:

- **Events.** A step holds the events from its marker up to the next step's marker in the same run (the `partition` rule of `packages/player/src/scheduler/timeline.ts`). The first step of each run opens at the run's first event (ST-27). A step whose marker is already used holds no events: it is a still (ST-29).
- **Focal element.** The change that the card names. Everything that the step did not change is dimmed (PAL-11).
- **Invariant strip.** The value lines of INV-11 at the end of the step, for "Payments that do not need core banking meet their deadline" (D) and "No rejected payment is posted" (R). "Both hold" means "Holds · 0 payments, expected 0 payments" in each row.

| #   | Step                 | Part, scenario               | Marker, events              | Shows, in order                                                                                                                                                                                                                                                                     | Focal element                               | Motion token                                          | State colours      | Invariant strip                                                         |
| --- | -------------------- | ---------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------------- | ------------------ | ----------------------------------------------------------------------- |
| 1   | `stakes`             | stakes, `shared-pool-quiet`  | `start`, 0 to 13            | `PAY` down. Shared pool `IN USE 1`. `DEB` to core banking, two lines, `OK` back. `PAID` up. Shared pool `IN USE 0`                                                                                                                                                                  | The two lines in Core banking ledger        | 340 and 360 ms travel, `--ls-ease-travel`             | In-flight          | Both hold                                                               |
| 2   | `good-day`           | naive, `shared-pool-quiet`   | `wallet-start`, 14 to 25    | `PAY` down. Shared pool `IN USE 1`. `DEB` to the wallet, two lines, `OK` back. `PAID` up. Shared pool `IN USE 0`                                                                                                                                                                    | The Shared pool chip                        | As step 1; chip `--ls-motion-instant`                 | In-flight          | (Both hold)                                                             |
| 3   | `slow-core`          | break, `shared-pool-slow`    | `start`, 0 to 18            | The run starts again. Core banking `SLOW`. `PAY`, `IN USE 1`, `DEB`, two lines; the `OK` rests at its midpoint. The same for payment 2: `IN USE 2`, and a second `OK` rests                                                                                                         | The chip `IN USE 2`                         | 900 ms for each late `OK`, to the midpoint            | In-flight, Waiting | Both hold                                                               |
| 4   | `wallet-waits`       | break, `shared-pool-slow`    | `wallet-start`, 19 to 21    | `PAY` down for the wallet payment. No chip changes, and no `DEB` leaves                                                                                                                                                                                                             | The `PAY`, and the idle wallet rails        | 340 ms travel                                         | In-flight          | (Both hold)                                                             |
| 5   | `deadline-missed`    | break, `shared-pool-slow`    | `deadline-missed`, 22 to 34 | Row D changes to a cross. Payments service takes `TIMEOUT`. `PEN` up. Shared pool `IN USE 1`, then `IN USE 2`. `DEB` to the wallet, two lines, `OK` back                                                                                                                            | Row D of the strip, then the `TIMEOUT` chip | Strip `--ls-motion-quick`; chip `--ls-motion-instant` | In-flight, Waiting | D: "Violated · 1 payments, expected 0 payments (+1 payments)". R: holds |
| 6   | `paid-late`          | break, `shared-pool-slow`    | `wallet-paid`, 35 to 72     | `PAID` up for the wallet payment. Payments service `UP`. Payment 3: `PAY`, `DEB`, two lines, a third `OK` rests. Core banking `UP`. `PEN` for payment 2. Payment 4: `PAY`, `DEB`, `OK`, `PAID`. `PEN` for payment 3. The three late `OK` arrive, and Payments service is `UP` again | The `PAID`, then the three `PEN`            | As above                                              | In-flight          | (D and R as step 5)                                                     |
| 7   | `own-pools`          | fix, `breaker-bulkhead-slow` | `start`, 0 to 13            | The run starts again. Core banking `SLOW`, Circuit breaker `CLOSED`. `PAY`, Core banking pool `IN USE 1`, `DEB`, two lines; the `OK` rests. `PAY` down for payment 2                                                                                                                | The chip `IN USE 1` on Core banking pool    | 340 and 360 ms travel                                 | In-flight, Waiting | Both hold                                                               |
| 8   | `rejected-full`      | fix, `breaker-bulkhead-slow` | `rejected-full`, 14 to 15   | `REJ` up. No pool chip changes                                                                                                                                                                                                                                                      | The `REJ`                                   | 340 ms travel                                         | In-flight          | (Both hold)                                                             |
| 9   | `wallet-on-time`     | fix, `breaker-bulkhead-slow` | `wallet-start`, 16 to 27    | `PAY` down. Wallet pool `IN USE 1`. `DEB` to the wallet, two lines, `OK` back. `PAID` up. Wallet pool `IN USE 0`                                                                                                                                                                    | The two lines in Wallet ledger              | 340 and 360 ms travel                                 | In-flight          | (Both hold)                                                             |
| 10  | `breaker-open`       | fix, `breaker-bulkhead-slow` | `timeout`, 28 to 34         | Payments service takes `TIMEOUT`. Circuit breaker `OPEN`. `PEN` up. Core banking pool `IN USE 0`. `PAY` down for payment 3                                                                                                                                                          | The chip `OPEN`                             | Chips `--ls-motion-instant`; 340 ms travel            | In-flight, Waiting | (Both hold)                                                             |
| 11  | `rejected-open`      | fix, `breaker-bulkhead-slow` | `rejected-open`, 35 to 38   | `REJ` up. Payments service `UP`. No pool chip changes, and no `DEB` leaves. Core banking `UP`                                                                                                                                                                                       | The `REJ`                                   | 340 ms travel                                         | In-flight          | (Both hold)                                                             |
| 12  | `half-open`          | fix, `breaker-bulkhead-slow` | `half-open`, 39 to 42       | Circuit breaker `HALF OPEN`. `PAY` down for payment 4. Core banking pool `IN USE 1`                                                                                                                                                                                                 | The chip `HALF OPEN`                        | Chip `--ls-motion-instant`; 340 ms travel             | In-flight          | (Both hold)                                                             |
| 13  | `probe`              | fix, `breaker-bulkhead-slow` | `probe`, 43 to 53           | `DEB` to core banking, two lines, `OK` back. Circuit breaker `CLOSED`. `PAID` up. Core banking pool `IN USE 0`. The late `OK` of payment 1 arrives                                                                                                                                  | The chip `CLOSED`                           | 360 and 340 ms travel; chip `--ls-motion-instant`     | In-flight          | (Both hold)                                                             |
| 14  | `alt-bulkhead-only`  | alternatives, the fix run    | `timeout`, none             | Still: the last frame of step 13                                                                                                                                                                                                                                                    | The card                                    | none                                                  | none               | Both hold                                                               |
| 15  | `alt-larger-pool`    | alternatives, the fix run    | `timeout`, none             | Still, as step 14                                                                                                                                                                                                                                                                   | The card                                    | none                                                  | none               | As step 14                                                              |
| 16  | `costs`              | trade-offs, the fix run      | `timeout`, none             | Still, as step 14                                                                                                                                                                                                                                                                   | The card                                    | none                                                  | none               | As step 14                                                              |
| 17  | `when-not`           | when-not, the fix run        | `timeout`, none             | Still, as step 14                                                                                                                                                                                                                                                                   | The card                                    | none                                                  | none               | As step 14                                                              |
| 18  | `records`            | compliance, the fix run      | `timeout`, none             | Still, as step 14                                                                                                                                                                                                                                                                   | The card                                    | none                                                  | none               | As step 14                                                              |
| 19  | `rules`              | compliance, the fix run      | `timeout`, none             | Still, as step 14                                                                                                                                                                                                                                                                   | The card                                    | none                                                  | none               | As step 14                                                              |
| 20  | `decide-limit`       | decide, the fix run          | `timeout`, none             | Still, as step 14                                                                                                                                                                                                                                                                   | The card                                    | none                                                  | none               | As step 14                                                              |
| 21  | `decide-open-reply`  | decide, the fix run          | `timeout`, none             | Still, as step 14                                                                                                                                                                                                                                                                   | The card                                    | none                                                  | none               | As step 14                                                              |
| 22  | `decide-no-reply`    | decide, the fix run          | `timeout`, none             | Still, as step 14                                                                                                                                                                                                                                                                   | The card                                    | none                                                  | none               | As step 14                                                              |
| 23  | `decide-probe-count` | decide, the fix run          | `timeout`, none             | Still, as step 14                                                                                                                                                                                                                                                                   | The card                                    | none                                                  | none               | As step 14                                                              |

Notes on the table:

- **Each step binds a marker of `breaker::MARKERS`.** The steps use `start`, `wallet-start`, `deadline-missed`, `wallet-paid`, `rejected-full`, `timeout`, `rejected-open`, `half-open` and `probe`. `breaker-open` is one event after `timeout`, and `breaker-closed` is inside `probe`, so no step binds them.
- **The three predict questions.** Step 3 ends with `IN USE 2` and no wallet payment: the answer is in step 4. Step 8 ends with the `REJ` at the app and no wallet payment: the answer is in step 9. Step 10 ends with `OPEN` and the `PAY` of payment 3 at the service: the answer is in step 11. In each, the frame shows nothing of the answer.
- **Row R of the strip holds in each step of each run.** The model sends a reject before any call, so no run can break it. Compare mode shows the difference in row D only.
- **Each playing step ends with no packet on its way**, but for the late `OK` packets, which rest at a midpoint by MOT-15 until the last step of their run.
- **Step 6 has 35 events and 10 messages.** It is the rest of the break run, and no marker of the model divides it. The card gives the result in order. See [Rebinding requests](#rebinding-requests).
- **Step 11 dims Circuit breaker.** The step does not change the breaker, so its `OPEN` chip is dimmed while the `REJ` travels (PAL-11). The chip is still readable, and the card names the breaker.
- **Core banking changes to `UP` at the end of step 11.** The card of step 12 says it first.
- **Colour.** Waiting is the `SLOW` chip of steps 3 and 7, the `TIMEOUT` chip of steps 5 and 10, and the `OPEN` chip of step 10. Step 11 dims `OPEN`.

### Rebinding requests

The script's bindings are kept. No step needs a new marker to be wired.

| Step            | Marker today    | Asked for                                                  | Why                                                                                  |
| --------------- | --------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `paid-late`     | `wallet-paid`   | A marker on the second `timeout` of a run                  | The step then divides: the wallet payment paid late, then the payments with no reply |
| `own-pools`     | `start`         | A marker on the `send` of the first refused payment        | The `PAY` of payment 2 then starts step 8, with its `REJ`                            |
| `rejected-open` | `rejected-open` | A marker on the fault's end, or a step on `half-open` only | Core banking `UP` then starts step 12, where the card says it                        |

## Reduced motion

In reduced motion nothing changes position, and no animation is longer than 120 ms (A11Y-2). Each step ends on the same frame as in full motion, with order badges, lit rails and the step's packets at rest. The camera does not move by itself at 864 px and wider (CAM-10).

| Step              | Order badges (A11Y-3)                                                         | Still frame                                                                                                                                                                |
| ----------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stakes`          | 1 `PAY`, 2 `DEB`, 3 `OK`, 4 `PAID`                                            | The upper and the lower rails lit, one packet at rest on each. Two marked lines in Core banking ledger. `IN USE 0`                                                         |
| `good-day`        | 1 `PAY`, 2 `DEB`, 3 `OK`, 4 `PAID`                                            | The upper rails and the wallet rails lit. Two marked lines in Wallet ledger. `IN USE 0`                                                                                    |
| `slow-core`       | 1 `PAY`, 2 `DEB`, 3 `OK`; 4 `PAY`, 5 `DEB`, 6 `OK`                            | `IN USE 2`, `SLOW`. Four marked lines. The four latest packets rest: two `OK` at one midpoint, `PAY` and `DEB` of payment 2                                                |
| `wallet-waits`    | 1 `PAY`                                                                       | The `PAY` at rest at the service. `IN USE 2`. The wallet rails idle, and Wallet ledger empty                                                                               |
| `deadline-missed` | 1 `PEN`, 2 `DEB`, 3 `OK`                                                      | `TIMEOUT` on Payments service. `DEB` and `OK` at rest on the wallet rails. Two marked lines in Wallet ledger. `IN USE 2`                                                   |
| `paid-late`       | 1 to 10: `PAID`, `PAY`, `DEB`, `OK`, `PEN`, `PAY`, `DEB`, `OK`, `PAID`, `PEN` | The four latest packets rest: `PAID`, `PEN` and two `OK`. Core banking ledger: four marked lines and `+4`. `UP` on Payments service and on Core banking ledger, `IN USE 0` |
| `own-pools`       | 1 `PAY`, 2 `DEB`, 3 `OK`, 4 `PAY`                                             | `IN USE 1` on Core banking pool, `SLOW`. One `OK` at its midpoint. Two `PAY` at rest at the service                                                                        |
| `rejected-full`   | 1 `REJ`                                                                       | The `REJ` at rest at the app. `IN USE 1`                                                                                                                                   |
| `wallet-on-time`  | 1 `PAY`, 2 `DEB`, 3 `OK`, 4 `PAID`                                            | The wallet rails lit, with `DEB` and `OK` at rest. Two marked lines in Wallet ledger. Wallet pool `IN USE 0`                                                               |
| `breaker-open`    | 1 `PEN`, 2 `PAY`                                                              | `OPEN`, `TIMEOUT`, Core banking pool `IN USE 0`. `PEN` at rest at the app and `PAY` at the service                                                                         |
| `rejected-open`   | 1 `REJ`                                                                       | The `REJ` at rest at the app. `OPEN` (dimmed), `UP` on Payments service and on Core banking ledger. The rails to core banking idle                                         |
| `half-open`       | 1 `PAY`                                                                       | `HALF OPEN`, Core banking pool `IN USE 1`. The `PAY` at rest at the service                                                                                                |
| `probe`           | 1 `DEB`, 2 `OK`, 3 `PAID`                                                     | `CLOSED`, `IN USE 0`, `UP` on Payments service and on Core banking ledger. Two marked lines in Core banking ledger. `DEB`, `OK`, `PAID` and the late `OK` at rest          |
| The stills        | none                                                                          | The last frame of the fix run                                                                                                                                              |

- Nothing that the lesson teaches needs motion (A11Y-5): each result is a chip word, a packet label or a line in a ledger. The order is in the badges and in the card.
- **More than four messages.** `slow-core` has six messages and `paid-late` has ten. The four latest packets stay at rest (NEP-32). Each message keeps its order badge.
- The late `OK` has no order badge in the step of its `receive`: its `send` is in an earlier step.

### Known gaps

1. **An actor of another design: closed** (#303). The renderer draws only the actors of the run (CMP-4). So the naive run shows no Wallet pool, no Core banking pool and no Circuit breaker, and the fix run shows no Shared pool.
2. **Two late `OK` at one point: closed** (#303). In `slow-core` and `wallet-waits` the second `OK` rests 26 px behind the first one, at y 382 (MOT-15).
3. **The `TIMEOUT` chip stays to the end of the run: closed.** The model now sends `UP` for Payments service at its next `PAID` or `REJ`, or when a late `OK` arrives. The last frame of the fix shows `UP` beside `CLOSED`.
4. **Account names are cut at scale 0.72.** `wallet payer` and `wallet payee` both read `wallet p…` in Wallet ledger. `Dr` and `Cr` still tell them apart. See [Requests](#requests-to-other-tasks), item 2.

### Reading order and accessible names

The scene group holds the nodes in the order of the `[scene]` block (A11Y-11): Mobile app; Wallet ledger; Payments service; Shared pool; Wallet pool; Core banking pool; Circuit breaker; Core banking ledger.

| Element             | State taught      | Accessible name, as the renderer builds it today                      |
| ------------------- | ----------------- | --------------------------------------------------------------------- |
| Mobile app          | none              | Mobile app, Customer zone                                             |
| Payments service    | `deadline-missed` | Payments service, Services zone, state: timeout                       |
| Shared pool         | `slow-core`       | Shared pool, worker, Services zone, state: in use 2                   |
| Core banking pool   | `own-pools`       | Core banking pool, worker, Services zone, state: in use 1             |
| Wallet pool         | `wallet-on-time`  | Wallet pool, worker, Services zone, state: in use 0                   |
| Circuit breaker     | `breaker-open`    | Circuit breaker, worker, Services zone, state: open                   |
| Circuit breaker     | `half-open`       | Circuit breaker, worker, Services zone, state: half open              |
| Circuit breaker     | `probe`           | Circuit breaker, worker, Services zone, state: closed                 |
| Core banking ledger | `slow-core`       | Core banking ledger, core banking, External parties zone, state: slow |
| A line of a ledger  | `wallet-on-time`  | debit 120.00 EUR to wallet-payer, entry e2                            |

The name of a pool says "worker", which is the icon's name. See [Requests](#requests-to-other-tasks), item 3.

## Phone and narrow screens

### Camera focus for each step

Narrower than 864 px the camera shows a window of 520 by 442 scene px at 375 px (RSP-5). E1 needs four windows:

| Window | Top-left | Shows                                                                                            |
| ------ | -------- | ------------------------------------------------------------------------------------------------ |
| L      | 456, 0   | Mobile app, Payments service, the upper rails, and the first 186 px of the rails to core banking |
| M      | 0, 136   | All of Wallet ledger and Wallet pool, and the wallet rails as far as x 520                       |
| N      | 376, 232 | Core banking pool, all of Core banking ledger, and both rails to it                              |
| O      | 672, 0   | Shared pool and Circuit breaker with their chips, and the upper rails at the window's left       |

| Step                             | Focal region (RSP-5)                          | Window at the end | Move in the step (CAM-14)                                   | At 864 px and wider (CAM-5) |
| -------------------------------- | --------------------------------------------- | ----------------- | ----------------------------------------------------------- | --------------------------- |
| `stakes`                         | The app to core banking                       | L                 | L, N for the `DEB` and the two lines, then L for the `PAID` | The whole scene             |
| `good-day`, `wallet-on-time`     | The service to the wallet                     | L                 | L, M for the `DEB` and the two lines, then L for the `PAID` | The whole scene             |
| `slow-core`                      | The service to core banking, then Shared pool | O                 | L, N for each `DEB`, then O for `IN USE 2`                  | The whole scene             |
| `wallet-waits`                   | The app to the service                        | L                 | none                                                        | The upper rails: zoom 1.3   |
| `deadline-missed`                | The service to the wallet                     | M                 | L for the `PEN`, then M                                     | The whole scene             |
| `paid-late`                      | The app to core banking                       | L                 | L and N in turn, by CAM-14                                  | The whole scene             |
| `own-pools`                      | The service to core banking                   | L                 | L, N for the chip `IN USE 1` and the `DEB`, then L          | The whole scene             |
| `rejected-full`, `rejected-open` | The service to the app                        | L                 | none                                                        | The upper rails: zoom 1.3   |
| `breaker-open`, `half-open`      | Circuit breaker, then the app to the service  | L                 | O for the chip, then L for the `PAY`                        | The whole scene             |
| `probe`                          | The service to core banking, then the breaker | L                 | N for the `DEB` and the `OK`, O for `CLOSED`, then L        | The whole scene             |
| The stills                       | none (RSP-7)                                  | O                 | none                                                        | The whole scene             |

- **The wallet rails need the pan of RSP-6.** Wallet ledger and Payments service together are 832 px wide, more than one window. The window starts on the service and pans to the ledger with the `DEB`. In reduced motion it shows the ledger, with the label "from Payments service".
- **A chip and its packet are in two windows.** Payments service and Circuit breaker with its chip are 592 px wide together. The camera cuts from the chip to the packet (CAM-14). So a phone shows the cause and the effect one after the other, and the card names both.
- Window O cuts the names of Mobile app and Payments service at its left edge. It is the window of a chip change only.

### Phone counts

| Count                            | Value                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------- |
| Windows                          | 4 (L, M, N, O)                                                                     |
| Steps with no camera move        | 4 playing steps of 13, and the 10 stills                                           |
| Camera moves in one step         | 2 or 3; `paid-late` has 9                                                          |
| SVG elements                     | As the single view: 209 at most                                                    |
| Elements animating at once       | 9 at most, the camera included                                                     |
| Steps that need the pan of RSP-6 | 3: `good-day`, `deadline-missed`, `wallet-on-time`                                 |
| Words on a card                  | 24 to 35 on a story card; 59 at most (the table of `costs`), which scrolls (LSN-3) |

### The app pane

No step has an `app` view. The app has up to three payments open at one time, and the model gives the app no state, so no one screen is true. The replies `PAID`, `REJ` and `PEN` at the app carry what the customer sees.

## Compare mode

| Pair                              | Where               | What the two sides show at the end of the run                                                                                                                       |
| --------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared pool, breaker and bulkhead | The default pair    | Left: Shared pool `IN USE 0`, a cross in row D, Core banking ledger `+4`. Right: `CLOSED`, both pools `IN USE 0`, two ticks, Core banking ledger with four lines    |
| The fix, bulkhead only            | `alt-bulkhead-only` | Right: Circuit breaker `CLOSED` in each step, and two `PEN` and two `REJ` at the app in the run. Core banking ledger has the lines of payments 1 and 3, not 1 and 4 |
| The fix, larger pool              | `alt-larger-pool`   | Right: Shared pool goes to `IN USE 3`, three `PEN` in the run, and Core banking ledger `+4`. Row D holds on both sides                                              |

- **The strip of CMP-6 shows row D.** Left "Violated · 1 payments", right "Holds · 0 payments". Row R holds on each side of each pair, because no run can break it. The strip must not give row R as a difference.
- Each actor is at the same position on both sides, and the Services rule is at y 120 and the External parties rule at y 424 on both (CMP-4). The two scenes share one crop (CMP-5).
- **What each side plays.** In compare mode each side plays its one run on all 23 steps, so a run is played by the first steps that bind its markers. `partition` gives these steps:

| Run                     | Steps that play it, with events                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared-pool-slow`      | `stakes` 0 to 18, `good-day` 19 to 21, `deadline-missed` 22 to 34, `paid-late` 35 to 72                                                     |
| `breaker-bulkhead-slow` | `stakes` 0 to 15, `good-day` 16 to 24, `paid-late` 25 to 27, `breaker-open` 28 to 34, `rejected-open`, `half-open`, `probe` as in the table |
| `bulkhead-only-slow`    | `stakes` 0 to 15, `good-day` 16 to 24, `paid-late` 25 to 27, `breaker-open` 28 to 52                                                        |
| `larger-pool-slow`      | `stakes` 0 to 18, `good-day` 19 to 27, `paid-late` 28 to 30, `breaker-open` 31 to 68                                                        |

- So in the default pair the two sides run together to step 6, where the left side ends. The right side then plays the breaker alone in steps 10 to 13. At the alternative steps both sides are at the end of their runs. The wiring task must check this reading; see [Requests](#requests-to-other-tasks), item 4.
- At the end, the fix against the naive run: 16 messages against 20, and the invariant status differs.

## Requests to other tasks

None of these blocks the wiring. Each is a new issue for its owner, and the scene invents nothing (ST-26).

1. **Roles for the state words** (design owner, K-13, then the player): the table under [State words and colour roles](#state-words-and-colour-roles). Issue #302.
2. **Model, P1-07.** Done: a state for the payments service after a timeout, and a `closed` state event at the start of a run with a breaker. Open: a state word that says that a pool is full. Short account names, such as `payer` and `payee`. The three markers of [Rebinding requests](#rebinding-requests).
3. **An icon for a pool and for a breaker** (design owner, ICO). The scene uses `worker`, and the accessible name says "worker".
4. **Compare mode and part scenarios** (wiring, P1-18.E1, with the player owner). Check what each side shows at each step, as the Compare mode section describes. Check that the strip gives row D and not row R. Check the name of `shared-pool-quiet`, which is a naive run.
5. **The renderer gaps** of [Known gaps](#known-gaps), items 1 and 2. Issue #303.

## Ready-to-paste scene block

The `[scene]` block of `lessons/e1-circuit-breaker-bulkhead/lesson.toml`. The script in this pull request already has it, so the wiring task pastes nothing. The edge order is part of the layout.

```toml
[scene]
actors = [
  { id = "app", name = "Mobile app", icon = "mobile-app", zone = "customer", x = 720, y = 64 },
  { id = "wallet", name = "Wallet ledger", icon = "ledger", zone = "services", x = 200, y = 224 },
  { id = "payments", name = "Payments service", icon = "payments-service", zone = "services", x = 720, y = 224 },
  { id = "shared-pool", name = "Shared pool", icon = "worker", zone = "services", x = 1040, y = 224 },
  { id = "wallet-pool", name = "Wallet pool", icon = "worker", zone = "services", x = 200, y = 352 },
  { id = "core-pool", name = "Core banking pool", icon = "worker", zone = "services", x = 520, y = 352 },
  { id = "breaker", name = "Circuit breaker", icon = "worker", zone = "services", x = 1040, y = 352 },
  { id = "core-banking", name = "Core banking ledger", icon = "core-banking", zone = "external", x = 720, y = 552 },
]
edges = [
  { id = "app-to-payments", from = "app", to = "payments", style = "sync" },
  { id = "payments-to-app", from = "payments", to = "app", style = "sync" },
  { id = "payments-to-wallet", from = "payments", to = "wallet", style = "sync" },
  { id = "wallet-to-payments", from = "wallet", to = "payments", style = "sync" },
  { id = "payments-to-core", from = "payments", to = "core-banking", style = "sync" },
  { id = "core-to-payments", from = "core-banking", to = "payments", style = "sync" },
]
```

## Verification

Done in this lane:

- `sdc check` and `sdc build` on the lesson with the block above: no problems (ST-41).
- The renderer of `main` (`buildTimeline` and `renderFrameSvg`) drew the end frame of all 23 steps from the five golden traces, with the steps and scenarios that `sdc build` resolves. Runs: full and reduced motion, scale 1 and 0.72. The zone rules, the boxes, the chips, the packet labels, the order badges, the accessible names and the element counts on this page come from those frames. They are not synthetic traces (ST-42).
- The same code gave the steps that each run plays in compare mode, with each run on all 23 steps.
- Chromium drew these end frames with the token and player stylesheets and the icon sprite: the 13 playing steps in reduced motion at 1200 px in Sheet (nine were read: steps 3 to 7, 9 and 11 to 13), and `slow-core`, `paid-late`, `wallet-on-time` and `probe` at scale 0.72 and 864 px in Sheet and in Vault (two were read). No node name, chip or zone label is cut or covered in them, and no rail passes through a box or a label. The overlaps are those of the known gaps.

Not done in this lane, and left to the wiring task (P1-18.E1) with its captures (ST-40):

- The Live Rails forms of P1-148: the rail fill, the flow dashes, the ring and the latency badge. The renderer of `main` at this commit draws the plates, the chips and the zone bands of P1-151.
- Frames inside a step, and the invariant strip, which is not a part of the scene.
- The camera windows L to O, and the Live Rails element and animation counts.
- Compare mode on the built page.
