# B2 Money types and the double-entry ledger: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: slice B2, single view and compare view.

This page fixes where each actor of the B2 lesson sits, and what each step lights and moves. It also says how the scene reads in reduced motion and on a phone. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: `lessons/b2-money-types-double-entry-ledger/` on branch `task/P1-14.B2-script-money-types-ledger` at d442702 (pull request #283): 23 steps and six golden traces. P1-18.B2 split `alt-reconcile` into `alt-no-journal` and `alt-reconcile`, and removed the run `reconcile-later-crash`, a copy of `single-entry-crash`. It also split `refused` into `fee-leg` and `refused`: two packets at rest do not fit on the 56 px pair beside the `REJECTED` chip at scale 0.72 in reduced motion. The lesson now has 25 steps and five golden traces.
- The ledger model (P1-03, `crates/sim-models/src/ledger.rs` on `main`, with the `one-transaction` design of #288).
- The design language: [`design-language.md`](../../design-language.md), [`kind-to-visual.md`](../../design-language/kind-to-visual.md) and [`tokens.md`](../../design-language/tokens.md).

The positions, the zone rules, the texts, the accessible names and the element counts on this page are the renderer's. The renderer of `main` drew each step from the six golden traces, in Node. No browser capture was made in this lane: see [Verification](#verification).

## The scene at a glance

```text
x:   0     168   200         376                                 1200
                                                             CUSTOMER
y 64   [ Mobile app ]
         |  ^                                          rule y = 120
                                                             SERVICES
y184   [ Transfers service ]
                                           rule y = 232, 244 or 256
                                                                 DATA
y360 [ Wallet accounts ]
       ACCOUNT          Dr           Cr
       settlement bank  500.00 EUR
       wallet a                      500.00 EUR
       wallet a         120.00 EUR
       wallet b                      120.00 EUR
```

Three nodes, two rails, three trust zones, in one column. The request comes down from the app. The Transfers service writes Wallet accounts in place, so that table has no rail.

The lesson needs three pictures that a viewer understands without the card:

| Picture              | Where                        | What the viewer sees                                                                                                                                                       |
| -------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The crash            | `debit-commits`, `one-entry` | Transfers service takes the chip `CRASHED`: a cross, the word and a broken outline. The reply rail never lights. Mobile app keeps `WAITING`                                |
| The missing money    | `money-gone`, `no-trail`     | The last line of the table has `120.00 EUR` under `Dr` and nothing under `Cr`. Both rows of the invariant strip show a cross. One gauge stops short of its "expected" mark |
| The balanced posting | `one-entry`, `crash-holds`   | Two lines come in as one block: `120.00 EUR` under `Dr`, then `120.00 EUR` under `Cr`. Both rows of the strip show a tick, and each gauge is full to its mark              |

## Names

| Actor id    | Name on the node  | What it shows                                                                                               | Why this name                                                                                             |
| ----------- | ----------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `app`       | Mobile app        | The customer's app, as in every R1 lesson                                                                   | The R1 name (RP-1)                                                                                        |
| `transfers` | Transfers service | The service that builds and applies the posting set                                                         | The model's name for it. 17 characters (NEP-4)                                                            |
| `ledger`    | Wallet accounts   | A T-account in the `single-entry` and `double-entry` runs. A table of balances in the `one-transaction` run | The rows are accounts in every run. The word "ledger" is not true in every run, so it is not used (ST-12) |

- The draft block named this node "Wallet ledger" with the `ledger` icon. That was correct while the model had two designs. The `one-transaction` run has no journal line, so the node is a plain table there. Its card says "This design keeps no journal". A node named a ledger would contradict the card on the same screen (#143).
- In the naive runs the node shows `Dr` and `Cr`, but the lesson says that the naive design keeps balances and a log line. "Wallet accounts" is correct for all three designs.
- The icon is `database` in every run. The `ledger` icon goes only on a node that is a ledger in every run (ST-13).
- Account names are the model's ids. The renderer shows a hyphen as a space in the T-account (`wallet a`) and keeps it in the balances table (`wallet-b`).

## Layout on the 1200 by 675 grid

### The Transfers service and RP-2

The script's open question 1 was: the draft put the Transfers service at 168, 184, which is the API gateway's place in the R1 table, and RP-2 says that a new actor never takes a listed actor's place.

The position stays at 168, 184. The R1 page now says so in its rule RP-13. The reasons:

1. Mobile app is a listed actor and stays at 168, 64 (RP-1).
2. The two rails between the app and the service are a pair, so the two nodes must share an x or a y (ST-15, SDC092). A shared y puts a service in the Customer band. So the service has x 168.
3. In the Services band, x 168 has one row: y 184. A lower row moves the Services rule from y 120 (RP-9).
4. The ledger model has no API gateway. To add one to the model gives B2 a hop that teaches nothing, and it changes four golden traces.

So no position follows both RP-1 and RP-2. RP-1 wins, because the app is the actor that the learner follows from lesson to lesson. The service differs from the gateway by its name and by its icon, and no B2 frame draws the gateway.

Wallet accounts takes the column of Payment records (x 200) for the same reason of role: it is the service's own table, in the Data zone, written in place. Its centre is 24 px lower (y 360), because a T-account of four lines is 192 px high and must keep 48 px from the service (ID-10).

### Zones

| Zone     | Actors            | Band (ID-11)      | Zone rule at y                                      | Label (ID-12)                         |
| -------- | ----------------- | ----------------- | --------------------------------------------------- | ------------------------------------- |
| Customer | Mobile app        | first: no fill    | none                                                | `CUSTOMER`, right edge at x 1188      |
| Services | Transfers service | second: band fill | 120 (RP-9)                                          | `SERVICES`, baseline 18 px under rule |
| Data     | Wallet accounts   | third: no fill    | 232 (4 lines), 244 (3 lines or rows), 256 (2 lines) | `DATA`, baseline 18 px under rule     |

- Vertical budget (ST-8): 32 + 64 + 64 + 192 + 48 × 2 = 448, under 651.
- The labels are right-aligned at the scene's right edge. No box is right of x 376, so no node, chip or rail can touch a label (NEP-19).
- The Edge zone and the External parties zone are not drawn. The lesson has no actor in them.
- The Data rule moves between runs, because the table's height follows the run (ST-5, NEP-11). The centre never moves.

### Actors

| Actor id    | Name              | Icon               | Zone     | Kind (from the trace)                   | Centre x, y | Box: x range, y range                                           |
| ----------- | ----------------- | ------------------ | -------- | --------------------------------------- | ----------- | --------------------------------------------------------------- |
| `app`       | Mobile app        | `mobile-app`       | customer | `client`: node                          | 168, 64     | 32 to 304, 32 to 96                                             |
| `transfers` | Transfers service | `payments-service` | services | `service`: node                         | 168, 184    | 32 to 304, 152 to 216                                           |
| `ledger`    | Wallet accounts   | `database`         | data     | `store`: T-account or table (see below) | 200, 360    | 24 to 376; 264 to 456 (4 lines), 276 to 444 (3), 288 to 432 (2) |

Checks:

- Every centre is on the 8 px grid, and every box keeps 24 px from the scene's edges (ST-4). The first box starts at y 32 (ST-9).
- Zone spacing (ID-10): 56 px between the app and the service, and 48 px or more between the service and the table.
- ST-17 says: do not put a table under another actor's box, where it reads as that actor's table. Here the table is under its own writer, so that reading is correct.
- Each node has its plate (ID-24): 4 px in ink when the step lights the node, 4 px in the rule colour in a step that lights nothing, and none when the node is dimmed.

### Edges

| Order | Edge id            | Route (scene px)   | Length | Carries                                                   | Latency | Travel time (MOT-2) |
| ----- | ------------------ | ------------------ | ------ | --------------------------------------------------------- | ------- | ------------------- |
| 1     | `app-to-transfers` | x 160, y 96 to 152 | 56     | `transfer` with `120.00 EUR`                              | 20 ms   | 360 ms              |
| 2     | `transfers-to-app` | x 176, y 152 to 96 | 56     | `done` with `120.00 EUR`, or `rejected` with `120.00 EUR` | 20 ms   | 360 ms              |

- Both rails are `sync`: a bed and a solid line (NEP-16). The first of the pair is shifted left (ST-16). The geometry is that of the app and gateway pair of A1, which A1 measured with a tagged packet.
- A lit rail takes the rail fill and the flow dashes of NEP-22a while its packet travels.
- **No latency badge is drawn.** Each rail is 56 px long, and a rail shorter than 96 px draws no badge (NEP-34). The hop list shows "20 ms" for each hop (LSN-8).
- Tag row: one amount tag, to the right of the packet, at about y 124. It is clear of both boxes (ST-18).

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element         | Where in B2                                                                                                                              | Rule                  |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Packet labels   | `TRANSFER` (`transfer`), `DONE` (`done`), `REJECTED` (`rejected`). Three ops, three labels: no clash                                     | NEP-24, NEP-25        |
| Amount tag      | `120.00 EUR` on all three packets; ink in every state                                                                                    | MON-1 to MON-3        |
| T-account       | ACCOUNT, `Dr`, `Cr`. A rule separates one entry from the next. Lines of one entry come in 80 ms apart                                    | MON-7, MON-15, K-9    |
| Balances table  | `one-transaction` only: KEY and BALANCE; three rows                                                                                      | K-7                   |
| Touched rows    | A line or a row that the step added or changed takes the mark fill and a tick in its gutter, for that step                               | NEP-15, NEP-15a       |
| Chips           | Mobile app: `WAITING`, then `DONE` or `REJECTED`. Transfers service: `CRASHED` or `REJECTED`. All four words are in the state vocabulary | NEP-6, NEP-7a, K-10   |
| Invariant strip | Two rows, each with its gauge when the expected value is above zero                                                                      | INV-3, INV-11, INV-12 |
| Latency badge   | None (see Edges)                                                                                                                         | NEP-34                |
| Key tag, stamps | None                                                                                                                                     | MON-4, MON-9          |
| Balance meter   | None today. See [Requests](#requests-to-other-tasks), item 1                                                                             | MON-10                |

The longest amount is `500.00 EUR`, 10 code points, so the T-account keeps its classic form at scale 0.72 (MON-7).

## Designs and runs

A node with `post-entry` events is drawn as a T-account, and it then draws no table rows (ST-6). So the stored balances of the naive runs are in the trace and in the state diff, and not in the scene.

| Scenario                       | Played by                                    | Fault                               | Wallet accounts is                | Lines or rows | Data rule at y |
| ------------------------------ | -------------------------------------------- | ----------------------------------- | --------------------------------- | ------------- | -------------- |
| `single-entry-happy`           | stakes, naive                                | none                                | T-account, three entries          | 4             | 232            |
| `single-entry-crash`           | break, and `reconcile-later` in compare mode | crash after the first commit        | T-account, a lone `Dr` line       | 3             | 244            |
| `double-entry-crash`           | fix, when-not, compliance, decide            | the same crash                      | T-account, two entries            | 4             | 232            |
| `one-transaction-crash`        | alternatives                                 | the same crash                      | Table KEY, BALANCE                | 3             | 244            |
| `double-entry-fee-leg-missing` | trade-offs                                   | a defect: the fee credit is missing | T-account, the opening entry only | 2             | 256            |

## Complexity counts

| Budget                      | Limit | B2, single view                                    | How measured                                                                                                                                                     |
| --------------------------- | ----- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nodes                       | 9     | 3                                                  | Count                                                                                                                                                            |
| Edges                       | 12    | 2                                                  | Count                                                                                                                                                            |
| SVG elements, still frame   | 400   | 46 (first frame) to 87 (reduced motion, at 0.72)   | The renderer of `main`: each step, both motion modes, scale 1 and 0.72                                                                                           |
| SVG elements, Live Rails    | 400   | 147 at most, by the allowances of PERF-2           | An estimate: 2 nodes at 12, a table of 4 lines at 42, 2 rails at 12, 1 packet at 12, 3 zones at 3, a ring, 2 order badges at 3, 28 pattern definitions, the root |
| Elements animating at once  | 12    | 9 at most, in `alt-no-journal` and on each arrival | An estimate: see the notes                                                                                                                                       |
| Packets visible, travelling | 4, 2  | 1 and 1                                            | The traces: one message in flight at a time                                                                                                                      |
| State colours lit at once   | 3     | 3 at most (`debit-commits`)                        | The [per-step table](#per-step-table)                                                                                                                            |
| Distinct keys               | 4     | 0                                                  | Count                                                                                                                                                            |

- Compare mode draws two scenes. Twice the count is 174 today and 294 with the Live Rails allowances. Both are under 400, and the limit applies to each scene (CMP-10).
- Animating in `alt-no-journal`: two cell crossfades of two elements each, two mark fills, the card, the band and the camera. Animating on an arrival: the slip, the rail fill, one flow-dash group, the ring, the camera, the card and the band (MOT-16 to MOT-18). The limit of MOT-13 applies to the page in compare mode.
- The wiring task must measure the Live Rails counts on the renderer after P1-151 and P1-148 (ST-39).

## Per-step table

How to read it:

- **Slice.** A step holds the events from its marker up to the next step's marker in the same run. The first step of each run opens at the run's first event (ST-27). So `debit-commits`, `alt-one-transaction` and `fee-leg` each play their run from the start: the setup, then the request, then their own events.
- **Focal element.** The change that the card names. Everything that the step did not change is dimmed (PAL-11).
- **State colours.** The state colours on lit elements at the most crowded moment, in full motion.
- **Invariant strip.** The value lines of INV-11 at the end of the step, for "Sum of debits equals sum of credits" (D) and "Total money in the system is unchanged by a transfer" (T). A value in brackets is unchanged.

| #   | Step                  | Part, scenario                             | Marker, events              | Shows                                                                                                                                                                                                            | Focal element                                            | Motion token                                                        | State colours              | Invariant strip                                                                                                              |
| --- | --------------------- | ------------------------------------------ | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 1   | `stakes`              | stakes, `single-entry-happy`               | `opening`, 0 to 5           | The opening entry comes into Wallet accounts: `settlement bank` `500.00 EUR` under `Dr`, then `wallet a` `500.00 EUR` under `Cr`. App chip `WAITING`. Nothing travels                                            | The opening entry                                        | Lines: `--ls-motion-quick`, `--ls-motion-gap` apart                 | Waiting                    | D and T: "Not checked yet"                                                                                                   |
| 2   | `money-type`          | naive, `single-entry-happy`                | `start`, 6 to 9             | `TRANSFER` with `120.00 EUR` travels from Mobile app to Transfers service                                                                                                                                        | The amount tag on `TRANSFER`: a number and a currency    | 360 ms travel, `--ls-ease-travel`                                   | In-flight, Waiting         | D: "Holds · 500.00 EUR, expected 500.00 EUR". T: the same                                                                    |
| 3   | `two-writes`          | naive, `single-entry-happy`                | `debit-written`, 10 to 11   | A new line under a rule: `wallet a` `120.00 EUR` under `Dr`. The `Cr` side of the line is empty                                                                                                                  | The new `Dr` line                                        | `--ls-motion-quick`, `--ls-ease-arrive`                             | none                       | (D and T as step 2)                                                                                                          |
| 4   | `good-day`            | naive, `single-entry-happy`                | `credit-written`, 12 to 17  | A second new line under its own rule: `wallet b` `120.00 EUR` under `Cr`. Then `DONE` with `120.00 EUR` travels up, and the app chip becomes `DONE`                                                              | The `Cr` line, then `DONE`                               | Line: `--ls-motion-quick`. `DONE`: 360 ms travel                    | In-flight, Committed       | D: "Holds · 620.00 EUR, expected 620.00 EUR". (T)                                                                            |
| 5   | `debit-commits`       | break, `single-entry-crash`                | `debit-written`, 0 to 12    | The run starts again. The opening entry, then `TRANSFER` travels down, then `wallet a` `120.00 EUR` comes in under `Dr`. Then Transfers service takes `CRASHED`. No second line comes. The reply rail stays idle | The `Dr` line, then the `CRASHED` chip                   | 360 ms travel; line `--ls-motion-quick`; chip `--ls-motion-instant` | In-flight, Waiting, Failed | D and T: "Holds · 500.00 EUR, expected 500.00 EUR"                                                                           |
| 6   | `money-gone`          | break, `single-entry-crash`                | `service-crashed`, 13 to 15 | Nothing moves in the scene. Both rows of the strip change to a cross. The gauge of T is filled to 76% of its first half. The gauge of D is full to its mark, with a hatched part of 24% after it                 | The row T of the strip, and the lone `Dr` line           | Gauges: `--ls-motion-settle`, `--ls-ease-travel`                    | Failed                     | D: "Violated · 620.00 EUR, expected 500.00 EUR (+120.00 EUR)". T: "Violated · 380.00 EUR, expected 500.00 EUR (-120.00 EUR)" |
| 7   | `no-trail`            | break, `single-entry-crash`                | `service-crashed`, none     | Still: the last frame of step 6                                                                                                                                                                                  | The lone `Dr` line: an account, an amount, no other side | none                                                                | Failed                     | (D and T as step 6)                                                                                                          |
| 8   | `accounts`            | fix, `double-entry-crash`                  | `opening`, 0 to 2           | The opening entry: `settlement bank` under `Dr`, `wallet a` under `Cr`, in one block. App chip `WAITING`                                                                                                         | The two columns `Dr` and `Cr`                            | Lines: `--ls-motion-quick`, `--ls-motion-gap` apart                 | Waiting                    | D and T: "Not checked yet"                                                                                                   |
| 9   | `posting-set`         | fix, `double-entry-crash`                  | `start`, 3 to 6             | `TRANSFER` with `120.00 EUR` travels down. No line comes yet, so the predict question is open                                                                                                                    | `TRANSFER` and Transfers service                         | 360 ms travel, `--ls-ease-travel`                                   | In-flight, Waiting         | D and T: "Holds · 500.00 EUR, expected 500.00 EUR"                                                                           |
| 10  | `one-entry`           | fix, `double-entry-crash`                  | `posted`, 7 to 9            | Two lines come in as one block, with no rule between them: `wallet a` `120.00 EUR` under `Dr`, then `wallet b` `120.00 EUR` under `Cr`. Both lines take the mark. Then Transfers service takes `CRASHED`         | The pair of lines, then the `CRASHED` chip               | Lines: `--ls-motion-quick`, `--ls-motion-gap` apart; chip instant   | Failed                     | (D and T as step 9)                                                                                                          |
| 11  | `crash-holds`         | fix, `double-entry-crash`                  | `service-crashed`, 10 to 11 | Nothing moves in the scene. The gauge of D stays full to its mark, with no hatch. The reply rail stays idle, and the app keeps `WAITING`                                                                         | The row D of the strip, and the pair of lines            | none in the scene                                                   | Failed                     | D: "Holds · 620.00 EUR, expected 620.00 EUR". (T)                                                                            |
| 12  | `alt-one-transaction` | alternatives, `one-transaction-crash`      | `start`, 0 to 7             | Wallet accounts is a table with KEY and BALANCE, and no `Dr` or `Cr`: `wallet-a` `500.00 EUR`, `wallet-b` `0.00 EUR`, `fee-income` `0.00 EUR`. `TRANSFER` travels down. The row D of the strip has no gauge      | The table with no `Dr` and `Cr`, then `TRANSFER`         | Rows: `--ls-motion-quick`; 360 ms travel                            | In-flight, Waiting         | D: "Holds · 0.00 EUR, expected 0.00 EUR". T: "Holds · 500.00 EUR, expected 500.00 EUR"                                       |
| 13  | `alt-no-journal`      | alternatives, `one-transaction-crash`      | `balances-written`, 8 to 11 | Two cells change together: `wallet-a` to `380.00 EUR` and `wallet-b` to `120.00 EUR`. Both rows take the mark. Then Transfers service takes `CRASHED`                                                            | The two cells                                            | Cells: `--ls-motion-quick`, `--ls-ease-fade`, together (MOT-5)      | Failed                     | (D and T as step 12)                                                                                                         |
| 14  | `alt-reconcile`       | alternatives, `one-transaction-crash`      | `service-crashed`, 11       | Still: the last frame of step 13. The card says that the scene does not change                                                                                                                                   | The card                                                 | none                                                                | Failed                     | (D and T as step 12)                                                                                                         |
| 15  | `fee-leg`             | trade-offs, `double-entry-fee-leg-missing` | `start`, 0 to 6             | A new run. The opening entry, then `TRANSFER` with `120.00 EUR` travels down. No line comes yet                                                                                                                  | `TRANSFER` and Transfers service                         | 360 ms travel, `--ls-ease-travel`                                   | In-flight, Waiting         | D and T: "Holds · 500.00 EUR, expected 500.00 EUR"                                                                           |
| 16  | `refused`             | trade-offs, `double-entry-fee-leg-missing` | `rejected`, 7 to 9          | Transfers service takes `REJECTED`. No line comes into the table. Then `REJECTED` with `120.00 EUR` travels up and arrives. The app chip stays `WAITING`                                                         | The `REJECTED` chip, and the table that does not change  | `REJECTED`: 360 ms travel; chip `--ls-motion-instant`               | In-flight, Waiting, Failed | D and T: "Holds · 500.00 EUR, expected 500.00 EUR"                                                                           |
| 17  | `fails-closed`        | trade-offs, `double-entry-fee-leg-missing` | `app-rejected`, 10          | The app chip becomes `REJECTED`. Nothing travels, and no rail is lit                                                                                                                                             | The app's `REJECTED` chip                                | Chip: `--ls-motion-instant`                                         | Failed                     | (D and T as step 16)                                                                                                         |
| 18  | `costs`               | trade-offs, `double-entry-fee-leg-missing` | `app-rejected`, none        | Still: the last frame of step 17                                                                                                                                                                                 | The card                                                 | none                                                                | Failed                     | (D and T as step 16)                                                                                                         |
| 19  | `when-not`            | when-not, `double-entry-crash`             | `service-crashed`, none     | Still: the last frame of the fix run. The pair of lines, `CRASHED`, `WAITING`                                                                                                                                    | The card                                                 | none                                                                | Failed                     | D: "Holds · 620.00 EUR, expected 620.00 EUR". T: "Holds · 500.00 EUR, expected 500.00 EUR"                                   |
| 20  | `not-covered`         | when-not, `double-entry-crash`             | `service-crashed`, none     | Still, as step 19                                                                                                                                                                                                | The card                                                 | none                                                                | Failed                     | As step 19                                                                                                                   |
| 21  | `audit`               | compliance, `double-entry-crash`           | `service-crashed`, none     | Still, as step 19                                                                                                                                                                                                | The four lines of the table: the evidence                | none                                                                | Failed                     | As step 19                                                                                                                   |
| 22  | `customer-funds`      | compliance, `double-entry-crash`           | `service-crashed`, none     | Still, as step 19                                                                                                                                                                                                | The opening entry: the bank account and the wallet       | none                                                                | Failed                     | As step 19                                                                                                                   |
| 23  | `decide-correction`   | decide, `double-entry-crash`               | `service-crashed`, none     | Still, as step 19                                                                                                                                                                                                | The card                                                 | none                                                                | Failed                     | As step 19                                                                                                                   |
| 24  | `decide-fee`          | decide, `double-entry-crash`               | `service-crashed`, none     | Still, as step 19                                                                                                                                                                                                | The card                                                 | none                                                                | Failed                     | As step 19                                                                                                                   |
| 25  | `decide-two-systems`  | decide, `double-entry-crash`               | `service-crashed`, none     | Still, as step 19                                                                                                                                                                                                | The card                                                 | none                                                                | Failed                     | As step 19                                                                                                                   |
| 26  | `decide-report-copy`  | decide, `double-entry-crash`               | `service-crashed`, none     | Still, as step 19                                                                                                                                                                                                | The card                                                 | none                                                                | Failed                     | As step 19                                                                                                                   |

Notes on the table:

- **The naive design and the fix differ by one rule line.** In step 4 a rule separates the debit from the credit: they are two entries, so a crash can come between them. In step 10 the two lines have no rule between them: they are one entry. Compare mode shows the two tables side by side.
- **The missing money, steps 6 and 7.** The scene shows the lone `Dr` line. The strip shows the amount: 380.00 EUR against 500.00 EUR. The gauge of T is the only bar on the page that stops before its mark, and the gauge of D is the only one with a hatched part.
- **The crash is one event.** The chip changes by a crossfade of `--ls-motion-instant`. The node does not shake or flash (MOT-6). The reply rail is never lit in a crash run, in any design: that is the picture of "no reply".
- **The check with nothing to check, step 12.** The row D shows "Holds" with 0.00 EUR on each side and no gauge, because an expected value of zero has no gauge (INV-12). The empty place is correct: it shows that the check has nothing to measure.
- **The predict questions.** Steps 5, 9 and 12 carry a question. In each, the scene at the end of the step does not show the answer. Step 5 shows the crash, and the strip still shows 500.00 EUR.
- **Steps 5, 12 and 15 play a run from its first event.** Each has more than six state-diff lines (ST-31). The wiring task must check that the focal lines of step 5 are among the lines shown: the debit and the crash.
- **State diff wording.** The player words the lines. Examples from A1's forms: "Wallet accounts posts Dr 120.00 EUR to wallet-a, entry e2", "Transfers service changes from up to crashed", "Wallet accounts changes balance of wallet-a in balances from 500.00 EUR to 380.00 EUR".
- **Colour.** Debit and credit differ by column and by the `Dr` and `Cr` headers only (PAL-3). Amount tags are ink in every state (MON-3).

### Rebinding requests

The script's bindings are kept. No step needs a new marker to be wired.

| Step                 | Marker today | Asked for                                                         | Why                                                                                                                                                                                                          |
| -------------------- | ------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `stakes`, `accounts` | `opening`    | The app's `waiting` state after the `start` marker, not before it | The app chip shows `WAITING` in a step whose app screen is `idle`. The model records the state one event before the `send`                                                                                   |
| `refused`            | `rejected`   | No change                                                         | `REJECTED` leaves and arrives in this step. The marker of `fails-closed` is on the app's state change, after the arrival. So the card that says that the app gets "rejected" comes one step after the packet |

## Reduced motion

In reduced motion nothing changes position, and no animation is longer than 120 ms (A11Y-2). Each step ends on the same frame as in full motion, with order badges, lit rails and the step's packets at rest. The camera does not move by itself at 864 px and wider (CAM-10).

| Step                        | Order badges (A11Y-3) | Still frame                                                                                          |
| --------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------- |
| `stakes`, `accounts`        | none                  | The opening entry with its ticks; `WAITING`                                                          |
| `money-type`, `posting-set` | 1 `app-to-transfers`  | Rail lit with its chevrons; `TRANSFER` with `120.00 EUR` at rest at the Transfers service end        |
| `two-writes`                | none                  | The `Dr` line with its tick and its mark                                                             |
| `good-day`                  | 1 `transfers-to-app`  | The `Cr` line; rail lit; `DONE` with `120.00 EUR` at rest at the app end; app chip `DONE`            |
| `debit-commits`             | 1 `app-to-transfers`  | `TRANSFER` at rest; the `Dr` line; `CRASHED`. The reply rail has no badge and is not lit             |
| `money-gone`                | none                  | As full motion. The gauges change by a cut                                                           |
| `one-entry`                 | none                  | The pair of lines, each with its tick and its mark; `CRASHED`                                        |
| `alt-one-transaction`       | 1 `app-to-transfers`  | The three rows; `TRANSFER` at rest                                                                   |
| `alt-no-journal`            | none                  | The two changed cells with their ticks; `CRASHED`                                                    |
| `fee-leg`                   | 1 `app-to-transfers`  | `TRANSFER` with `120.00 EUR` at rest at the Transfers service end                                    |
| `refused`                   | 1 `transfers-to-app`  | `REJECTED` with `120.00 EUR` at rest at the app end; `REJECTED` on the service; `WAITING` on the app |
| `fails-closed`              | none                  | `REJECTED` on the app and on the service                                                             |
| The stills                  | none                  | The run's last frame                                                                                 |

- The lines of an entry fade in one at a time, 80 ms apart, as in full motion (MON-15). Their row order keeps the order in the still frame.
- No step has more than one message, so every packet keeps its rest (NEP-32).
- The crash, the missing line and the pair of lines are all in the still frames. Nothing that the lesson teaches needs motion (A11Y-5).

### Reading order and accessible names

The scene group holds the nodes in this order (A11Y-11): Mobile app; Transfers service; Wallet accounts. That is the order of the `[scene]` block.

| Element           | State taught              | Accessible name, as the renderer builds it today                                |
| ----------------- | ------------------------- | ------------------------------------------------------------------------------- |
| Mobile app        | waiting                   | Mobile app, Customer zone, state: waiting                                       |
| Transfers service | crashed (`debit-commits`) | Transfers service, payments service, Services zone, state: crashed              |
| Transfers service | rejected (`refused`)      | Transfers service, payments service, Services zone, state: rejected             |
| Wallet accounts   | the table                 | Wallet accounts, database, Data zone                                            |
| The lone line     | `money-gone`              | debit 120.00 EUR to wallet-a, entry e2                                          |
| The pair of lines | `one-entry`               | debit 120.00 EUR to wallet-a, entry e2; credit 120.00 EUR to wallet-b, entry e2 |
| The naive credit  | `good-day`                | credit 120.00 EUR to wallet-b, entry e3                                         |
| A balance row     | `alt-no-journal`          | wallet-a, balance 380.00 EUR                                                    |

The entry number is the non-visual form of the rule line: the naive debit and credit are entries e2 and e3, and the fix's two lines are both entry e2.

## Phone and narrow screens

### Camera focus for each step

Narrower than 864 px the camera shows a window of 520 by 442 scene px at 375 px (RSP-5). B2 needs two windows, and both are on the [R1 page](../r1-actor-positions.md#phone-windows):

| Window | Top-left | Shows                                                         |
| ------ | -------- | ------------------------------------------------------------- |
| G      | 0, 0     | Mobile app, Transfers service, and the top of Wallet accounts |
| H      | 0, 136   | Transfers service and all of Wallet accounts                  |

| Step                        | Focal region (RSP-5)                                    | Window at the end                | Move in the step (CAM-14)                                | At 864 px and wider (CAM-5)                       |
| --------------------------- | ------------------------------------------------------- | -------------------------------- | -------------------------------------------------------- | ------------------------------------------------- |
| `stakes`, `accounts`        | Wallet accounts                                         | H                                | none                                                     | The app and the table are lit: zoom 1.15          |
| `money-type`, `posting-set` | Mobile app to Transfers service                         | G                                | none: both ends fit                                      | The app and the service: zoom 1.3                 |
| `two-writes`                | Wallet accounts                                         | H                                | G to H before the line comes in                          | The table: zoom 1.3                               |
| `good-day`                  | Wallet accounts, then up to Mobile app                  | G                                | H for the line, then H to G with `DONE`                  | All three nodes: zoom 1.15                        |
| `debit-commits`             | The request, then Wallet accounts and Transfers service | H                                | G with `TRANSFER`, then G to H for the line and the chip | All three nodes: zoom 1.15                        |
| `money-gone`, `no-trail`    | Wallet accounts and Transfers service                   | H                                | none                                                     | Nothing new is lit in `no-trail`: the whole scene |
| `one-entry`                 | Wallet accounts and Transfers service                   | H                                | none                                                     | The service and the table: zoom 1.3               |
| `crash-holds`               | Wallet accounts and Transfers service                   | H                                | none                                                     | The whole scene                                   |
| `alt-one-transaction`       | The request                                             | G                                | H for the rows, then H to G with `TRANSFER`              | All three nodes: zoom 1.15                        |
| `alt-no-journal`            | Wallet accounts and Transfers service                   | H                                | G to H                                                   | The service and the table: zoom 1.3               |
| `fee-leg`                   | Mobile app to Transfers service                         | G                                | none                                                     | All three nodes: zoom 1.15                        |
| `refused`                   | Transfers service, then the reply                       | G                                | none                                                     | The app and the service: zoom 1.3                 |
| `fails-closed`              | Mobile app                                              | G                                | none                                                     | The app: zoom 1.3                                 |
| The stills                  | none (RSP-7)                                            | H for the fix run, G for `costs` | none                                                     | The whole scene                                   |

- No step needs the pan of RSP-6: each focal region fits one window. Window G cuts the last 14 px of a table of four lines, so each step that changes the table ends on H.
- The camera computes its own level (CAM-5). The levels in the last column are what the rule gives for these boxes. The window never leaves the scene, so at each level it starts at x 0 (CAM-4).
- At zoom 1 on a wide screen the three nodes are in the left third of the scene. That is the cost of one column. Follow is on by default, so the learner sees the zoomed view; reduced motion at 864 px and wider shows the whole scene.
- The invariant strip is above the viewport, in the stage card (LSN-3). The camera does not move it, so the violated rows stay in view at each width.

### Today

The camera is built (P1-147). At 375 px each step that changes something ends on the window of the table above, in full and in reduced motion. The edge cuts no chip, slip or tag. The word `CRASHED` is whole in `debit-commits`, `one-entry` and `alt-no-journal`. `packages/site/e2e/a11y/camera.spec.ts` checks these points.

One difference stays. `money-gone`, `no-trail`, `crash-holds` and the stills change nothing in the scene, so the camera shows window G for them (RSP-7), and not H.

### 768 to 1199 px

The camera crops the scene below a viewport of 864 px (RSP-2). The window is larger than at 375 px and starts at the same top-left corner. From a window height of 456 scene px, window G holds all three nodes.

## Compare mode

| Pair                                           | Where                                   | What the two sides show                                                                                                                                  |
| ---------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Naive design, fixed design                     | The default pair, outside part 5        | The same crash. Left: three lines, the last with no `Cr` side, and two crosses in the strip. Right: four lines, the last two as one block, and two ticks |
| Fixed design, one transaction                  | `alt-one-transaction`, `alt-no-journal` | Left: a T-account. Right: a table of balances with no `Dr` and `Cr`. The row D has a gauge on the left and none on the right                             |
| Fixed design, naive design (`reconcile-later`) | `alt-reconcile`                         | As the first pair, with the sides exchanged. The side is called "Naive design", because this alternative keeps that design                               |

- Each actor is at the same position on both sides (CMP-4).
- The Data rule is at y 244 on one side and y 232 on the other in each pair, because the tables have three and four lines (ST-5). The centres are equal.
- The two scenes share one crop (CMP-5). Window H holds both focal regions in each pair.
- `alt-reconcile` binds `service-crashed`, which all three runs have, so its card shows in compare mode. `alt-no-journal` binds `balances-written`, which only the `one-transaction` run has: with the fix on side A, the card says "This did not happen in this run."
- The designs list does not hold the refusal run. The player calls it "the fixed design", because it is a second run of the fix (P1-18.B2).

## Requests to other tasks

None of these blocks the wiring. Each is a new issue for its owner, and the scene invents nothing (ST-26).

1. **Show the stored balances of the naive design** (player, with the design owner). In the `single-entry` runs the trace holds a `balances` row for each wallet, and the node draws only the T-account. Two balance meters (MON-10 to MON-12) for `wallet-a` and `wallet-b` would show 380.00 EUR and 0.00 EUR after the crash. The glyph exists (P1-25); the renderer does not place it on a node. Until then the strip carries the amounts.
2. **The unbalanced set of `fee-leg`** (model, P1-03). The card says "Dr wallet A 121.00 EUR, Cr wallet B 120.00 EUR". The trace has no event with those amounts: `TRANSFER` and `REJECTED` carry `120.00 EUR`, and the refusal is a state change. An event that carries the debit total and the credit total of the refused set would let the scene show them.
3. **The app's `waiting` state** (model, P1-03): see [Rebinding requests](#rebinding-requests).
4. **Compare on `alt-reconcile`**: done in P1-18.B2. See [Compare mode](#compare-mode).
5. **The gauge of D in the break run** (P1-152): its expected value is the sum of credits, 500.00 EUR, and its measured value is the sum of debits, 620.00 EUR. Check that the hatched part is 24% of the second half.
6. **The script** (P1-14.B2): no text change is asked for. The cards say "the ledger" and "the journal" for the design, and the node is "Wallet accounts".

## Ready-to-paste scene block

The `[scene]` block for `lessons/b2-money-types-double-entry-ledger/lesson.toml`. It replaces the provisional block. It changes the name and the icon of `ledger`, and its position. The edge order is part of the layout.

```toml
# Scene: docs/design/scenes/b2-money-types-double-entry-ledger.md (P1-17 slice B2). Positions are
# those of docs/design/r1-actor-positions.md, "Lessons on the ledger model" (RP-13, RP-14). The
# Transfers service writes Wallet accounts in place, so that table has no edge (ST-17). The
# one-transaction run has no journal line, so the node is not named a ledger (ST-12).
[scene]
actors = [
  { id = "app", name = "Mobile app", icon = "mobile-app", zone = "customer", x = 168, y = 64 },
  { id = "transfers", name = "Transfers service", icon = "payments-service", zone = "services", x = 168, y = 184 },
  { id = "ledger", name = "Wallet accounts", icon = "database", zone = "data", x = 200, y = 360 },
]
edges = [
  { id = "app-to-transfers", from = "app", to = "transfers", style = "sync" },
  { id = "transfers-to-app", from = "transfers", to = "app", style = "sync" },
]
```

`sdc check` and `sdc build` accept the lesson of d442702 with this block (ST-41). The block changes `lessons/b2/lesson.json` and no trace, so the wiring task pins one digest line again.

## Verification

Done in this lane:

- `sdc check` and `sdc build` on a copy of the lesson with the block above: no problems.
- The renderer of `main` (`buildTimeline` and `renderFrameSvg`) drew the end frame of all 23 steps from the six golden traces, with the steps and scenarios that `sdc build` resolves. Runs: full and reduced motion, scale 1 and 0.72. The zone rules, the boxes, the chips, the packet labels, the table texts, the accessible names and the element counts on this page come from those frames. They are not synthetic traces (ST-42).

Not done in this lane, and left to the wiring task (P1-18.B2) with its captures (ST-40):

- Chromium captures at 1280, 768 and 375 px, in Sheet and Vault, in full and reduced motion. At scale 0.72 the ACCOUNT cell shows `settleme…` (NEP-13).
- The Live Rails forms: the renderer of `main` at this commit draws the earlier forms of the node, the rail and the packet. The bands, the plates, the lit rail, the rings and the gauges on this page follow the rules, and no frame of them exists yet.
- The camera windows G and H.
- The Live Rails element and animation counts.
