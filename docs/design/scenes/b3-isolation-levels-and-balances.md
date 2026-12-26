# B3 Isolation levels and balances: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: published as `unreviewed` by P1-18.B3, which measured the built page and set the places on this page.

This page fixes where each actor of the B3 lesson sits, and what each step lights and moves. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/b3-isolation-levels-and-balances/`](../../../lessons/b3-isolation-levels-and-balances/), with 29 steps and seven golden traces.
- The isolation model (P1-04, `crates/sim-models/src/isolation/`, `isolation::MARKERS`) and its [matrix](../../models/isolation-matrix.md).

**What is measured.** `sdc check` and `sdc build` accept the scene block in the seven runs. The event numbers are those of the seven goldens. Each of the 29 steps was measured on the built page, at 1280 and 375 px, with motion and with reduced motion ([Verification](#verification)).

## The scene at a glance

```text
x:   0  32      304  376   464      736   856     1128  1200
                                                    CUSTOMER
y 64 [ Mobile app ]
            |                                      rule y = 152
            ^--------------+----------------+      DATA
y216                 [ Withdrawal w-1 ] [ Withdrawal w-2 ]
y304 [ Wallet database ]
       KEY     BALANCE        VERSION
       wallet  500.00 EUR          v1
       KEY     READ             WRITE
       w-1     500.00 EUR v1        —
       w-2     500.00 EUR v1        —
y504                        [ Wallet ledger ]
```

Five nodes, two rails, two trust zones. Mobile app is above the table that both withdrawals read and write. The two withdrawals are side by side at one height. The ledger is below them.

The lesson needs two pictures that a viewer understands without the card (the second and the last), and two that need the card:

| Picture             | Where                           | What the viewer sees                                                                                                                                  |
| ------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two read one value  | `both-read`, `snapshot`         | Rows `w-1` and `w-2` come into the table, each with `500.00 EUR v1` in READ. Both withdrawals have the chip `PROCESSING`                              |
| One waits           | `second-waits`, `first-writer`  | Withdrawal w-2 takes the chip `BLOCKED`. The card gives the 380.00 EUR                                                                                |
| The cost of a fix   | `version-check`, `alt-deadlock` | In `version-check`, row `wallet` shows `v2` and row `w-2` still shows the `v1` that it read. Withdrawal w-2 takes the chip `ABORTED`. Then `RETRYING` |
| Two results at once | `lost-update`                   | Two `DONE` packets go to Mobile app at the same time, and the invariant strip shows "Violated"                                                        |

Each cost is a chip with a word (K-10): `BLOCKED` is the wait, `ABORTED` is the abort, `RETRYING` is the second attempt. The node shows two tables, each with its own header. A row `w-1` or `w-2` shows the value and the version that it read, and the value that it wrote. A dash means no write yet. A wallet row shows its balance and its version. The error is in the card and in "What changed".

## Names

| Actor id   | Name on the node | What it shows                                    | Why this name                                                                       |
| ---------- | ---------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `app`      | Mobile app       | Gets the result of each withdrawal               | The R1 name (RP-1)                                                                  |
| `tx-1`     | Withdrawal w-1   | The transaction of withdrawal `w-1`              | The rows have the keys `w-1` and `w-2`. The cards use one name for one thing: "w-1" |
| `tx-2`     | Withdrawal w-2   | The transaction of withdrawal `w-2`              | As above. 14 characters (NEP-4)                                                     |
| `accounts` | Wallet database  | The tables `accounts` and `transactions`         | The cards say "the database" for the actor that locks, checks and aborts            |
| `ledger`   | Wallet ledger    | The journal: one entry for each committed change | It shows `Dr` and `Cr` (ST-12). The name of D1 and E1                               |

## Layout on the 1200 by 675 grid

### One phone window holds the app and the whole table

The draft had each withdrawal above a table, in three zones. Mobile app, one withdrawal and Wallet database were then 432 px high. A phone window is 403 px high, so in steps 19 to 24 it cut the row `wallet-2`. P1-18.B3 changed the places:

- Mobile app stays at its R1 place (RP-1). Wallet database is under it, and ends at y 384. So the window at the top left holds the app and the four rows. This is also the window of each still (RSP-7).
- The withdrawals are in the Data zone. A withdrawal here is one database transaction, and the lesson does not teach the boundary between Services and Data (ST-10). With the withdrawals in Services, the zone spacing puts the last row under the window.
- Wallet database is under Mobile app. This is an exception to ST-17. The zone rule and the two rails are between them, and the cards say that the withdrawals write the table.
- Withdrawal w-1 is at x 600. The window on Wallet database then cuts no text of it, the window on it cuts no text of the table, and the window on Withdrawal w-2 cuts no chip.
- Withdrawal w-2 is at x 992, so its chip keeps off the label `DATA` (NEP-19).
- The withdrawals are at y 216, so the rails go sideways at y 168. The part of a rail that goes up to Mobile app is then 72 px long. In reduced motion it holds two messages at rest, one above the other, with their tags. At y 192 the second message did not fit there, and the edge of a phone window cut its amount.
- Wallet ledger starts at y 408, under the window on Mobile app. The windows on the withdrawals show its top edge and no text of it.

### Zones

| Zone     | Actors                                                         | Zone rule at y | Label (ID-12)                    |
| -------- | -------------------------------------------------------------- | -------------- | -------------------------------- |
| Customer | Mobile app                                                     | none           | `CUSTOMER`, right edge at x 1188 |
| Data     | Withdrawal w-1, Withdrawal w-2, Wallet database, Wallet ledger | 152            | `DATA`                           |

- The lowest box is Wallet ledger. It ends at y 600, under 651 (ST-8).
- The Edge, Services and External parties zones are not drawn.
- No box is right of x 1128, so no box touches a zone label (NEP-19).

### Actors

| Actor id   | Name            | Icon               | Zone     | Kind (from the trace)               | Centre x, y | Box at its tallest      |
| ---------- | --------------- | ------------------ | -------- | ----------------------------------- | ----------- | ----------------------- |
| `app`      | Mobile app      | `mobile-app`       | customer | `client`: node                      | 168, 64     | 32 to 304, 32 to 96     |
| `tx-1`     | Withdrawal w-1  | `payments-service` | data     | `service`: node                     | 600, 216    | 464 to 736, 184 to 248  |
| `tx-2`     | Withdrawal w-2  | `payments-service` | data     | `service`: node                     | 992, 216    | 856 to 1128, 184 to 248 |
| `accounts` | Wallet database | `database`         | data     | `store`: 3 rows, or 4, and 1 header | 200, 304    | 24 to 376, 196 to 412   |
| `ledger`   | Wallet ledger   | `ledger`           | data     | `store`: T-account, 4 lines         | 800, 504    | 624 to 976, 408 to 600  |

- Each centre is on the 8 px grid, and each box keeps 24 px from the scene's edges (ST-4).
- Zone spacing (ID-10): 88 px from the app to the withdrawals.
- No rail goes below y 184, so no table is in the corridor of a rail (ST-17).
- A run posts three entries, which are six lines. The T-account shows four lines and a count (RP-8 gives the same limit).

### Edges

| Order | Edge id       | Route (scene px)                                       | Length | Carries                      | Latency |
| ----- | ------------- | ------------------------------------------------------ | ------ | ---------------------------- | ------- |
| 1     | `tx-1-to-app` | x 600 from y 184 to 168; y 168 to x 168; x 168 to y 96 | 520    | `done`, `rejected`, `failed` | 20 ms   |
| 2     | `tx-2-to-app` | x 992 from y 184 to 168; y 168 to x 168; x 168 to y 96 | 912    | `done`, `rejected`, `failed` | 20 ms   |

- Each rail is `sync`, with two bends at y 168 (NEP-18 rule 3). The two rails share the part from x 600 to the app (NEP-18 rule 5). Each badge `20 ms` is above the rail, clear of each box.
- No rail is one of a pair, so ST-15 and ST-16 do not apply. The app sends no message in this model: a withdrawal starts by itself.

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element       | Where in B3                                                                                                                                                                                                       | Rule           |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Packet labels | `DONE` (`done`), `REJECTED` (`rejected`), `FAI` (`failed`). Three ops, three labels of four letters or fewer: no clash                                                                                            | NEP-24, NEP-25 |
| Amount tag    | Each `done` carries the amount of its withdrawal                                                                                                                                                                  | MON-1          |
| Chips         | `PROCESSING` (In-flight), `BLOCKED` and `RETRYING` (Waiting), `ABORTED` (Failed), `COMMITTED` (Committed). All are in the vocabulary                                                                              | K-10           |
| Table         | The scene names the columns of each table (`columns`, P1-255): KEY, BALANCE and VERSION, then KEY, READ and WRITE. READ also shows the version. Rows `wallet`, or `wallet-1` and `wallet-2`; then `w-1` and `w-2` | K-7            |
| T-account     | One line for each leg, with `Dr` and `Cr`                                                                                                                                                                         | K-9, MON-7     |

`REJECTED` occurs only in the second write-skew run. No run of the lesson sends `failed`. The chip `REJECTED` is in that run also.

## Designs and runs

| Scenario                     | Played by               | `isolation`                | Markers, in trace order                                                                                                                          |
| ---------------------------- | ----------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `read-committed-serial`      | stakes, naive           | `read-committed`, no fault | `opening`, `first-read`, `first-write`, `first-commit`, `second-read`, `second-commit`, `done`                                                   |
| `read-committed-pair`        | break                   | `read-committed`           | `opening`, `first-read`, `second-read`, `first-write`, `lock-wait`, `first-commit`, `lock-granted`, `second-commit`, `lost-update`, `done`       |
| `snapshot-pair`              | fix, compliance, decide | `snapshot`                 | `opening`, `first-read`, `second-read`, `first-write`, `lock-wait`, `first-commit`, `write-conflict`, `retry`, `second-commit`, `done`           |
| `row-lock-pair`              | alternatives            | `repeatable-read-locking`  | `opening`, `first-read`, `second-read`, `lock-wait`, `deadlock`, `lock-granted`, `first-write`, `first-commit`, `retry`, `second-commit`, `done` |
| `serializable-snapshot-pair` | compare mode only       | `serializable-snapshot`    | As `snapshot-pair`: the same 36 events                                                                                                           |
| `snapshot-skew`              | trade-offs              | `snapshot`                 | `opening`, `first-read`, `second-read`, `first-write`, `first-commit`, `second-commit`, `write-skew`, `done`                                     |
| `serializable-snapshot-skew` | when-not                | `serializable-snapshot`    | `opening`, `first-read`, `second-read`, `first-write`, `first-commit`, `serialization-failure`, `retry`, `rejected`, `done`                      |

Each actor is in each run, at the same place (CMP-4).

## Complexity counts

| Budget                      | Limit | B3, single view                            | How measured                                                    |
| --------------------------- | ----- | ------------------------------------------ | --------------------------------------------------------------- |
| Nodes                       | 9     | 5                                          | Count                                                           |
| Edges                       | 12    | 2                                          | Count                                                           |
| SVG elements, Live Rails    | 400   | 153 at most, in `limit-broken`             | The built page at 1280 px, reduced motion                       |
| Elements animating at once  | 12    | 12 or fewer                                | `every-step.spec.ts`, in each step                              |
| Packets visible, travelling | 4, 2  | 2 and 2, in `lost-update`                  | The traces: at most 2 messages are between `send` and `receive` |
| State colours lit at once   | 3     | 3 at most: `alt-deadlock`, `alt-lock-cost` | The state events of each step, below                            |
| Distinct keys               | 4     | 0                                          | Count                                                           |

## Per-step table

A step holds the events from its marker up to the next step's marker in the same run. The first step of each run opens at the run's first event (ST-27). A step whose marker is already used is a still (ST-29). Column B is the invariant "The wallet balance equals its ledger balance". In steps 16 to 24 it is "The sum of the 2 wallets is not below zero".

| #        | Step                              | Scenario                     | Marker, events           | Shows                                                                                                                                                                          | Focal element                          | State colours                 | B                                     |
| -------- | --------------------------------- | ---------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | ----------------------------- | ------------------------------------- |
| 1        | `stakes`                          | `read-committed-serial`      | `opening`, 0 to 5        | Row `wallet` comes in with 500.00 EUR. The ledger gets the opening entry. Withdrawal w-1 takes `PROCESSING`                                                                    | Row `wallet`                           | In-flight                     | Holds                                 |
| 2        | `one-at-a-time`                   | `read-committed-serial`      | `first-read`, 6 to 15    | Row `w-1` comes in with READ `500.00 EUR v1`, then WRITE 380.00 EUR. Row `wallet` changes to 380.00 EUR. The ledger gets Dr 120.00 EUR. w-1 takes `COMMITTED` and sends `DONE` | Row `w-1`, then row `wallet`           | In-flight, Committed          | Holds                                 |
| 3        | `good-day`                        | `read-committed-serial`      | `second-read`, 16 to 27  | Row `w-2` comes in with READ `380.00 EUR v2`, then WRITE 300.00 EUR. Row `wallet` changes to 300.00 EUR. w-2 takes `COMMITTED`. Both `DONE` arrive, one after the other        | Row `wallet`                           | In-flight, Committed          | Holds                                 |
| 4        | `both-read`                       | `read-committed-pair`        | `first-read`, 0 to 10    | The run starts again. Rows `w-1` and `w-2` come in, each with READ `500.00 EUR v1`. Both withdrawals take `PROCESSING`                                                         | Rows `w-1` and `w-2`                   | In-flight                     | Holds                                 |
| 5        | `second-waits`                    | `read-committed-pair`        | `first-write`, 11 to 12  | w-2 takes `BLOCKED`. The predict question opens                                                                                                                                | The chip `BLOCKED`                     | In-flight, Waiting            | (Holds)                               |
| 6        | `replaced`                        | `read-committed-pair`        | `first-commit`, 13 to 24 | Row `wallet` changes to 380.00 EUR. w-1 takes `COMMITTED` and sends `DONE`. w-2 takes `PROCESSING`. Row `wallet` changes to 420.00 EUR                                         | Row `wallet`: 380.00, then 420.00 EUR  | Committed, In-flight          | Holds                                 |
| 7        | `lost-update`                     | `read-committed-pair`        | `lost-update`, 25 to 32  | w-2 takes `COMMITTED` and sends `DONE`. The two `DONE` arrive together                                                                                                         | The strip, then the two `DONE`         | Committed, In-flight          | Violated: 420.00, expected 300.00 EUR |
| 8        | `snapshot`                        | `snapshot-pair`              | `first-read`, 0 to 10    | As step 4                                                                                                                                                                      | Rows `w-1` and `w-2`                   | In-flight                     | Holds                                 |
| 9        | `first-writer`                    | `snapshot-pair`              | `first-write`, 11 to 12  | As step 5. The predict question opens                                                                                                                                          | The chip `BLOCKED`                     | In-flight, Waiting            | (Holds)                               |
| 10       | `version-check`                   | `snapshot-pair`              | `first-commit`, 13 to 22 | Row `wallet` changes to 380.00 EUR and `v2`. Row `w-2` keeps `v1`. w-1 takes `COMMITTED` and sends `DONE`. w-2 takes `ABORTED`. The `DONE` of w-1 arrives                      | `v2` and `v1`, then the chip `ABORTED` | Committed, Failed, In-flight  | Holds                                 |
| 11       | `retry`                           | `snapshot-pair`              | `retry`, 23 to 35        | w-2 takes `RETRYING`. Row `w-2` changes to READ `380.00 EUR v2` and WRITE 300.00 EUR. Row `wallet` changes to 300.00 EUR. w-2 takes `COMMITTED`; its `DONE` arrives            | The chip `RETRYING`, then row `wallet` | Waiting, Committed, In-flight | Holds                                 |
| 12       | `alt-row-lock`                    | `row-lock-pair`              | `first-read`, 0 to 10    | As step 4. The predict question opens                                                                                                                                          | Rows `w-1` and `w-2`                   | In-flight                     | Holds                                 |
| 13       | `alt-deadlock`                    | `row-lock-pair`              | `lock-wait`, 11 to 14    | w-1 takes `BLOCKED`. w-2 takes `BLOCKED`, then `ABORTED`                                                                                                                       | The two `BLOCKED` chips                | Waiting, Failed               | (Holds)                               |
| 14       | `alt-lock-cost`                   | `row-lock-pair`              | `lock-granted`, 15 to 36 | w-1 takes `PROCESSING`, then `COMMITTED`; its `DONE` arrives. w-2 takes `RETRYING`, then `COMMITTED`; its `DONE` goes. Row `wallet` changes to 380.00 EUR, then to 300.00 EUR  | Row `wallet`                           | In-flight, Committed, Waiting | Holds                                 |
| 15       | `alt-serializable`                | `row-lock-pair`              | `done`, 37               | The `DONE` of w-2 is at the app. Nothing new moves                                                                                                                             | None                                   | Committed                     | (Holds)                               |
| 16       | `two-wallets`                     | `snapshot-skew`              | `opening`, 0 to 10       | Rows `wallet-1` (300.00 EUR) and `wallet-2` (200.00 EUR) come in. The ledger gets the opening entry                                                                            | The two wallet rows                    | In-flight                     | Holds                                 |
| 17       | `both-check`                      | `snapshot-skew`              | `first-read`, 11 to 13   | Rows `w-1` and `w-2` come in, each with READ `500.00 EUR v1`. Both withdrawals have `PROCESSING`                                                                               | Rows `w-1` and `w-2`                   | In-flight                     | Holds                                 |
| 18       | `skew`                            | `snapshot-skew`              | `first-write`, 14 to 15  | The rows `w-1` and `w-2` get a mark. WRITE shows 0.00 EUR and −100.00 EUR. No chip shows `BLOCKED` or `ABORTED`. The wallet rows do not change before a commit                 | Rows `w-1` and `w-2`                   | In-flight, Committed          | Holds                                 |
| 19       | `limit-broken`                    | `snapshot-skew`              | `first-commit`, 16 to 35 | Row `wallet-1` changes to 0.00 EUR, and row `wallet-2` to −100.00 EUR. Both take `COMMITTED`. The two `DONE` arrive. The strip shows the second invariant violated             | The strip                              | Committed, In-flight          | Violated: −100.00, expected 0.00 EUR  |
| 20       | `costs`                           | `snapshot-skew`              | still                    | The last frame of step 19                                                                                                                                                      | None                                   |                               |                                       |
| 21       | `serializable-aborts`             | `serializable-snapshot-skew` | `first-read`, 0 to 26    | The run starts again. Row `wallet-1` changes to 0.00 EUR. w-1 takes `COMMITTED`; its `DONE` arrives. w-2 takes `ABORTED`                                                       | The chip `ABORTED`                     | Committed, Failed, In-flight  | Holds                                 |
| 22       | `serializable-rejects`            | `serializable-snapshot-skew` | `retry`, 27 to 33        | w-2 takes `RETRYING`, then `REJECTED`. Row `w-2` changes to READ 200.00 EUR, and its WRITE changes to a dash. A `REJECTED` goes to the app                                     | The chip `REJECTED`                    | Waiting, Failed, In-flight    | Holds                                 |
| 23 to 24 | `when-not`, `level-names`         | `serializable-snapshot-skew` | still                    | The last frame of step 22                                                                                                                                                      | None                                   |                               |                                       |
| 25 to 29 | `audit`, the four `decide-` steps | `snapshot-pair`              | still                    | The last frame of step 11                                                                                                                                                      | None                                   |                               |                                       |

- Each step of a pair run has all its events at 0 ms. The player shows them in trace order, so the cards give the order in words.
- Steps 4, 8 and 12 show the same picture, because the three behaviours differ only after the reads. The cards say what each read takes: no lock, a snapshot, a shared lock.
- Wallet database gets two `state` events at the start of each pair run (`queued` to `processing`, from the fault). They give it the chip `PROCESSING` with the reference `w-2`, which stays to the end of the run. P1-04 owns this.

## Reduced motion

In reduced motion each step ends on the frame of full motion, with its packets at rest and with order badges. The cards give the order of events in words: "w-1 commits 380.00 EUR. Then w-2 gets the lock." Each chip has its word, and each row its text, so no step needs colour to be read.

## Phone and narrow screens

### Camera focus for each step

Narrower than 864 px the camera shows a window (RSP-5). At 375 px it is 474 by 403 scene px. The built page gives these results:

- **Window 0, 0** holds Mobile app and Wallet database with each of its rows. All steps but three end on it, and each still shows it. In `two-wallets` to `limit-broken`, `wallet-1`, `wallet-2`, `w-1` and `w-2` are whole.
- **Window 726, 15** holds Withdrawal w-2. `one-at-a-time` and `replaced` end on it, because its chip changes last.
- **Window 362, 15** holds Withdrawal w-1. `alt-deadlock` ends on it: the chip `BLOCKED` of w-1. The card says that w-2 aborts.
- No window holds both withdrawals. The camera goes from one to the other in a step (CAM-14).
- Wallet ledger is in no end window. The cards and the invariant strip give its balance in words.
- No edge cuts a chip, a slip, a tag or an order marker at the end of a step, with motion or in reduced motion (RSP-10). So B3 is not in the list of CAM-14.
- The window of `one-at-a-time` and `replaced` cuts the top of the zone label `CUSTOMER`. B1 and G1 have the same limit.
- No text has an ellipsis, and no text is on other text, at 375 px or at 1280 px.

At 1280 px with motion, the camera shows `skew` at zoom 1.3 on Wallet database (CAM-5). The edge of the frame cuts the dimmed Wallet ledger and Withdrawal w-2 in that step. In each other step each text is whole.

## Compare mode

| Pair                       | Steps                             | What differs                                                                                                                              |
| -------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Fix, naive                 | The fix steps                     | The same picture up to `first-commit`. Then the fixed side shows `ABORTED` and `RETRYING`; the naive side shows 420.00 EUR and "Violated" |
| Fix, row lock              | `alt-row-lock` to `alt-lock-cost` | The right side shows two `BLOCKED` chips; the left shows one. The errors `deadlock` and `write-conflict` are in "What changed"            |
| Fix, serializable snapshot | `alt-serializable`                | Nothing: the same 36 events. The card says so                                                                                             |

From 1240 px each side shows the whole scene (CMP-2, P1-257). From 768 to 1239 px each side is a window: 678 scene px wide at 1024 px. The shared camera of CAM-12 moves the two windows as one, to what the two runs light. Wallet database and Withdrawal w-2 are 1190 scene px apart, so a window that holds one of them cuts the other. The learner drags a scene, or uses Shift with an arrow key, to see the rest. D1, E1 and G1 have the same limit.

The four runs of the first story record `first-read`, `first-commit` and `done`, so no side has an empty binding for the steps above. The fix and the naive run do not share `write-conflict`, `retry` and `lost-update`.

## Requests to other tasks

1. **Closed: the table did not show the values that a withdrawal read and wrote.** The scene now names the columns of the two tables (P1-255). The error is not in the scene. It is in the card, in "What changed" and in the accessible name of the row.
2. **Player.** The "concurrent" bracket on the timeline, which P1-17 names for B3, is not built. The two withdrawals side by side and the two `DONE` packets show the parallel work.

## Ready-to-paste scene block

The block is in [`lesson.toml`](../../../lessons/b3-isolation-levels-and-balances/lesson.toml). It is the source: this page does not repeat it.

## Verification

- `cargo run -p sdc -- check` reports no problem. `cargo run -p sdc -- build` compiles the lesson, and each marker of the 29 steps is in its trace.
- The seven goldens are those of `sdc build`, byte for byte (`crates/sdc/tests/golden.rs`).
- Each of the 29 steps was measured on the built page at 1280 and 375 px, with motion and with reduced motion.
- `b3-page.spec.ts` checks the runs, the chips, the rows, the compare pairs, the questions, both themes and axe at 1280, 768 and 375 px. `camera.spec.ts` checks the end window of each step at 375 and 320 px. `every-step.spec.ts` checks the limits and that no text is on other text.
- The account of the provider's money is `bank`, as in G1. The name `settlement-bank` was cut to "settleme…" in the T-account.
