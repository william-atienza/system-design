# D3 Saga for transfers: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: built by P1-18.D3, which measured the built page and corrected this page.

This page fixes where each actor of the D3 lesson is, and what each step shows. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/d3-saga-for-transfers/`](../../../lessons/d3-saga-for-transfers/), with 23 steps and six runs.
- The saga model (P1-06 slices 1 and 2, `crates/sim-models/src/saga.rs`, `saga::MARKERS`) and its [page](../../models/saga.md).
- Two book findings, BK-11 and BK-12, of [`book-insights.md`](../../plan/research/book-insights.md). The lesson file names the books and the chapters.
- Microsoft, Azure Architecture Center, [Saga design pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/saga). It gives the place of a step with no compensation (`when-not`).
- AICPA, [2017 Trust Services Criteria (With Revised Points of Focus – 2022)](https://www.aicpa-cima.com/resources/download/2017-trust-services-criteria-with-revised-points-of-focus-2022), series PI1. It is the source of the control mapping (`audit`).
- The table of `costs` comes from the runs of the model: see [The choreographed run](#the-choreographed-run).

**The choreographed run is not drawn.** The model has it, but the scene has no place for it: see [The choreographed run](#the-choreographed-run). The two alternative steps are stills of the fix. Their text agrees with the runs of the model.

**What is measured.** The built page: each of the 23 steps at 375 and 1280 px, with motion and with reduced motion, in 92 captures. A script measured each text of the scene against each other text and against the frame. No text ends in "…", and no text is on other text. The page tests of `packages/site/e2e` also examine both themes, 320, 768 and 1920 px, and compare mode.

## The scene at a glance

```text
x:   0  24      376         648    784    920          1200
                                                       CUSTOMER
y 64                          [ Mobile app ]
                                  |  ^
                                                       SERVICES
y208 [ Sender wallet ] <====== [ Transfers service ]
       KEY  STATUS  AMOUNT ===>   |  ^
y344                          [ Receiver wallet ]
                                KEY  STATUS  AMOUNT
                                                           DATA
y552 [ Wallet ledger ]
y560   wallet a | clearing    [ Saga log ]
       clearing | wallet b      KEY  STATUS  AMOUNT
```

Six nodes, three pairs of rails, three trust zones. The lesson needs four pictures that a viewer understands without the card:

| Picture                | Where                   | What the viewer sees                                                                                                                                |
| ---------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| The missing amount     | `partial`               | The ledger has `wallet a` Dr and `clearing` Cr, and no other line. Receiver wallet has no row. The two invariants show "Violated", with +120.00 EUR |
| The log continues      | `saga-log`, `continues` | Row `tr-1` of Saga log says `crediting`. Transfers service takes `CRASHED`, then `UP`. Then a `CREDIT` goes to Receiver wallet                      |
| A refund is a new line | `refund`                | The ledger gets two more lines: `clearing` Dr and `wallet a` Cr. The first two lines stay                                                           |
| Pending, not failed    | `alarm`, `needs-repair` | Saga log takes the chip `STUCK`, then `NEEDS REPAIR`. The two invariants show "Holds", and the ledger keeps 120.00 EUR in `clearing`                |

## Names

| Actor id    | Name on the node  | What it shows                                   | Why this name                                                                                   |
| ----------- | ----------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `app`       | Mobile app        | Sends the transfer and gets one result          | The R1 name (RP-1)                                                                              |
| `transfers` | Transfers service | Sends each command; the coordinator in the saga | The name of B2 (RP-13). The cards say "coordinator" after the card `saga-log` explains the word |
| `sender`    | Sender wallet     | The table `debits`: one row for each transfer   | The cards say "the sender wallet" for the service. 13 characters (NEP-4)                        |
| `receiver`  | Receiver wallet   | The table `credits`                             | As above. 15 characters                                                                         |
| `saga-log`  | Saga log          | The table `sagas`, and the alarm                | The word of the cards                                                                           |
| `ledger`    | Wallet ledger     | The journal of both wallet services             | It shows `Dr` and `Cr` (ST-12). The name of D1 and E1                                           |

## Layout on the 1200 by 675 grid

### The column is at x 784, not at x 168

This is a difference from RP-1 and RP-13 (RP-12). The reasons are measured:

- Transfers service has three pairs of rails. A pair needs one x or one y (ST-15, SDC092). A wallet is a table, 352 px wide, so two wallets do not fit left and right of the service with room for a packet. Thus one wallet is beside the service and one is below it.
- The vertical budget gives the rail to the wallet below 44 px, and no more (RP-52). Two packets at rest do not fit in 44 px, one above the other. The renderer puts them side by side, to the right of the rail.
- With the column at x 200 and the other wallet at the right, that row met the tags of the horizontal rail. The renderer then put a packet on a table of a different service. With Sender wallet below the service, a packet covered its `CRASHED` chip. Eight layouts were measured. The captures of the first seven are not kept.
- With the column at x 784, the row has free space to x 1178. Sender wallet is left of the service, 272 px away, and its chip is clear.
- The draft had the column at x 760. At 375 px with motion, the edge of the window then cut a latency label of the rail to Sender wallet in 5 steps (RSP-10). At x 784 each label that the camera follows is whole.

The cost: at 375 px, a still step shows the window at 0, 0, which holds Sender wallet and not the column (window SD).

### Zones

| Zone     | Actors                                            | Label (ID-12) |
| -------- | ------------------------------------------------- | ------------- |
| Customer | Mobile app                                        | `CUSTOMER`    |
| Services | Transfers service, Sender wallet, Receiver wallet | `SERVICES`    |
| Data     | Wallet ledger, Saga log                           | `DATA`        |

- Vertical budget (ST-8): 32 + 64 + 48 + 256 + 48 + 192 = 640, under 651. The Services band is 256 px: from the top of Sender wallet (y 148) to the bottom of Receiver wallet (y 404).
- No actor moves to a different zone (ST-10). Such a move gives no room here: the ledger is the highest box of Data, and it holds the money.
- The Edge zone and the External parties zone are not drawn.

### Actors and edges

The two tables are in [`r1-actor-positions.md`](../r1-actor-positions.md#lessons-on-the-saga-model), with RP-50 to RP-55. This page does not repeat them. The `[scene]` block of [`lesson.toml`](../../../lessons/d3-saga-for-transfers/lesson.toml) is the source.

- Each centre is on the 8 px grid, and each box keeps 24 px from the edges of the scene (ST-4).
- The rails: 80 px from the app to the service, 272 px from the service to Sender wallet, 44 px from the service to Receiver wallet. Each is straight (ST-15).
- No rail goes through a box (NEP-19). No table has an edge (ST-17).

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element       | Where in D3                                                                                                                                                                     | Rule           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Packet labels | Commands: `TRANSFER` (`transfer`), `DEBIT` (`debit`), `CREDIT` (`credit`), `REFUND` (`refund`), `CANCEL` (`cancel`). To the app: `COMPLETED` (`completed`), `FAILED` (`failed`) | NEP-24         |
| Reply labels  | `OK` (a debit or a credit), `NO` (a refused credit), `BACK` (a refund), `VOID` (a cancelled or late step). Each label is a full word                                            | NEP-25, SDC095 |
| Amount tag    | Each message carries 120.00 EUR                                                                                                                                                 | MON-1          |
| Chips         | `WAITING`, `DONE`, `FAILED` on the app. `CRASHED`, `UP` on a service. `STUCK`, `NEEDS REPAIR` on Saga log                                                                       | K-10           |
| Tables        | KEY, STATUS, AMOUNT. One row, `tr-1`                                                                                                                                            | K-7            |
| T-account     | One line for each leg, with `Dr` and `Cr`: `wallet a`, `clearing`, `wallet b`                                                                                                   | K-9, MON-7     |
| Return arrow  | The refund and the cancel show the double-stroke arrow and the Compensating role, as P1-17 names them for D3                                                                    | P1-17          |

`stuck` and `needs-repair` have the Waiting role, with the hourglass and the word (K-30). So a state never looks like a success, and no step needs colour.

## Designs and runs

| Scenario           | Played by                 | Set                                                          | Markers, in trace order                                                                                                                              |
| ------------------ | ------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `no-saga-good`     | stakes, naive             | `no-saga`, no fault                                          | `start`, `debited`, `credited`, `done`                                                                                                               |
| `no-saga-crash`    | break                     | `no-saga`; crash of `transfers` at its 2nd commit            | `start`, `debited`, `coordinator-crashed`, `partial-transfer`                                                                                        |
| `saga-crash`       | fix, alternatives, decide | `orchestrated`; the same crash                               | `start`, `saga-started`, `debited`, `coordinator-crashed`, `credited`, `completed`, `done`                                                           |
| `saga-refused`     | trade-offs                | `orchestrated`, account `closed`                             | `start`, `saga-started`, `debited`, `credit-refused`, `compensation-started`, `refunded`, `compensated`, `failed`                                    |
| `saga-late-credit` | when-not                  | `orchestrated`; `credit` 3,000 ms late; retry 2,000 ms       | `start`, `saga-started`, `debited`, `compensation-started`, `credit-cancelled`, `refunded`, `compensated`, `failed`, `late-step-rejected`            |
| `saga-repair`      | compliance                | `orchestrated`, `closed`; `sender` down; retry 86,400,000 ms | `start`, `saga-started`, `debited`, `credit-refused`, `compensation-started`, `wallet-crashed`, `saga-stuck`, `compensation-retried`, `needs-repair` |

- Each actor is in each run, at the same place (CMP-4). Saga log has no row in the two `no-saga` runs.
- `saga-late-credit` has a `retry-after` of 2,000 ms. With the default of 200 ms, three `CREDIT` packets at rest were on each other.
- `saga-repair` has a `retry-after` of 86,400,000 ms (1 day), the largest value. The alarm then comes before the first retry, so the step `alarm` has one event. The run has 1 retry. With 60,000 ms it had 11, and with 3 retries the slips still touched. P1-18.D3 raised the largest value in the model for this run.

## Complexity counts

| Budget                     | Limit | D3, single view             | How measured                                      |
| -------------------------- | ----- | --------------------------- | ------------------------------------------------- |
| Nodes                      | 9     | 6                           | Count                                             |
| Edges                      | 12    | 6                           | Count                                             |
| SVG elements               | 400   | 107 to 207; 156 with motion | The built page                                    |
| Packets at rest            | 4     | 4 at most, 1 in `retries`   | The built page                                    |
| Elements animating at once | 12    | 9 at most                   | A count in each frame of each step                |
| State colours lit at once  | 3     | 3 at most                   | Steps 10, 13, 16: In-flight, Compensating, Failed |
| Distinct keys              | 4     | 0                           | Count                                             |

## Per-step table

A step holds the events from its marker up to the marker of the next step in the same run. The first step of a run opens at the first event (ST-27). A step that binds a marker that is already used is a still (ST-29). Columns W, D and C are the three invariants of the model at the end of the step: "Every transfer ends completed or fully compensated", "Debits equal credits", "Clearing account returns to zero". H is holds, V is violated. The lesson shows W and C. D holds in each step, and a third row puts the deck below the window at 1280 by 800 px.

| #        | Step                          | Scenario           | Marker, events                   | Shows                                                                                                                                                                                                    | Focal element                     | W, D, C |
| -------- | ----------------------------- | ------------------ | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ------- |
| 1        | `stakes`                      | `no-saga-good`     | `start`, 0 to 7                  | The app takes `WAITING`. `TRANSFER` goes to the service, and `DEBIT` goes to Sender wallet                                                                                                               | The `DEBIT` packet                | H, H, H |
| 2        | `two-commits`                 | `no-saga-good`     | `debited`, 8 to 26               | The ledger gets 2 lines, and Sender wallet gets row `tr-1`, `posted`. Then `CREDIT`, 2 more lines, and the row of Receiver wallet. The app takes `DONE`                                                  | The ledger: 2 lines, then 4       | H, H, H |
| 3        | `debit-crash`                 | `no-saga-crash`    | `start`, 0 to 16                 | As steps 1 and 2 up to the reply of Sender wallet. Then the service takes `CRASHED`. The predict question opens                                                                                          | The chip `CRASHED`                | H, H, H |
| 4        | `partial`                     | `no-saga-crash`    | `partial-transfer`, 17 to 20     | W and C change to violated. The service takes `UP`, and no packet goes. Receiver wallet has no row                                                                                                       | The strip: +120.00 EUR            | V, H, V |
| 5        | `saga-log`                    | `saga-crash`       | `start`, 0 to 17                 | Saga log gets row `tr-1`, `debiting`. After the debit, the row says `crediting`. Then the service takes `CRASHED`                                                                                        | Row `tr-1` of Saga log            | H, H, H |
| 6        | `continues`                   | `saga-crash`       | `coordinator-crashed`, 18 to 32  | The service takes `UP` at 560 ms. `CREDIT` goes at 660 ms. The ledger gets lines 3 and 4. The row says `completed`, and the app takes `DONE`                                                             | The `CREDIT` packet, then the row | H, H, H |
| 7 to 8   | `alt-events`, `alt-one-place` | `saga-crash`       | still                            | The last frame of step 6. The scene cannot draw their own run                                                                                                                                            | None                              | H, H, H |
| 9        | `refused`                     | `saga-refused`     | `start`, 0 to 21                 | The debit, as before. `CREDIT` goes, Receiver wallet gets row `tr-1`, `rejected`, and its reply comes. The predict question opens                                                                        | The row `rejected`                | H, H, H |
| 10       | `refund`                      | `saga-refused`     | `compensation-started`, 22 to 35 | The saga row says `refunding`. `REFUND` goes to Sender wallet. The ledger gets lines 3 and 4; the row of Sender wallet says `refunded`. The app takes `FAILED`                                           | Lines 3 and 4 of the ledger       | H, H, H |
| 11       | `costs`                       | `saga-refused`     | still                            | The last frame of step 10                                                                                                                                                                                | None                              | H, H, H |
| 12       | `no-reply`                    | `saga-late-credit` | `start`, 0 to 17                 | The debit, as before. One `CREDIT` goes and does not arrive. The predict question opens                                                                                                                  | The `CREDIT` packet on its rail   | H, H, H |
| 13       | `cancel-first`                | `saga-late-credit` | `compensation-started`, 18 to 38 | At 1,060 ms the saga row says `cancelling`. `CANCEL` goes; Receiver wallet gets row `tr-1`, `cancelled`. Then `refunding`, `REFUND`, lines 3 and 4, `compensated`. At 3,080 ms the late `CREDIT` arrives | The row `cancelled`               | H, H, H |
| 14       | `late-credit`                 | `saga-late-credit` | `late-step-rejected`, 39 to 41   | The row stays `cancelled`, the ledger gets no line, and a reply goes back                                                                                                                                | The row `cancelled`: no change    | H, H, H |
| 15       | `when-not`                    | `saga-late-credit` | still                            | The last frame of step 14                                                                                                                                                                                | None                              | H, H, H |
| 16       | `refund-fails`                | `saga-repair`      | `start`, 0 to 26                 | As step 9, then `refunding` and `REFUND`. Sender wallet takes `CRASHED`: no line 3                                                                                                                       | The chip `CRASHED`                | H, H, H |
| 17       | `alarm`                       | `saga-repair`      | `saga-stuck`, 27                 | At 1,100 ms Saga log takes the chip `STUCK`, with `tr-1`. Nothing travels                                                                                                                                | The chip `STUCK`                  | H, H, H |
| 18       | `retries`                     | `saga-repair`      | `compensation-retried`, 28 to 29 | 1 `REFUND` packet goes at 86,400,100 ms. It is lost at the crashed wallet                                                                                                                                | The lost `REFUND` packet          | H, H, H |
| 19       | `needs-repair`                | `saga-repair`      | `needs-repair`, 30 to 31         | At 172,800,100 ms the saga row says `needs-repair`, and Saga log takes `NEEDS REPAIR`. The ledger keeps 120.00 EUR in `clearing`                                                                         | The chip `NEEDS REPAIR`           | H, H, H |
| 20       | `audit`                       | `saga-repair`      | still                            | The last frame of step 19                                                                                                                                                                                | None                              | H, H, H |
| 21 to 23 | The three `decide-` steps     | `saga-crash`       | still                            | The last frame of step 6                                                                                                                                                                                 | None                              | H, H, H |

- In step 19 the two invariants hold because the saga is pending: the expected value of `clearing` is 120.00 EUR. The card says so, and tells the reader to read the state.
- The stills of steps 7, 8 and 21 to 23 bind `coordinator-crashed`, which step 6 has. A still that binds `completed` takes events 29 to 32 from step 6.
- Each run starts with the debit again. The cards of steps 9, 12 and 16 do not describe it a second time.

## Reduced motion

In reduced motion each step ends on the frame of full motion, with its packets at rest and with order badges. The cards give the order of events in words: "The sender wallet commits the debit. The transfers service gets the reply. Then it crashes." Each chip has its word, and each row its text.

Known gap: in step 9 the `NO` slip covers the lower edge of the box of Transfers service, not its name. The rail to Receiver wallet is 44 px long, and two slips stand beside it.

## Phone and narrow screens

Narrower than 864 px the camera shows a window (RSP-5). At 375 px it is 474 by 403 scene px. The built page gives these results:

- No text is on other text.
- The windows are in [`r1-actor-positions.md`](../r1-actor-positions.md#lessons-on-the-saga-model). Steps 2, 6 and 10 end on SA: the column, whole. Steps 9 and 12 to 14 end on SB. Steps 3 to 5 end on SE: the app, and Transfers service with its chip. So the window of step 5 has `CRASHED` (CAM-14), and the last row of Saga log is outside it. Steps 17 and 19 end on SC: Receiver wallet and Saga log, whole. Each still ends on SD.
- Step 18 ends on the lost `REFUND`, whole, between Sender wallet and the column. The edge cuts the two boxes, which are dimmed.
- With motion, no edge cuts a chip, a slip or a tag that the step shows (RSP-10).
- With reduced motion, the edge cuts the amount tag of an earlier slip in 10 steps, by 18 to 78 px. Each step shows all its slips at once, and the window holds the last. The hop list and the step list give each amount.
- The table of `costs` has two columns, as in each other lesson (LSN-13). It fits at 320 px.
- At 1280 px with motion, the camera goes nearer in steps 4, 14, 17, 18 and 19, and its edge cuts Sender wallet, which is dimmed (CAM-5). With reduced motion the frame cuts no text.

## Compare mode

| Pair                | Steps                | What differs                                                                                         |
| ------------------- | -------------------- | ---------------------------------------------------------------------------------------------------- |
| Naive, fix          | Each step but step 8 | The same picture up to the crash. Then the fix sends `CREDIT`, and the naive design shows "Violated" |
| Fix, reconcile only | 8                    | The reconcile-only design is the break run, so its name is "Naive design"                            |

In steps 10, 11, 13 to 15 and 17 to 20 the naive run has no such moment. The card then says "This did not happen in this run."

The live compare pair, orchestrated against choreographed, is a follow-up: #350.

## The choreographed run

The player draws a run only when the scene of the lesson has each actor and each edge of its trace. The choreographed run has a broker, with a pair of edges to each of the three services. The scene has one actor list for all runs. So one scene must hold these pairs:

- Transfers service with Sender wallet and with Receiver wallet (the orchestrated runs).
- The broker with Transfers service, Sender wallet and Receiver wallet (the choreographed runs).

Each pair needs one x or one y (ST-15, SDC092), and no rail goes through a box (NEP-19). Four actors with these five pairs have no such places:

1. Transfers, Sender and the broker make a triangle: each two of them need a line. Two different boxes cannot have the same x and the same y. So all three have one x, or all three have one y, and the outer rail goes through the middle box.
2. The same is true for Transfers, Receiver and the broker.

The vertical budget is also full (640 of 651), and the choreographed tables need two rows.

Two changes can draw it. P1-05 or P1-21 can let a scenario name its own scene. Or the model can put a hub between the services in both forms. Both need a decision (`needs:arch`).

The text of `alt-events`, `alt-one-place` and `costs` was checked against runs of the model:

| Claim                                       | What the run shows                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| No service sends commands                   | No `debit` or `credit` message. Each service publishes events to the broker                |
| The debit and the outbox row are one commit | One commit has the entry and the row                                                       |
| A duplicate event posts nothing             | A run with a `duplicate` fault has one credit entry                                        |
| No one place shows the step                 | The Transfers service has a timer and an alarm. The alarm gives the transfer, not the step |
| 160 ms, and 120 ms with a coordinator       | The latency of a good day in the two forms                                                 |
| The two forms have the same invariants      | The same ids and labels, and both hold with a crash                                        |

## Requests to other tasks

1. **Decision (`needs:arch`, #350).** A scene for each scenario, or a hub in both forms: see [The choreographed run](#the-choreographed-run).
2. **Player.** A row with a field that changes to `cancelled` is struck through (K-8). The `outbox` row of the receiver has the event `cancelled`, but that event is published. It has no effect until a lesson draws that run.

## Ready-to-paste scene block

The block is in [`lesson.toml`](../../../lessons/d3-saga-for-transfers/lesson.toml). It is the source: this page does not repeat it.

## Verification

- `cargo run -p sdc -- check` reports no problem. The golden test compares the six traces.
- `packages/site/e2e/a11y/d3-page.spec.ts` has the expectations of this page, written by hand. `camera.spec.ts` has the end of each step.
- `vale lessons/d3-saga-for-transfers` reports no finding.
- Not done: a second reader for the text.
