# D3 Saga for transfers: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: slice D3, draft. P1-18.D3 wires the lesson, measures the built page again and corrects this page.

This page fixes where each actor of the D3 lesson is, and what each step shows. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/d3-saga-for-transfers/`](../../../lessons/d3-saga-for-transfers/), with 23 steps and six runs.
- The saga model (P1-06 slice 1, `crates/sim-models/src/saga.rs`, `saga::MARKERS`) and its [page](../../models/saga.md).
- Two book findings, BK-11 and BK-12, of [`book-insights.md`](../../plan/research/book-insights.md). The lesson file names the books and the chapters.

**Two points stop the lesson.** Both are in [Requests to other tasks](#requests-to-other-tasks).

1. `sdc check` reports SDC095 four times for this lesson. The saga model of slice 1 gives one packet label to a command and to its reply (NEP-25). The model must rename the five replies.
2. The choreographed form is not built. Its two cards and one column of the `costs` table follow the P1-06 spec. [Points that need the golden of slice 2](#points-that-need-the-golden-of-slice-2) lists them.

**What is measured and what is not.** The page was built on this machine with two changes that are not in the commit: the status `unreviewed`, and the five reply names of request 1 (`ok`, `ok`, `no`, `back`, `void`). With those names, `sdc check` and `sdc build` accept the lesson and each marker is in its trace. Each of the 23 steps was looked at, at 375, 768 and 1280 px, with motion and with reduced motion: 138 captures, in `/mnt/project-files/batch18/lane-b/`. A script measured each text of the scene against each other text and against the frame. Not measured: the dark theme, compare mode, animating elements, state colours.

## The scene at a glance

```text
x:   0  24      376         624    760    896          1200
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

| Picture                | Where                   | What the viewer sees                                                                                                                            |
| ---------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| The missing amount     | `partial`               | The ledger has `wallet a` Dr and `clearing` Cr, and no other line. Receiver wallet has no row. Two invariants show "Violated", with +120.00 EUR |
| The log continues      | `saga-log`, `continues` | Row `tr-1` of Saga log says `crediting`. Transfers service takes `CRASHED`, then `UP`. Then a `CRE` goes to Receiver wallet                     |
| A refund is a new line | `refund`                | The ledger gets two more lines: `clearing` Dr and `wallet a` Cr. The first two lines stay                                                       |
| Pending, not failed    | `alarm`, `needs-repair` | Saga log takes the chip `STUCK`, then `NEEDS REPAIR`. The three invariants show "Holds", and the ledger keeps 120.00 EUR in `clearing`          |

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

### The column is at x 760, not at x 168

This is a difference from RP-1 and RP-13 (RP-12). The reasons are measured:

- Transfers service has three pairs of rails. A pair needs one x or one y (ST-15, SDC092). A wallet is a table, 352 px wide, so two wallets do not fit left and right of the service with room for a packet. Thus one wallet is beside the service and one is below it.
- The vertical budget gives the rail to the wallet below 44 px, and no more (RP-52). Two packets at rest do not fit in 44 px, one above the other. The renderer puts them side by side, to the right of the rail.
- With the column at x 200 and the other wallet at the right, that row met the tags of the horizontal rail. The renderer then put a packet on a table of a different service. With Sender wallet below the service, a packet covered its `CRASHED` chip. Seven layouts were measured; the captures of the first six are not kept.
- With the column at x 760, the row has free space to x 1154. Sender wallet is left of the service, 248 px away, and its chip is clear.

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
- The rails: 80 px from the app to the service, 248 px from the service to Sender wallet, 44 px from the service to Receiver wallet. Each is straight (ST-15).
- No rail goes through a box (NEP-19). No table has an edge (ST-17).

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element       | Where in D3                                                                                                                                            | Rule           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| Packet labels | Commands: `TRA` (`transfer`), `DEB` (`debit`), `CRE` (`credit`), `REF` (`refund`), `CAN` (`cancel`). To the app: `COM` (`completed`), `FAI` (`failed`) | NEP-24         |
| Reply labels  | With the names of request 1: `OK`, `NO`, `BACK`, `VOID`. Each label has four letters or fewer. With the names of slice 1: four clashes                 | NEP-25, SDC095 |
| Amount tag    | Each message carries 120.00 EUR                                                                                                                        | MON-1          |
| Chips         | `WAITING`, `DONE`, `FAILED` on the app. `CRASHED`, `UP` on a service. `STUCK`, `NEEDS REPAIR` on Saga log                                              | K-10           |
| Tables        | KEY, STATUS, AMOUNT. One row, `tr-1`                                                                                                                   | K-7            |
| T-account     | One line for each leg, with `Dr` and `Cr`: `wallet a`, `clearing`, `wallet b`                                                                          | K-9, MON-7     |
| Return arrow  | The refund and the cancel show the double-stroke arrow and the Compensating role, as P1-17 names them for D3                                           | P1-17          |

`docs/models/saga.md` says that `stuck` and `needs-repair` have no palette role. The built page shows both as a chip with its word, so no step needs colour.

## Designs and runs

| Scenario           | Played by                 | Set                                                      | Markers, in trace order                                                                                                                              |
| ------------------ | ------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `no-saga-good`     | stakes, naive             | `no-saga`, no fault                                      | `start`, `debited`, `credited`, `done`                                                                                                               |
| `no-saga-crash`    | break                     | `no-saga`; crash of `transfers` at its 2nd commit        | `start`, `debited`, `coordinator-crashed`, `partial-transfer`                                                                                        |
| `saga-crash`       | fix, alternatives, decide | `orchestrated`; the same crash                           | `start`, `saga-started`, `debited`, `coordinator-crashed`, `credited`, `completed`, `done`                                                           |
| `saga-refused`     | trade-offs                | `orchestrated`, account `closed`                         | `start`, `saga-started`, `debited`, `credit-refused`, `compensation-started`, `refunded`, `compensated`, `failed`                                    |
| `saga-late-credit` | when-not                  | `orchestrated`; `credit` 3,000 ms late; retry 2,000 ms   | `start`, `saga-started`, `debited`, `compensation-started`, `credit-cancelled`, `refunded`, `compensated`, `failed`, `late-step-rejected`            |
| `saga-repair`      | compliance                | `orchestrated`, `closed`; `sender` down; retry 60,000 ms | `start`, `saga-started`, `debited`, `credit-refused`, `compensation-started`, `wallet-crashed`, `saga-stuck`, `compensation-retried`, `needs-repair` |

- Each actor is in each run, at the same place (CMP-4). Saga log has no row in the two `no-saga` runs.
- `saga-late-credit` has a `retry-after` of 2,000 ms. With the default of 200 ms, three `CRE` packets at rest were on each other.
- `saga-repair` has a `retry-after` of 60,000 ms, the largest value. The alarm then comes before the first retry, so the step `alarm` has one event. The run has 11 retries, not 19.

## Complexity counts

| Budget                     | Limit | D3, single view              | How measured                            |
| -------------------------- | ----- | ---------------------------- | --------------------------------------- |
| Nodes                      | 9     | 6                            | Count                                   |
| Edges                      | 12    | 6                            | Count                                   |
| SVG elements               | 400   | 107 to 207; 288 in `retries` | The built page, reduced motion, 1280 px |
| Packets at rest            | 4     | 4 at most; 11 in `retries`   | The built page. See known gap 2         |
| Elements animating at once | 12    | Not measured                 | P1-18.D3 measures it                    |
| State colours lit at once  | 3     | Not measured                 | P1-18.D3 measures it                    |
| Distinct keys              | 4     | 0                            | Count                                   |

## Per-step table

A step holds the events from its marker up to the marker of the next step in the same run. The first step of a run opens at the first event (ST-27). A step that binds a marker that is already used is a still (ST-29). Columns W, D and C are the three invariants at the end of the step: "Every transfer ends completed or fully compensated", "Debits equal credits", "Clearing account returns to zero". H is holds, V is violated.

| #        | Step                          | Scenario           | Marker, events                   | Shows                                                                                                                                                       | Focal element                  | W, D, C |
| -------- | ----------------------------- | ------------------ | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------- |
| 1        | `stakes`                      | `no-saga-good`     | `start`, 0 to 7                  | The app takes `WAITING`. `TRA` goes to the service, and `DEB` goes to Sender wallet                                                                         | The `DEB` packet               | H, H, H |
| 2        | `two-commits`                 | `no-saga-good`     | `debited`, 8 to 26               | The ledger gets 2 lines, and Sender wallet gets row `tr-1`, `posted`. Then `CRE`, 2 more lines, and the row of Receiver wallet. The app takes `DONE`        | The ledger: 2 lines, then 4    | H, H, H |
| 3        | `debit-crash`                 | `no-saga-crash`    | `start`, 0 to 16                 | As steps 1 and 2 up to the reply of Sender wallet. Then the service takes `CRASHED`. The predict question opens                                             | The chip `CRASHED`             | H, H, H |
| 4        | `partial`                     | `no-saga-crash`    | `partial-transfer`, 17 to 20     | Two invariants change to violated. The service takes `UP`, and no packet goes. Receiver wallet has no row                                                   | The strip: +120.00 EUR         | V, H, V |
| 5        | `saga-log`                    | `saga-crash`       | `start`, 0 to 17                 | Saga log gets row `tr-1`, `debiting`. After the debit, the row says `crediting`. Then the service takes `CRASHED`                                           | Row `tr-1` of Saga log         | H, H, H |
| 6        | `continues`                   | `saga-crash`       | `coordinator-crashed`, 18 to 32  | The service takes `UP` at 560 ms. `CRE` goes at 660 ms. The ledger gets lines 3 and 4. The row says `completed`, and the app takes `DONE`                   | The `CRE` packet, then the row | H, H, H |
| 7 to 8   | `alt-events`, `alt-one-place` | `saga-crash`       | still                            | The last frame of step 6. Slice 2 gives these steps their own run                                                                                           | None                           | H, H, H |
| 9        | `refused`                     | `saga-refused`     | `start`, 0 to 21                 | The debit, as before. `CRE` goes, Receiver wallet gets row `tr-1`, `rejected`, and its reply comes. The predict question opens                              | The row `rejected`             | H, H, H |
| 10       | `refund`                      | `saga-refused`     | `compensation-started`, 22 to 35 | The saga row says `refunding`. `REF` goes to Sender wallet. The ledger gets lines 3 and 4; the row of Sender wallet says `refunded`. The app takes `FAILED` | Lines 3 and 4 of the ledger    | H, H, H |
| 11       | `costs`                       | `saga-refused`     | still                            | The last frame of step 10                                                                                                                                   | None                           | H, H, H |
| 12       | `no-reply`                    | `saga-late-credit` | `start`, 0 to 17                 | The debit, as before. One `CRE` goes and does not arrive. The predict question opens                                                                        | The `CRE` packet on its rail   | H, H, H |
| 13       | `cancel-first`                | `saga-late-credit` | `compensation-started`, 18 to 38 | At 1,060 ms the saga row says `cancelling`. `CAN` goes; Receiver wallet gets row `tr-1`, `cancelled`. Then `refunding`, `REF`, lines 3 and 4, `compensated` | The row `cancelled`            | H, H, H |
| 14       | `late-credit`                 | `saga-late-credit` | `late-step-rejected`, 39 to 41   | At 3,080 ms the late `CRE` arrives. The row stays `cancelled`, the ledger gets no line, and a reply goes back                                               | The row `cancelled`: no change | H, H, H |
| 15       | `when-not`                    | `saga-late-credit` | still                            | The last frame of step 14                                                                                                                                   | None                           | H, H, H |
| 16       | `refund-fails`                | `saga-repair`      | `start`, 0 to 26                 | As step 9, then `refunding` and `REF`. Sender wallet takes `CRASHED`: no line 3                                                                             | The chip `CRASHED`             | H, H, H |
| 17       | `alarm`                       | `saga-repair`      | `saga-stuck`, 27                 | At 1,100 ms Saga log takes the chip `STUCK`, with `tr-1`. Nothing travels                                                                                   | The chip `STUCK`               | H, H, H |
| 18       | `retries`                     | `saga-repair`      | `compensation-retried`, 28 to 49 | 11 `REF` packets go, from 60,100 ms to 122,820,100 ms. Each is lost at the crashed wallet                                                                   | The lost `REF` packets         | H, H, H |
| 19       | `needs-repair`                | `saga-repair`      | `needs-repair`, 50 to 51         | At 172,800,100 ms the saga row says `needs-repair`, and Saga log takes `NEEDS REPAIR`. The ledger keeps 120.00 EUR in `clearing`                            | The chip `NEEDS REPAIR`        | H, H, H |
| 20       | `audit`                       | `saga-repair`      | still                            | The last frame of step 19                                                                                                                                   | None                           | H, H, H |
| 21 to 23 | The three `decide-` steps     | `saga-crash`       | still                            | The last frame of step 6                                                                                                                                    | None                           | H, H, H |

- In step 19 the invariants hold because the saga is pending: the expected value of `clearing` is 120.00 EUR. The card says so, and tells the reader to read the state.
- The stills of steps 7, 8 and 21 to 23 bind `coordinator-crashed`, which step 6 has. A still that binds `completed` takes events 29 to 32 from step 6.
- Each run starts with the debit again. The cards of steps 9, 12 and 16 do not describe it a second time.

## Reduced motion

In reduced motion each step ends on the frame of full motion, with its packets at rest and with order badges. The cards give the order of events in words: "The sender wallet commits the debit. The transfers service gets the reply. Then it crashes." Each chip has its word, and each row its text.

Known gaps:

1. **A table cuts two state words.** The STATUS cell of Saga log shows `compensa…` and `needs-re…`, at each width (steps 10 to 15, 19, 20). The chip `NEEDS REPAIR` gives that word whole; no chip gives `compensated`. Request 2.
2. **Step 18 has 11 packets at rest.** They are the same packet, `REF` with 120.00 EUR, and they lie on each other. Their order badges also touch (45 pairs). NEP-32 has no rule for a step with more than four messages on one rail. Request 3.

## Phone and narrow screens

Narrower than 864 px the camera shows a window (RSP-5). At 375 px it is 474 by 403 scene px. The built page gives these results, with motion and with reduced motion:

- No text is on other text, in each step but step 18 (known gap 2).
- The windows are in [`r1-actor-positions.md`](../r1-actor-positions.md#lessons-on-the-saga-model). Steps 2, 6 and 10 end on SA: the column, whole. Steps 9 and 12 to 14 end on SB. Steps 5, 17 and 19 end on SC: Receiver wallet and Saga log, whole. Each still ends on SD.
- A step that sends to Sender wallet ends between that wallet and the column (steps 1, 3, 4, 16, 18). The window then holds the rail and its packets, and its edge cuts one box. The camera does this in each lesson (CAM-14).
- The edge of a window cuts a tag or a latency label in 8 steps of 23 in reduced motion, and a latency label in 5 steps with motion. In step 2 it cuts the amount tag of a reply by 29 px. A reply with no amount tag has no such cut (request 1).
- The longest cell of the `costs` table has 25 characters. The page cuts no text of that table at 375 px.
- At 768 px the window is 997 by 561 scene px. Its lower edge cuts 3 px of one ledger line in 12 steps. Saga log at y 560 shows its name whole there (RP-53).
- At 1280 px with reduced motion, the frame cuts no text. With motion, the camera goes nearer in 4 steps and cuts 5 px of the AMOUNT column of Sender wallet.

## Compare mode

Not measured: the choreographed run does not exist.

| Pair                | Steps                         | What differs (to check with slice 2)                                                         |
| ------------------- | ----------------------------- | -------------------------------------------------------------------------------------------- |
| Fix, naive          | The fix steps                 | The same picture up to the crash. Then the left side sends `CRE`; the right shows "Violated" |
| Fix, choreographed  | `alt-events`, `alt-one-place` | The right side has no command from Transfers service, and no row in Saga log                 |
| Fix, reconcile only | none                          | The break run. Its text is the last item of `when-not`                                       |

## Points that need the golden of slice 2

Each sentence here follows the P1-06 spec, lane A of batch 18, BK-11 or BK-12. No trace shows it yet.

| #   | Where                             | The claim                                                                                            | What slice 2 must show                                                    |
| --- | --------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1   | `alt-events`                      | "No service sends commands."                                                                         | No `debit` or `credit` message from `transfers`                           |
| 2   | `alt-events`                      | "The sender wallet commits the debit and an outbox row in one transaction."                          | The entry and the outbox row in one commit                                |
| 3   | `alt-events`                      | "The receiver wallet gets the event of that row and commits the credit."                             | The name of the event, and the actor that carries it (a relay, a broker)  |
| 4   | `alt-events`                      | "A duplicate event posts nothing."                                                                   | A run with a `duplicate` fault, and one credit entry                      |
| 5   | `alt-one-place`                   | "The last service knows that a transfer is complete, and the first service gives the refund."        | Which actor answers the app, and which actor posts the refund             |
| 6   | `alt-one-place`                   | "If an event does not arrive, no one place shows it."                                                | The choreographed form has no saga row. If it has one, change the card    |
| 7   | `costs`, column Choreography      | Five cells: no one place; each knows one event; a timer in each service; a relay for each step       | The timer of each service, and the relay                                  |
| 8   | `decide-deadline`, `cancel-first` | "When the timer runs out, read the state again." The orchestrated run shows this as the cancel       | The timer of the choreographed form, and its read before the compensation |
| 9   | `lesson.toml`                     | The scenario `choreographed-crash`, the design `choreographed`, and the markers of the two alt steps | The value of `variant`, the marker names, and the same crash              |
| 10  | The scene                         | Each new actor and edge of the choreographed form                                                    | Places in the free regions of RP-55. At most 9 nodes and 12 edges         |
| 11  | The three invariants              | "The two forms share one invariant definition."                                                      | The same ids and labels                                                   |

## Requests to other tasks

1. **Model, P1-06 (stops the lesson).** `debit` and `debited` give the label `DEB`. `credit` and `credited` give `CRE`. `refund`, `refunded` and `refused` give `REF`. `cancel` and `cancelled` give `CAN` (NEP-24). SDC095 refuses the lesson. Rename the five replies. The names of this measurement: `ok` (to a debit and to a credit), `back` (to a refund), `no` (a refused credit), `void` (a cancelled or late step). This changes the snapshots of slice 1. A reply with no `amount` also removes a tag that the reader does not need. The patch of the measurement is five lines of `Answer::route`.
2. **Model or player.** The `sagas` row has the fields `status` and `amount`. The table has no room for `compensated` and `needs-repair` beside an amount. The row of `sagas` needs no amount: the wallet rows and the ledger show it.
3. **Player (not in this batch).** A rule for many packets at rest on one rail: show one packet and a count.
4. **Technical Writer.** The word list has "clearing account" with the meaning of G1: money that the processor owes. D3 uses it for the money between the debit and the credit. One row must cover both, or D3 needs a different word. Six new words are in the list: saga, compensation, coordinator, command, tombstone, needs-repair.
5. **SME.** Three sentences have no source: the SOC 2 mapping in `audit`, "Indicative" in `costs`, and "make it the last step" in `when-not`.

## Ready-to-paste scene block

The block is in [`lesson.toml`](../../../lessons/d3-saga-for-transfers/lesson.toml). It is the source: this page does not repeat it.

## Verification

- With the names of request 1: `cargo run -p sdc -- check` reports no problem, `cargo run -p sdc -- build` compiles the lesson (28,428 B, about 5,965 B gzipped), and each marker of the 23 steps is in its trace. `vale lessons/d3-saga-for-transfers` reports no finding.
- With the model of `main`: `sdc check` reports four SDC095 errors and no other problem.
- The script has 1,110 words with its outcomes and questions. D1 on `main` has 1,121, counted the same way.
- No golden trace and no digest line is in the commit: the wiring task adds them after request 1.
- Not done: the dark theme, compare mode, the counts of animating elements and state colours, and a second reader for the text.
