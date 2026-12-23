# B3 Isolation levels and balances: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: slice B3, draft. No page is built. P1-18.B3 wires the lesson, measures the built page and corrects this page.

This page fixes where each actor of the B3 lesson sits, and what each step lights and moves. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/b3-isolation-levels-and-balances/`](../../../lessons/b3-isolation-levels-and-balances/), with 29 steps, five golden traces and two runs that wait for slice 2 of P1-04.
- The isolation model (P1-04, `crates/sim-models/src/isolation/`, `isolation::MARKERS`) and its [matrix](../../models/isolation-matrix.md).

**What is measured and what is not.** `sdc check` accepts the scene block: SDC090 to SDC095 report nothing in the five runs of slice 1. The event numbers are those of the five goldens. The phone windows, the table columns and the element counts are computed from the rules. No renderer drew them. Each line about a write-skew run has the tag "slice 2".

## The scene at a glance

```text
x:   0  32      304 352      624 696          1048   1200
                                                    CUSTOMER
y 64          [ Mobile app ]
            .------^  ^------.                 rule y = 120
                                                    SERVICES
y184 [ Withdrawal w-1 ] [ Withdrawal w-2 ]
                                               rule y = 232
                                                        DATA
y360      [ Wallet database ]       [ Wallet ledger ]
            KEY     BALANCE  ...      Dr        Cr
            wallet  500.00 EUR
            w-1
            w-2
```

Five nodes, two rails, three trust zones. The two withdrawals are side by side at one height: neither is first. The one table that both read and write is below the two, between them.

The lesson needs four pictures that a viewer understands without the card:

| Picture             | Where                           | What the viewer sees                                                                                         |
| ------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Two read one value  | `both-read`, `snapshot`         | Rows `w-1` and `w-2` come into the table, each with 500.00 EUR. Both withdrawals have the chip `PROCESSING`  |
| One waits           | `second-waits`, `first-writer`  | Row `w-1` gets 380.00 EUR. Withdrawal w-2 takes the chip `BLOCKED`                                           |
| The cost of a fix   | `version-check`, `alt-deadlock` | Withdrawal w-2 takes the chip `ABORTED`, and row `w-2` shows `write-conflict` or `deadlock`. Then `RETRYING` |
| Two results at once | `lost-update`                   | Two `DONE` packets go to Mobile app at the same time, and the invariant strip shows "Violated"               |

Each cost is a chip with a word (K-10): `BLOCKED` is the wait, `ABORTED` is the abort, `RETRYING` is the retry. The word `deadlock` is in the row, not in a chip.

## Names

| Actor id   | Name on the node | What it shows                                    | Why this name                                                                       |
| ---------- | ---------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `app`      | Mobile app       | Gets the result of each withdrawal               | The R1 name (RP-1)                                                                  |
| `tx-1`     | Withdrawal w-1   | The transaction of withdrawal `w-1`              | The rows have the keys `w-1` and `w-2`. The cards use one name for one thing: "w-1" |
| `tx-2`     | Withdrawal w-2   | The transaction of withdrawal `w-2`              | As above. 14 characters (NEP-4)                                                     |
| `accounts` | Wallet database  | The tables `accounts` and `transactions`         | The cards say "the database" for the actor that locks, checks and aborts            |
| `ledger`   | Wallet ledger    | The journal: one entry for each committed change | It shows `Dr` and `Cr` (ST-12). The name of D1 and E1                               |

## Layout on the 1200 by 675 grid

### Mobile app is not at 168, 64

RP-1 puts Mobile app at 168, 64. This scene puts it at 328, 64, and asks for the exception on the R1 page (RP-12). The reasons:

- The two withdrawals are equal, so the app is above the middle of the two. Each rail has the same length and the same two bends.
- A phone window is 474 scene px wide. With the app at x 328, the app and one withdrawal are 432 px wide: each rail fits one window with both of its nodes. With the app at x 168, the rail from Withdrawal w-2 needs the pan of RSP-6 in each run.

E1 has the same exception for the same reason: its model has no API gateway, and its app is above its payments service.

### Zones

| Zone     | Actors                         | Zone rule at y | Label (ID-12)                    |
| -------- | ------------------------------ | -------------- | -------------------------------- |
| Customer | Mobile app                     | none           | `CUSTOMER`, right edge at x 1188 |
| Services | Withdrawal w-1, Withdrawal w-2 | 120 (RP-9)     | `SERVICES`                       |
| Data     | Wallet database, Wallet ledger | 232            | `DATA`                           |

- Vertical budget (ST-8): 32 + 64 + 64 + 192 + 48 × 2 = 448, under 651.
- The Edge zone and the External parties zone are not drawn.
- No box is right of x 1048, so no box touches a zone label (NEP-19).

### Actors

| Actor id   | Name            | Icon               | Zone     | Kind (from the trace)         | Centre x, y | Box at its tallest      |
| ---------- | --------------- | ------------------ | -------- | ----------------------------- | ----------- | ----------------------- |
| `app`      | Mobile app      | `mobile-app`       | customer | `client`: node                | 328, 64     | 192 to 464, 32 to 96    |
| `tx-1`     | Withdrawal w-1  | `payments-service` | services | `service`: node               | 168, 184    | 32 to 304, 152 to 216   |
| `tx-2`     | Withdrawal w-2  | `payments-service` | services | `service`: node               | 488, 184    | 352 to 624, 152 to 216  |
| `accounts` | Wallet database | `database`         | data     | `store`: 3 rows; 4 in slice 2 | 328, 360    | 152 to 504, 264 to 456  |
| `ledger`   | Wallet ledger   | `ledger`           | data     | `store`: T-account, 4 lines   | 872, 360    | 696 to 1048, 264 to 456 |

- Each centre is on the 8 px grid, and each box keeps 24 px from the scene's edges (ST-4).
- Zone spacing (ID-10): 56 px from the app to the withdrawals, and 48 px from the withdrawals to the two tables at their tallest.
- Wallet database is under the two withdrawals and between them, so it reads as the table of both (ST-17). No rail goes below y 152, so no table is in the corridor of a rail.
- A run posts three entries, which are six lines. The T-account shows four lines and a count (RP-8 gives the same limit).

### Edges

| Order | Edge id       | Route (scene px)                                       | Length | Carries                      | Latency |
| ----- | ------------- | ------------------------------------------------------ | ------ | ---------------------------- | ------- |
| 1     | `tx-1-to-app` | x 168 from y 152 to 136; y 136 to x 328; x 328 to y 96 | 216    | `done`, `rejected`, `failed` | 20 ms   |
| 2     | `tx-2-to-app` | x 488 from y 152 to 136; y 136 to x 328; x 328 to y 96 | 216    | `done`, `rejected`, `failed` | 20 ms   |

- Each rail is `sync`, with two bends at y 136 (NEP-18 rule 3). The two share the last segment, from y 136 to the app (NEP-18 rule 5).
- No rail is one of a pair, so ST-15 and ST-16 do not apply. The app sends no message in this model: a withdrawal starts by itself.

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element       | Where in B3                                                                                                                          | Rule           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| Packet labels | `DONE` (`done`), `REJ` (`rejected`), `FAI` (`failed`). Three ops, three labels of four letters or fewer: no clash                    | NEP-24, NEP-25 |
| Amount tag    | Each `done` carries the amount of its withdrawal                                                                                     | MON-1          |
| Chips         | `PROCESSING` (In-flight), `BLOCKED` and `RETRYING` (Waiting), `ABORTED` (Failed), `COMMITTED` (Committed). All are in the vocabulary | K-10           |
| Table         | KEY, then the first money field. Rows `wallet`, `w-1`, `w-2`. The third column is not known before the page is built                 | K-7            |
| T-account     | One line for each leg, with `Dr` and `Cr`                                                                                            | K-9, MON-7     |

`REJ` occurs only in the second write-skew run (slice 2). No run of the lesson sends `failed`.

## Designs and runs

| Scenario                     | Played by               | `isolation`                | Markers, in trace order                                                                                                                          |
| ---------------------------- | ----------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `read-committed-serial`      | stakes, naive           | `read-committed`, no fault | `opening`, `first-read`, `first-write`, `first-commit`, `second-read`, `second-commit`, `done`                                                   |
| `read-committed-pair`        | break                   | `read-committed`           | `opening`, `first-read`, `second-read`, `first-write`, `lock-wait`, `first-commit`, `lock-granted`, `second-commit`, `lost-update`, `done`       |
| `snapshot-pair`              | fix, compliance, decide | `snapshot`                 | `opening`, `first-read`, `second-read`, `first-write`, `lock-wait`, `first-commit`, `write-conflict`, `retry`, `second-commit`, `done`           |
| `row-lock-pair`              | alternatives            | `repeatable-read-locking`  | `opening`, `first-read`, `second-read`, `lock-wait`, `deadlock`, `lock-granted`, `first-write`, `first-commit`, `retry`, `second-commit`, `done` |
| `serializable-snapshot-pair` | compare mode only       | `serializable-snapshot`    | As `snapshot-pair`: the same 36 events                                                                                                           |
| `snapshot-skew`              | trade-offs (slice 2)    | `snapshot`                 | Not known                                                                                                                                        |
| `serializable-snapshot-skew` | when-not (slice 2)      | `serializable-snapshot`    | Not known                                                                                                                                        |

Each actor is in each run, at the same place (CMP-4).

## Complexity counts

| Budget                      | Limit | B3, single view                            | How measured                                                           |
| --------------------------- | ----- | ------------------------------------------ | ---------------------------------------------------------------------- |
| Nodes                       | 9     | 5                                          | Count                                                                  |
| Edges                       | 12    | 2                                          | Count                                                                  |
| SVG elements, Live Rails    | 400   | Not measured                               | P1-18.B3 measures it on the built page                                 |
| Elements animating at once  | 12    | Not measured                               | P1-18.B3 measures it in `replaced` and `alt-lock-cost`, the long steps |
| Packets visible, travelling | 4, 2  | 2 and 2, in `lost-update`                  | The traces: at most 2 messages are between `send` and `receive`        |
| State colours lit at once   | 3     | 3 at most: `alt-deadlock`, `alt-lock-cost` | The state events of each step, below                                   |
| Distinct keys               | 4     | 0                                          | Count                                                                  |

## Per-step table

A step holds the events from its marker up to the next step's marker in the same run. The first step of each run opens at the run's first event (ST-27). A step whose marker is already used is a still (ST-29). The invariant is "The wallet balance equals its ledger balance" (B).

| #        | Step                              | Scenario                     | Marker, events           | Shows                                                                                                                                                             | Focal element                          | State colours                 | B                                     |
| -------- | --------------------------------- | ---------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ----------------------------- | ------------------------------------- |
| 1        | `stakes`                          | `read-committed-serial`      | `opening`, 0 to 5        | Row `wallet` comes in with 500.00 EUR. The ledger gets the opening entry. Withdrawal w-1 takes `PROCESSING`                                                       | Row `wallet`                           | In-flight                     | Holds                                 |
| 2        | `one-at-a-time`                   | `read-committed-serial`      | `first-read`, 6 to 15    | Row `w-1` comes in, then gets 380.00 EUR. Row `wallet` changes to 380.00 EUR. The ledger gets Dr 120.00 EUR. w-1 takes `COMMITTED` and sends `DONE`               | Row `w-1`, then row `wallet`           | In-flight, Committed          | Holds                                 |
| 3        | `good-day`                        | `read-committed-serial`      | `second-read`, 16 to 27  | Row `w-2` comes in with 380.00 EUR, then gets 300.00 EUR. Row `wallet` changes to 300.00 EUR. w-2 takes `COMMITTED`. Both `DONE` arrive, one after the other      | Row `wallet`                           | In-flight, Committed          | Holds                                 |
| 4        | `both-read`                       | `read-committed-pair`        | `first-read`, 0 to 10    | The run starts again. Rows `w-1` and `w-2` come in, each with 500.00 EUR. Both withdrawals take `PROCESSING`                                                      | Rows `w-1` and `w-2`                   | In-flight                     | Holds                                 |
| 5        | `second-waits`                    | `read-committed-pair`        | `first-write`, 11 to 12  | Row `w-1` gets 380.00 EUR. w-2 takes `BLOCKED`. The predict question opens                                                                                        | The chip `BLOCKED`                     | In-flight, Waiting            | (Holds)                               |
| 6        | `replaced`                        | `read-committed-pair`        | `first-commit`, 13 to 24 | Row `wallet` changes to 380.00 EUR. w-1 takes `COMMITTED` and sends `DONE`. w-2 takes `PROCESSING`; row `w-2` gets 420.00 EUR. Row `wallet` changes to 420.00 EUR | Row `wallet`: 380.00, then 420.00 EUR  | Committed, In-flight          | Holds                                 |
| 7        | `lost-update`                     | `read-committed-pair`        | `lost-update`, 25 to 32  | w-2 takes `COMMITTED` and sends `DONE`. The two `DONE` arrive together                                                                                            | The strip, then the two `DONE`         | Committed, In-flight          | Violated: 420.00, expected 300.00 EUR |
| 8        | `snapshot`                        | `snapshot-pair`              | `first-read`, 0 to 10    | As step 4                                                                                                                                                         | Rows `w-1` and `w-2`                   | In-flight                     | Holds                                 |
| 9        | `first-writer`                    | `snapshot-pair`              | `first-write`, 11 to 12  | As step 5. The predict question opens                                                                                                                             | The chip `BLOCKED`                     | In-flight, Waiting            | (Holds)                               |
| 10       | `version-check`                   | `snapshot-pair`              | `first-commit`, 13 to 22 | Row `wallet` changes to 380.00 EUR. w-1 takes `COMMITTED` and sends `DONE`. w-2 takes `ABORTED`, and row `w-2` shows `write-conflict`. The `DONE` of w-1 arrives  | The chip `ABORTED`                     | Committed, Failed, In-flight  | Holds                                 |
| 11       | `retry`                           | `snapshot-pair`              | `retry`, 23 to 35        | w-2 takes `RETRYING`. Row `w-2` changes to 380.00 EUR, then gets 300.00 EUR. Row `wallet` changes to 300.00 EUR. w-2 takes `COMMITTED`; its `DONE` arrives        | The chip `RETRYING`, then row `wallet` | Waiting, Committed, In-flight | Holds                                 |
| 12       | `alt-row-lock`                    | `row-lock-pair`              | `first-read`, 0 to 10    | As step 4. The predict question opens                                                                                                                             | Rows `w-1` and `w-2`                   | In-flight                     | Holds                                 |
| 13       | `alt-deadlock`                    | `row-lock-pair`              | `lock-wait`, 11 to 14    | w-1 takes `BLOCKED`. w-2 takes `BLOCKED`, then `ABORTED`. Row `w-2` shows `deadlock`                                                                              | The two `BLOCKED` chips                | Waiting, Failed               | (Holds)                               |
| 14       | `alt-lock-cost`                   | `row-lock-pair`              | `lock-granted`, 15 to 36 | w-1 takes `PROCESSING`, writes 380.00 EUR and commits; its `DONE` arrives. w-2 takes `RETRYING`, reads 380.00 EUR and commits 300.00 EUR; its `DONE` goes         | Row `wallet`                           | In-flight, Committed, Waiting | Holds                                 |
| 15       | `alt-serializable`                | `row-lock-pair`              | `done`, 37               | The `DONE` of w-2 is at the app. Nothing new moves                                                                                                                | None                                   | Committed                     | (Holds)                               |
| 16       | `two-wallets`                     | `snapshot-skew`              | `opening` (slice 2)      | Two wallet rows come in, each with 250.00 EUR                                                                                                                     | The two wallet rows                    | Slice 2                       | Slice 2                               |
| 17       | `both-check`                      | `snapshot-skew`              | `first-read` (slice 2)   | Rows `w-1` and `w-2` come in                                                                                                                                      | Rows `w-1` and `w-2`                   | Slice 2                       | Slice 2                               |
| 18       | `skew`                            | `snapshot-skew`              | `first-write` (slice 2)  | Each wallet row changes to 50.00 EUR. No chip shows `BLOCKED` or `ABORTED`                                                                                        | The two wallet rows                    | Slice 2                       | Slice 2                               |
| 19       | `limit-broken`                    | `snapshot-skew`              | `write-skew` (slice 2)   | The two `DONE` arrive. The strip shows the second invariant violated                                                                                              | The strip                              | Slice 2                       | Slice 2                               |
| 20       | `costs`                           | `snapshot-skew`              | still                    | The last frame of step 19                                                                                                                                         | None                                   |                               |                                       |
| 21       | `serializable-aborts`             | `serializable-snapshot-skew` | `first-read` (slice 2)   | The run starts again. w-2 takes `ABORTED`                                                                                                                         | The chip `ABORTED`                     | Slice 2                       | Slice 2                               |
| 22       | `serializable-rejects`            | `serializable-snapshot-skew` | `retry` (slice 2)        | w-2 takes `RETRYING`, then `REJECTED`. A `REJ` goes to the app                                                                                                    | The `REJ` packet                       | Slice 2                       | Slice 2                               |
| 23 to 24 | `when-not`, `level-names`         | `serializable-snapshot-skew` | still                    | The last frame of step 22                                                                                                                                         | None                                   |                               |                                       |
| 25 to 29 | `audit`, the four `decide-` steps | `snapshot-pair`              | still                    | The last frame of step 11                                                                                                                                         | None                                   |                               |                                       |

- Each step of a pair run has all its events at 0 ms. The player shows them in trace order, so the cards give the order in words.
- Steps 4, 8 and 12 show the same picture, because the three behaviours differ only after the reads. The cards say what each read takes: no lock, a snapshot, a shared lock.
- Wallet database gets two `state` events at the start of each pair run (`queued` to `processing`, from the fault). P1-18.B3 looks at the chip that they give.

## Reduced motion

In reduced motion each step ends on the frame of full motion, with its packets at rest and with order badges. The cards give the order of events in words: "w-1 commits 380.00 EUR. Then w-2 gets the lock." Each chip has its word, and each row its text, so no step needs colour to be read.

## Phone and narrow screens

### Camera focus for each step

Narrower than 864 px the camera shows a window (RSP-5). At 375 px it is 474 by 403 scene px. These five windows are computed from the boxes, with the window inside the scene (CAM-4). P1-18.B3 measures the built page.

| Window | Top-left | Shows whole                                                     | Steps that end on it                                                                                     |
| ------ | -------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| BA     | 16, 0    | Mobile app, Withdrawal w-1 and its rail                         | `version-check`                                                                                          |
| BB     | 150, 0   | Mobile app, Withdrawal w-2 and its rail                         | `good-day`, `lost-update`, `retry`, `alt-lock-cost`, `alt-serializable`, stills                          |
| BC     | 30, 69   | Withdrawal w-1 and Wallet database                              | `stakes`                                                                                                 |
| BD     | 150, 69  | Withdrawal w-2, Wallet database, and the chip of Withdrawal w-1 | `one-at-a-time`, `both-read`, `second-waits`, `snapshot`, `first-writer`, `alt-row-lock`, `alt-deadlock` |
| BE     | 680, 135 | Wallet ledger                                                   | `replaced`                                                                                               |

- Window BD is the window of the lesson: both chips and the three rows are in it. The chip of a node hangs at the node's right end (NEP-7a), so the chip of Withdrawal w-1 is at x 214 to 294, inside the window.
- No rail needs the pan of RSP-6: the app and one withdrawal are 432 px wide.
- In `version-check` the camera goes from the `ABORTED` chip (BD) to the `DONE` of w-1 at the app (BA). The step ends on BA, so the card names the abort and its error in words.
- `replaced` ends on the ledger. The question of the step is the balance, which is in Wallet database. P1-18.B3 looks at this: a request to end the step on BD is in [Requests](#requests-to-other-tasks).
- At 320 px the window is 444 px wide. Windows BA and BB still hold their two nodes. Window BD does not: it holds Wallet database, or one withdrawal with the table cut.
- At 768 px the window is 997 by 561 scene px. The five boxes are 1016 px wide, so the window does not hold both Withdrawal w-1 and Wallet ledger whole.
- The longest table cell of `costs` has 54 characters. The longest of E2 has 59, and the page of E2 cuts no text at 375 px.

## Compare mode

| Pair                       | Steps                             | What differs                                                                                                                        |
| -------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Fix, naive                 | The fix steps                     | The same picture up to `first-commit`. Then the left side shows `ABORTED` and `RETRYING`; the right shows 420.00 EUR and "Violated" |
| Fix, row lock              | `alt-row-lock` to `alt-lock-cost` | The right side shows two `BLOCKED` chips and `deadlock` in the row; the left shows one `BLOCKED` and `write-conflict`               |
| Fix, serializable snapshot | `alt-serializable`                | Nothing: the same 36 events. The card says so                                                                                       |

The four runs record `first-read`, `first-commit` and `done`, so no side has an empty binding for the steps above. The fix and the naive run do not share `write-conflict`, `retry` and `lost-update`.

## Requests to other tasks

1. **P1-04, slice 2.** The lesson needs, for the write-skew story: two wallet rows; a combined limit as a parameter; an invariant for the limit; a marker where the limit is first broken; `rejected` for the retry that the limit stops. The row keys of the two wallets must be short, because the key column is narrow.
2. **P1-18.B3.** Measure the table columns (K-7): the cards name the balance, the value that a withdrawal read, its version, and the error. If the table shows only two of these, the others are in the state diff.
3. **P1-18.B3.** Look at the end window of `replaced` and of `version-check` on a phone.
4. **Player (not in this batch).** The "concurrent" bracket on the timeline, which P1-17 names for B3, is not built. The two withdrawals side by side and the two `DONE` packets show the parallel work.

## Ready-to-paste scene block

The block is in [`lesson.toml`](../../../lessons/b3-isolation-levels-and-balances/lesson.toml). It is the source: this page does not repeat it.

## Verification

- `cargo run -p sdc -- check` reports no problem.
- `cargo run -p sdc -- build` stops at the two write-skew scenarios (SDC073): the model of `main` has no write-skew parameters.
- On a copy with those two runs replaced, `sdc build` compiled the lesson, and each marker of steps 1 to 15 and 25 to 29 was in its trace.
- Not done: a built page, captures at 1280, 768 and 375 px, element counts, compare mode on the page.
