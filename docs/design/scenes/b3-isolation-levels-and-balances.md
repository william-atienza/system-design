# B3 Isolation levels and balances: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: published as `unreviewed` by P1-18.B3. P1-14.B3 replaced the two withdrawal nodes with two channels and one payments service. P1-103 moved the list of what each transaction read and wrote from the database to the service. Each one measured the built page again.

This page fixes where each actor of the B3 lesson sits, and what each step lights and moves. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/b3-isolation-levels-and-balances/`](../../../lessons/b3-isolation-levels-and-balances/), with 29 steps and seven golden traces.
- The isolation model (P1-04, `crates/sim-models/src/isolation/`, `isolation::MARKERS`) and its [matrix](../../models/isolation-matrix.md).

**What is measured.** `sdc check` and `sdc build` accept the scene block in the seven runs. The event numbers are those of the seven goldens. Each of the 29 steps was measured on the built page, at 1280 and 375 px, with motion and with reduced motion ([Verification](#verification)).

## The scene at a glance

```text
x:   0  24   64      336 376           608 704      960 976   1200
                                                    CUSTOMER
y 64         [ Mobile app ]                [ Online banking ]
                 |  ^                            |  ^
                 v  |                            |  |  rule y = 156
y296    [ Payments service ] <-------------------+  |
          KEY  STATE  ATTEMPT  ---------------------+  SERVICES
          w-1  processing   1
          w-2  blocked      1
          KEY  READ             WRITE
          w-1  500.00 EUR v1        —
          w-2  500.00 EUR v1        —
                                                       rule y = 424
y528    [ Wallet database ]                              DATA
y552      KEY     BALANCE  VERSION   [ Wallet ledger ]
          wallet  500.00 EUR    v1
```

Five nodes, four rails, three trust zones. One customer uses two channels at the same time. Mobile app sends w-1 and Online banking sends w-2, both to one Payments service. The service runs the two transactions on Wallet database and Wallet ledger.

| Picture             | Where                           | What the viewer sees                                                                                                                                |
| ------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two channels        | `both-read`, `snapshot`         | Two `WITHDRAW` packets go to one service. Rows `w-1` and `w-2` then come into the service, each with `500.00 EUR v1` in READ                        |
| One waits           | `second-waits`, `first-writer`  | Row `w-2` of the service shows `blocked`. Both channels show `WAITING`                                                                              |
| The cost of a fix   | `version-check`, `alt-deadlock` | In `version-check`, row `wallet` shows `v2` and row `w-2` still shows the `v1` that it read. Row `w-2` of the service shows `aborted` and attempt 1 |
| Two results at once | `lost-update`                   | One `DONE` goes to each channel, and the invariant strip shows "Violated"                                                                           |

**Two waits, two places.** A channel waits for its reply: its chip is `WAITING`. A transaction waits for a lock: its row in the service is `blocked`. The cards use the same words.

Each cost is a word in a row (K-10). `blocked` is the wait for a lock, and `aborted` is the abort. ATTEMPT 2 is the second attempt. Payments service shows two tables, each with its own header: the state of each transaction, and what it read and wrote. A row `w-1` or `w-2` of the second table shows the value and the version that it read, and the value that it wrote. A database has no table with these rows, so Wallet database shows the wallets only (owner, 2026-12-27). A dash means no write yet. The error is in the card and in "What changed".

## Names

| Actor id         | Name on the node | What it shows                                    | Why this name                                                            |
| ---------------- | ---------------- | ------------------------------------------------ | ------------------------------------------------------------------------ |
| `app`            | Mobile app       | Sends w-1 and gets its result                    | The R1 name (RP-1)                                                       |
| `online-banking` | Online banking   | Sends w-2 and gets its result                    | The bank's site in a browser. 14 characters (NEP-4)                      |
| `payments`       | Payments service | The tables `withdrawals` and `transactions`      | The R1 name (RP-13). It runs the two transactions                        |
| `accounts`       | Wallet database  | The table `accounts`: the wallets                | The cards say "the database" for the actor that locks, checks and aborts |
| `ledger`         | Wallet ledger    | The journal: one entry for each committed change | It shows `Dr` and `Cr` (ST-12). The name of D1 and E1                    |

## Layout on the 1200 by 675 grid

### Why these places

- Mobile app is above Payments service, so its two rails are straight. One phone window holds the two nodes.
- Online banking is at the height of Mobile app, because it is a channel of the same customer. Only one channel can be in line with the service. So the rails of Online banking have one bend and enter the side of the service (NEP-18 rule 3c).
- Online banking is at x 840. At rest, the `WITHDRAW` of w-2 is beside the service. At x 784, the phone window on Online banking cut its amount.
- Wallet ledger is at x 784, so the window at 768 px holds it. The service with 4 rows ends at y 404. So Wallet ledger is at y 552, and Wallet database is at y 528. With two wallets their tops are in line, at y 456.
- The two rails of Mobile app are 92 px long. A rail under 96 px has no time badge (NEP-34). The hop list gives the 20 ms, and the rails of Online banking have the badge. One grid step lower, the ledger with 4 lines does not fit (ST-8, ID-10).
- Wallet database is below Payments service, with free space between them. The service writes both stores in place, so no store has an edge (ST-17).

### Zones

| Zone     | Actors                         | Zone rule at y | Label (ID-12)                    |
| -------- | ------------------------------ | -------------- | -------------------------------- |
| Customer | Mobile app, Online banking     | none           | `CUSTOMER`, right edge at x 1188 |
| Services | Payments service               | 156            | `SERVICES`                       |
| Data     | Wallet database, Wallet ledger | 424            | `DATA`                           |

- In the runs with two wallets, Wallet database has one more row. The Data rule does not move: the ledger is the highest box.
- The lowest box is Wallet ledger. It ends at y 648, under 651 (ST-8).
- The Edge and External parties zones are not drawn.
- No box is right of x 976, so no box touches a zone label (NEP-19).

### Actors

| Actor id         | Name             | Icon               | Zone     | Kind (from the trace)           | Centre x, y | Box at its tallest     |
| ---------------- | ---------------- | ------------------ | -------- | ------------------------------- | ----------- | ---------------------- |
| `app`            | Mobile app       | `mobile-app`       | customer | `client`: node                  | 200, 64     | 64 to 336, 32 to 96    |
| `online-banking` | Online banking   | `browser`          | customer | `client`: node                  | 840, 64     | 704 to 976, 32 to 96   |
| `payments`       | Payments service | `payments-service` | services | `service`: 4 rows, and 1 header | 200, 296    | 24 to 376, 188 to 404  |
| `accounts`       | Wallet database  | `database`         | data     | `store`: 1 row, or 2            | 200, 528    | 24 to 376, 456 to 600  |
| `ledger`         | Wallet ledger    | `ledger`           | data     | `store`: T-account, 4 lines     | 784, 552    | 608 to 960, 456 to 648 |

- Each centre is on the 8 px grid, and each box keeps 24 px from the scene's edges (ST-4).
- Zone spacing (ID-10): 92 px from the channels to the service. It is 52 px from there to the stores.
- A run posts three entries, which are six lines. The T-account shows four lines and a count (RP-8 gives the same limit).
- `browser` is a new neutral icon (ICO-1). No icon of the set showed a browser.

### Edges

| Order | Edge id                      | Route (scene px)                                | Length | Carries                      | Latency |
| ----- | ---------------------------- | ----------------------------------------------- | ------ | ---------------------------- | ------- |
| 1     | `app-to-payments`            | x 192, y 96 to 188                              | 92     | `withdraw`                   | 20 ms   |
| 2     | `payments-to-app`            | x 208, y 188 to 96                              | 92     | `done`, `rejected`, `failed` | 20 ms   |
| 3     | `online-banking-to-payments` | x 832 from y 96 to 288; y 288 from x 832 to 376 | 648    | `withdraw`                   | 20 ms   |
| 4     | `payments-to-online-banking` | y 304 from x 376 to 848; x 848 from y 304 to 96 | 680    | `done`, `rejected`, `failed` | 20 ms   |

- Each rail is `sync`. Each channel has one pair, 16 px apart (ST-15). The pair of Online banking has one bend (NEP-18 rule 3c).
- Each badge `20 ms` of the long rails is beside its rail, clear of each box.

### Glyphs, tags and labels used

One icon is new: `browser`. All other tokens, icons and glyphs existed (ST-26).

| Element       | Where in B3                                                                                                                                                                                                                             | Rule           |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Packet labels | `WITHDRAW`, `DONE`, `REJECTED`, `FAILED`: full words                                                                                                                                                                                    | NEP-24, NEP-25 |
| Amount tag    | Each request and each reply carries the amount of its withdrawal                                                                                                                                                                        | MON-1          |
| Chips         | On a channel: `WAITING`, then `DONE` or `REJECTED`. On Wallet database: `PROCESSING`, then `IDLE`. All are in the vocabulary                                                                                                            | K-10           |
| Tables        | The scene names the columns of each table (`columns`, P1-255). Service: KEY, STATE and ATTEMPT, then KEY, READ and WRITE. READ also shows the version. Database: KEY, BALANCE and VERSION. Rows `w-1` and `w-2` are in the service only | K-7            |
| T-account     | One line for each leg, with `Dr` and `Cr`                                                                                                                                                                                               | K-9, MON-7     |

`REJECTED` occurs only in the second write-skew run. No run of the lesson sends `failed`.

## Designs and runs

| Scenario                     | Played by               | `isolation`                | Markers, in trace order                                                                                                                                                             |
| ---------------------------- | ----------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read-committed-serial`      | stakes, naive           | `read-committed`, no fault | `opening`, `first-request`, `first-read`, `first-write`, `first-commit`, `second-request`, `second-read`, `second-commit`, `done`                                                   |
| `read-committed-pair`        | break                   | `read-committed`           | `opening`, `first-request`, `second-request`, `first-read`, `second-read`, `first-write`, `lock-wait`, `first-commit`, `lock-granted`, `second-commit`, `lost-update`, `done`       |
| `snapshot-pair`              | fix, compliance, decide | `snapshot`                 | `opening`, `first-request`, `second-request`, `first-read`, `second-read`, `first-write`, `lock-wait`, `first-commit`, `write-conflict`, `retry`, `second-commit`, `done`           |
| `row-lock-pair`              | alternatives            | `repeatable-read-locking`  | `opening`, `first-request`, `second-request`, `first-read`, `second-read`, `lock-wait`, `deadlock`, `lock-granted`, `first-write`, `first-commit`, `retry`, `second-commit`, `done` |
| `serializable-snapshot-pair` | compare mode only       | `serializable-snapshot`    | As `snapshot-pair`: the same 43 events                                                                                                                                              |
| `snapshot-skew`              | trade-offs              | `snapshot`                 | `opening`, `first-request`, `second-request`, `first-read`, `second-read`, `first-write`, `first-commit`, `second-commit`, `write-skew`, `done`                                     |
| `serializable-snapshot-skew` | when-not                | `serializable-snapshot`    | `opening`, `first-request`, `second-request`, `first-read`, `second-read`, `first-write`, `first-commit`, `serialization-failure`, `retry`, `rejected`, `done`                      |

Each actor is in each run, at the same place (CMP-4). With no fault, Online banking sends w-2 when Mobile app has its reply. In the other runs both channels send at 0 ms, and the service has both requests at 20 ms.

## Complexity counts

| Budget                      | Limit | B3, single view                       | How measured                                                    |
| --------------------------- | ----- | ------------------------------------- | --------------------------------------------------------------- |
| Nodes                       | 9     | 5                                     | Count                                                           |
| Edges                       | 12    | 4                                     | Count                                                           |
| SVG elements, Live Rails    | 400   | 204 at most, in `serializable-aborts` | The built page at 1280 px, reduced motion                       |
| Elements animating at once  | 12    | 12 or fewer                           | `every-step.spec.ts`, in each step                              |
| Packets visible, travelling | 4, 2  | 2 and 2, in `both-read`               | The traces: at most 2 messages are between `send` and `receive` |
| State colours lit at once   | 3     | 3 at most                             | The state events of each step, below                            |
| Distinct keys               | 4     | 0                                     | Count                                                           |

## Per-step table

A step holds the events from its marker up to the next step's marker in the same run. The first step of each run opens at the run's first event (ST-27). A step whose marker is already used is a still (ST-29). Column B is the invariant "The wallet balance equals its ledger balance". In steps 16 to 24 it is "The sum of the 2 wallets is not below zero".

| #        | Step                              | Scenario                     | Marker, events             | Shows                                                                                                                                                                                         | Focal element                         | State colours                 | B                                     |
| -------- | --------------------------------- | ---------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ----------------------------- | ------------------------------------- |
| 1        | `stakes`                          | `read-committed-serial`      | `opening`, 0 to 4          | Row `wallet` comes in with 500.00 EUR. The ledger gets the opening entry                                                                                                                      | Row `wallet`                          | None                          | Holds                                 |
| 2        | `one-at-a-time`                   | `read-committed-serial`      | `first-request`, 5 to 19   | Mobile app sends `WITHDRAW` for w-1. Row `w-1` gets READ `500.00 EUR v1`, then WRITE 380.00 EUR. Row `wallet` changes to 380.00 EUR. The ledger gets Dr 120.00 EUR. `DONE` arrives at the app | Row `w-1`, then row `wallet`          | In-flight, Committed          | Holds                                 |
| 3        | `good-day`                        | `read-committed-serial`      | `second-request`, 20 to 35 | Online banking sends `WITHDRAW` for w-2. Row `w-2` gets READ `380.00 EUR v2`, then WRITE 300.00 EUR. Row `wallet` changes to 300.00 EUR. `DONE` arrives at Online banking                     | Row `wallet`                          | In-flight, Committed          | Holds                                 |
| 4        | `both-read`                       | `read-committed-pair`        | `first-read`, 0 to 16      | The run starts again. Each channel sends its `WITHDRAW` and takes `WAITING`. Rows `w-1` and `w-2` come in, each with READ `500.00 EUR v1`. The service shows both as `processing`             | Rows `w-1` and `w-2`                  | In-flight, Waiting            | Holds                                 |
| 5        | `second-waits`                    | `read-committed-pair`        | `first-write`, 17 to 18    | Row `w-1` gets WRITE 380.00 EUR. The state of `w-2` changes to `blocked`. The predict question opens                                                                                          | `blocked`                             | In-flight, Waiting            | (Holds)                               |
| 6        | `replaced`                        | `read-committed-pair`        | `first-commit`, 19 to 30   | Row `wallet` changes to 380.00 EUR. w-1 is `committed`, and its `DONE` leaves. w-2 is `processing`. Row `wallet` changes to 420.00 EUR                                                        | Row `wallet`: 380.00, then 420.00 EUR | Committed, In-flight          | Holds                                 |
| 7        | `lost-update`                     | `read-committed-pair`        | `lost-update`, 31 to 41    | w-2 is `committed`. One `DONE` arrives at each channel at the same time                                                                                                                       | The strip, then the two `DONE`        | Committed, In-flight          | Violated: 420.00, expected 300.00 EUR |
| 8        | `snapshot`                        | `snapshot-pair`              | `first-read`, 0 to 16      | As step 4                                                                                                                                                                                     | Rows `w-1` and `w-2`                  | In-flight, Waiting            | Holds                                 |
| 9        | `first-writer`                    | `snapshot-pair`              | `first-write`, 17 to 18    | As step 5. The predict question opens                                                                                                                                                         | `blocked`                             | In-flight, Waiting            | (Holds)                               |
| 10       | `version-check`                   | `snapshot-pair`              | `first-commit`, 19 to 28   | Row `wallet` changes to 380.00 EUR and `v2`. Row `w-2` keeps `v1`. w-1 is `committed` and w-2 is `aborted`. The `DONE` of w-1 arrives at the app. Online banking keeps `WAITING`              | `v2` and `v1`, then `aborted`         | Committed, Failed, In-flight  | Holds                                 |
| 11       | `retry`                           | `snapshot-pair`              | `retry`, 29 to 42          | w-2 is `retrying` with attempt 2. Row `w-2` changes to READ `380.00 EUR v2` and WRITE 300.00 EUR. Row `wallet` changes to 300.00 EUR. The `DONE` of w-2 arrives at Online banking             | ATTEMPT 2, then row `wallet`          | Waiting, Committed, In-flight | Holds                                 |
| 12       | `alt-row-lock`                    | `row-lock-pair`              | `first-read`, 0 to 16      | As step 4. The predict question opens                                                                                                                                                         | Rows `w-1` and `w-2`                  | In-flight, Waiting            | Holds                                 |
| 13       | `alt-deadlock`                    | `row-lock-pair`              | `lock-wait`, 17 to 19      | w-1 is `blocked`. w-2 is `blocked`, then `aborted`                                                                                                                                            | The two rows of the service           | Waiting, Failed               | (Holds)                               |
| 14       | `alt-lock-cost`                   | `row-lock-pair`              | `lock-granted`, 20 to 43   | w-1 is `processing`, then `committed`; its `DONE` arrives. w-2 is `retrying`, then `committed`; its `DONE` arrives. Row `wallet` changes to 380.00 EUR, then to 300.00 EUR                    | Row `wallet`                          | In-flight, Committed, Waiting | Holds                                 |
| 15       | `alt-serializable`                | `row-lock-pair`              | `done`, 44                 | Each channel has its reply. Nothing new moves                                                                                                                                                 | None                                  | Committed                     | (Holds)                               |
| 16       | `two-wallets`                     | `snapshot-skew`              | `opening`, 0 to 9          | Rows `wallet-1` (300.00 EUR) and `wallet-2` (200.00 EUR) come in. The ledger gets the opening entry                                                                                           | The two wallet rows                   | In-flight                     | Holds                                 |
| 17       | `both-check`                      | `snapshot-skew`              | `first-request`, 10 to 19  | Each channel sends its `WITHDRAW`. Rows `w-1` and `w-2` come in, each with READ `500.00 EUR v1`                                                                                               | Rows `w-1` and `w-2`                  | In-flight, Waiting            | Holds                                 |
| 18       | `skew`                            | `snapshot-skew`              | `first-write`, 20 to 21    | WRITE shows 0.00 EUR and −100.00 EUR. No row shows `blocked` or `aborted`. The wallet rows do not change before a commit                                                                      | Rows `w-1` and `w-2`                  | In-flight                     | Holds                                 |
| 19       | `limit-broken`                    | `snapshot-skew`              | `first-commit`, 22 to 44   | Row `wallet-1` changes to 0.00 EUR, and row `wallet-2` to −100.00 EUR. Both are `committed`. One `DONE` arrives at each channel. The strip shows the second invariant violated                | The strip                             | Committed, In-flight          | Violated: −100.00, expected 0.00 EUR  |
| 20       | `costs`                           | `snapshot-skew`              | still                      | The last frame of step 19                                                                                                                                                                     | None                                  |                               |                                       |
| 21       | `serializable-aborts`             | `serializable-snapshot-skew` | `first-read`, 0 to 32      | The run starts again, with both requests. Row `wallet-1` changes to 0.00 EUR. w-1 is `committed`; its `DONE` arrives at the app. w-2 is `aborted`                                             | `aborted`                             | Committed, Failed, In-flight  | Holds                                 |
| 22       | `serializable-rejects`            | `serializable-snapshot-skew` | `retry`, 33 to 40          | w-2 is `retrying`, then `rejected`. Row `w-2` changes to READ 200.00 EUR, and its WRITE changes to a dash. A `REJECTED` arrives at Online banking                                             | The chip `REJECTED`                   | Waiting, Failed, In-flight    | Holds                                 |
| 23 to 24 | `when-not`, `level-names`         | `serializable-snapshot-skew` | still                      | The last frame of step 22                                                                                                                                                                     | None                                  |                               |                                       |
| 25 to 29 | `audit`, the four `decide-` steps | `snapshot-pair`              | still                      | The last frame of step 11                                                                                                                                                                     | None                                  |                               |                                       |

- In a pair run, all steps of the first attempts occur at 20 ms, when the service has both requests. The player shows them in trace order, so the cards give the order in words.
- Steps 4, 8 and 12 show the same picture, because the three behaviours differ only after the reads. The cards say what each read takes: no lock, a snapshot, a shared lock.
- Wallet database gets two `state` events at the start of each pair run (`queued` to `processing`, from the fault). They give it the chip `PROCESSING` with the reference `w-2`. It takes `IDLE` when both channels have their replies.

## Reduced motion

In reduced motion each step ends on the frame of full motion, with its packets at rest and with order badges. The cards give the order of events in words: "w-1 commits 380.00 EUR. Then w-2 gets the lock." Each chip and each row has its word, so no step needs colour to be read.

## Phone and narrow screens

### Camera focus for each step

Narrower than 864 px the camera shows a window (RSP-5). At 375 px it is 474 by 403 scene px. The built page gives these results:

- **Window 8, 94** holds Payments service with its two tables: the state of each transaction, and what it read and wrote. `both-read`, `second-waits`, `replaced`, `snapshot`, `first-writer`, `alt-row-lock`, `alt-deadlock`, `both-check` and `skew` end on it. The name of Wallet database is cut at the lower edge, and its rows are not in view.
- **Window 0, 201** holds Wallet database, and the rows of Payments service above it. `stakes`, `lost-update`, `retry` and `alt-lock-cost` end on it: after the last reply, the camera goes back to the final balances.
- **Window 0, 272** is the same place for the two-wallet runs, whose database has two rows. `two-wallets`, `limit-broken` and `serializable-rejects` end on it. The upper part of Payments service is not in view.
- **Window 0, 0** holds Mobile app and most of Payments service. `one-at-a-time`, `version-check` and `serializable-aborts` end on it. Each still shows it (RSP-7). In `version-check` the rows of the service are in view, with `aborted` and `v1`.
- **Window 617, 0** holds Online banking. `good-day` ends on it. In a pair run, the camera shows it when its reply arrives.
- No window holds both channels. The camera goes from one to the other in a step (CAM-14).
- Wallet ledger is in no end window. The cards and the invariant strip give its balance in words.
- With motion, no edge cuts a chip, a slip or a tag at the end of a step (RSP-10). In reduced motion, the right edge cuts 5 scene px of the `WITHDRAW` slip of w-2 in `both-read`, `snapshot`, `alt-row-lock` and `both-check`. The word is whole. The service, its margin, the arrow and the slip need 479 scene px, and the window has 474. In `serializable-aborts` the edge cuts more of that slip.
- No text has an ellipsis, and no text is on other text, at 375 px or at 1280 px.

At 1280 px with motion, the camera shows `skew` and `alt-deadlock` at zoom 1.3, and `second-waits` and `first-writer` at zoom 1.15 (CAM-5). The edge of the frame can then cut a dimmed node.

## Compare mode

| Pair                       | Steps                             | What differs                                                                                                                                       |
| -------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix, naive                 | The fix steps                     | The same picture up to `first-commit`. Then the fixed side shows `aborted` and attempt 2; the naive side shows 420.00 EUR and "Violated"           |
| Fix, row lock              | `alt-row-lock` to `alt-lock-cost` | On the right side, both withdrawals are `blocked`. On the left side, only w-2 is. The errors `deadlock` and `write-conflict` are in "What changed" |
| Fix, serializable snapshot | `alt-serializable`                | Nothing: the same 43 events. The card says so                                                                                                      |

From 1240 px each side shows the whole scene (CMP-2, P1-257). From 768 to 1239 px each side is a window: 678 scene px wide at 1024 px. The shared camera of CAM-12 moves the two windows as one, to what the two runs light. No window holds both Wallet database and Online banking. The learner drags a scene, or uses Shift with an arrow key, to see the rest. D1, E1 and G1 have the same limit.

The four runs of the first story record `first-read`, `first-commit` and `done`, so no side has an empty binding for the steps above. The fix and the naive run do not share `write-conflict`, `retry` and `lost-update`.

## Requests to other tasks

1. **Closed: the table did not show the values that a withdrawal read and wrote.** The scene now names the columns of the two tables (P1-255). The error is not in the scene. It is in the card, in "What changed" and in the accessible name of the row.
2. **Player.** The "concurrent" bracket on the timeline, which P1-17 names for B3, is not built. The two channels side by side and the two `WITHDRAW` packets show the parallel work.

## Ready-to-paste scene block

The block is in [`lesson.toml`](../../../lessons/b3-isolation-levels-and-balances/lesson.toml). It is the source: this page does not repeat it.

## Verification

- `cargo run -p sdc -- check` reports no problem. `cargo run -p sdc -- build` compiles the lesson, and each marker of the 29 steps is in its trace.
- The seven goldens are those of `sdc build`, byte for byte (`crates/sdc/tests/golden.rs`).
- Each of the 29 steps was measured on the built page at 1280 and 375 px, with motion and with reduced motion.
- `b3-page.spec.ts` checks the runs, the chips, the rows of both tables, the compare pairs, the questions, both themes and axe at 1280, 768 and 375 px. `camera.spec.ts` checks the end window of each step at 375 and 320 px. `every-step.spec.ts` checks the limits and that no text is on other text.
- The account of the provider's money is `bank`, as in G1. The name `settlement-bank` was cut to "settleme…" in the T-account.
