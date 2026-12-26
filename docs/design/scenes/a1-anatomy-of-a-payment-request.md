# A1 Anatomy of a payment request: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: slice 1, single view. The compare variant is specified [after P1-24](#compare-variant-after-p1-24).

This page fixes where every actor of the A1 lesson sits and what each step lights and moves. It also says how the scene reads in reduced motion and on a phone. It follows the [scene template](../scene-template.md) and the worked example, [`b1-idempotency-keys.md`](b1-idempotency-keys.md). A1 opens the R1 story, so its positions are the ones every later lesson reuses: they are in the [R1 actor-position table](../r1-actor-positions.md).

Sources:

- The script: `lessons/a1-anatomy-of-a-payment-request/` on `main` (P1-13 slice 1, pull request #178), 16 steps, and `decide-batch-rail` from P1-21, with its three golden traces.
- The payment path model (P1-01): its actors, edges, operations and markers, with the `ok` reply (#165).
- The design language: [`design-language.md`](../../design-language.md), [`kind-to-visual.md`](../../design-language/kind-to-visual.md) and [`tokens.md`](../../design-language/tokens.md).

The numbers on this page were measured on the renderer of `main`, from the lesson's golden traces. [Verification](#verification) lists the captures.

A1 had two needs that other tasks deliver. Both are settled and are under [Needs](#needs):

- the T-account, for the step where the money moves (drawn from the scene data on `main`);
- the `reply-in-budget` invariant as a quantity in milliseconds with the "at most" bound (contract 1.2, #156, #221), for the step that adds up the budget.

## The scene at a glance

```text
x:   0     168   200                 648                        1200
     CUSTOMER
y 64   [ Mobile app ]
         |  ^                                                        rule y = 120
     SERVICES
y184   [ API gateway ] -------> [ Payments service ]
                       <-------      |  ^                            rule y = 244
     DATA                            |  |
y336 [ Payment records ]             |  |
                                     v  |                            rule y = 448
     EXTERNAL PARTIES
y552                     [ Core banking ledger ]
```

Five nodes, six edges, four trust zones. The request path runs top-left to bottom-centre, and the answer comes back the same way. The card of the first step says "five systems": they are the five boxes.

## Names

| Actor id       | Name on the node    | What it shows                                                                   | Why this name                                                        |
| -------------- | ------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `app`          | Mobile app          | The customer's side: `WAITING`, then `DONE`                                     | The script's word                                                    |
| `gateway`      | API gateway         | The front door: it passes the payment in and the answer out                     | The script's word                                                    |
| `payments`     | Payments service    | The service that records the payment and asks core banking                      | The script's word                                                    |
| `ledger`       | Payment records     | The service's own table `payments`: row `p-1`, its status and its amount        | It holds statuses, not double entries, so it is not a ledger (ST-12) |
| `core-banking` | Core banking ledger | The T-account: the `Dr` and `Cr` legs of the charge (`customer` and `merchant`) | The only node that shows `Dr` and `Cr`, so the only one named ledger |

- The names are those of the [R1 table](../r1-actor-positions.md) (RP-1, RP-3). The longest, "Core banking ledger", has 19 characters (NEP-4).
- The names carry a teaching point of this lesson. The card `book-of-record` says the journal wins when the two records disagree. The scene shows two tables with two different names and two different shapes, so the learner can point at each.
- The script says "core banking's journal" and "the journal entry". The node is "Core banking ledger" and the T-account is its journal. No rename is asked.

## Layout on the 1200 by 675 grid

### Zones

A1 uses the four zones of the R1 table. The API gateway sits in Services and the Edge zone is not drawn (RP-4). A1 names the gateway "the front door" but does not teach the edge boundary, so the B1 decision holds here.

| Zone             | Actors                        | Zone rule at y (scene px) | Label at        |
| ---------------- | ----------------------------- | ------------------------- | --------------- |
| Customer         | Mobile app                    | none (first zone)         | x 8, top        |
| Services         | API gateway, Payments service | 120                       | x 8, below rule |
| Data             | Payment records               | 244                       | x 8, below rule |
| External parties | Core banking ledger           | 448                       | x 8, below rule |

Vertical budget (ST-8): 32 + 64 + 64 + 120 + 144 + 48 × 3 = 568, under 651. Every A1 run has one row and one charge, so the rules never move, in single view or in compare.

### Actors

| Actor id       | Name                | Icon               | Zone     | Kind (from the trace) | Centre x, y | Box: x range, y range           | Rows reserved    |
| -------------- | ------------------- | ------------------ | -------- | --------------------- | ----------- | ------------------------------- | ---------------- |
| `app`          | Mobile app          | `mobile-app`       | customer | `client`: node        | 168, 64     | 32 to 304, 32 to 96             | none             |
| `gateway`      | API gateway         | `api-gateway`      | services | `service`: node       | 168, 184    | 32 to 304, 152 to 216           | none             |
| `payments`     | Payments service    | `payments-service` | services | `service`: node       | 648, 184    | 512 to 784, 152 to 216          | none             |
| `ledger`       | Payment records     | `database`         | data     | `store`: table        | 200, 336    | 24 to 376, 276 to 396 (1 row)   | 1 in every run   |
| `core-banking` | Core banking ledger | `core-banking`     | external | `external`: T-account | 648, 552    | 472 to 824, 480 to 624 (2 legs) | 2 legs, each run |

Checks:

- Every centre and every box is that of the R1 table (RP-1). The place of Idempotency keys, at 1000, 336, stays empty (RP-2).
- Margin: every box keeps 24 scene px or more from each edge of the scene (ST-4). The first box starts at y 32 (ST-9).
- Zone spacing (ID-10): 60 scene px between the boxes of Services and Data (216 to 276) and 84 between Data and External (396 to 480). Both are over 48.
- Core banking has kind `external` in the trace. It is drawn as a T-account because it has `post-entry` events (ST-6). Its box is 144 high from the first frame, before any leg is posted.
- Row budget: one row in Payment records and two legs in the ledger, in all three scenarios. That is inside RP-8.

### Edges

The six edges are those of the R1 table, in its order (RP-6).

| Edge id               | Route (scene px)    | Length | Midpoint | Carries in A1                      |
| --------------------- | ------------------- | ------ | -------- | ---------------------------------- |
| `app-to-gateway`      | x 160, y 96 to 152  | 56     | 160, 124 | `pay` with `120.00 EUR`            |
| `gateway-to-app`      | x 176, y 152 to 96  | 56     | 176, 124 | `paid` with `120.00 EUR`           |
| `gateway-to-payments` | y 176, x 304 to 512 | 208    | 408, 176 | `pay` with `120.00 EUR`            |
| `payments-to-gateway` | y 192, x 512 to 304 | 208    | 408, 192 | `paid` with `120.00 EUR`           |
| `payments-to-core`    | x 640, y 216 to 480 | 264    | 640, 348 | `debit` with `120.00 EUR`          |
| `core-to-payments`    | x 656, y 480 to 216 | 264    | 656, 348 | `ok`, the debit's reply, no amount |

- All edges are `sync`. `pay` and `debit` are pills (requests). `ok` and `paid` are notched pills (responses, K-15).
- No packet in A1 carries a key tag, so every tag stack is one tag high. B1 measured the same routes with two tags, so each stack and row here is shorter than B1's and keeps B1's clearances (ST-18, ST-19).
- No edge passes through a node, a chip or a zone label (NEP-19). The corridor from x 376 to 824 is free (RP-7).

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used.

| Element           | Where in A1                                                                                                                       | Rule           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Packet labels     | `PAY` (`pay`), `DEBIT` (`debit`), `OK` (`ok`), `PAID` (`paid`). Four ops, four labels: no clash                                   | NEP-24, NEP-25 |
| Amount tag        | `120.00 EUR` on `pay`, `debit` and `paid`; never a state colour                                                                   | MON-1 to MON-3 |
| T-account         | Core banking ledger: ACCOUNT, `Dr`, `Cr`; the two legs drawn one at a time, 80 ms apart                                           | MON-7, MON-15  |
| Row gutter glyphs | Tick on the inserted row and on the updated row; tick on each fresh leg                                                           | NEP-15         |
| Chips             | Mobile app: `WAITING`, then `DONE`. No other node has a chip in the happy path. In the slow runs Core banking ledger shows `SLOW` | NEP-7, NEP-8   |
| Edge badges       | None in the happy path                                                                                                            | PAL-16         |
| Key tag, stamps   | None. No message has a key, and every `attempt` is 1                                                                              | MON-4, MON-9   |
| Balance meter     | None. The trace carries no balance, so the scene shows the entry, not the balance it leaves behind                                | MON-10         |

Table columns (K-7, ST-23): Payment records shows KEY, STATUS and AMOUNT, which are `p-1`, `pending` or `captured`, and `120.00 EUR`. The row also has a `ref` field. It is not shown, and A1 does not need it shown: in the happy path it equals the key.

## Designs and runs

| Scenario                    | Played by                                   | Fault                    | Rows in Payment records | Legs in the ledger | Ends at |
| --------------------------- | ------------------------------------------- | ------------------------ | ----------------------- | ------------------ | ------- |
| `happy-path`                | Every part, in single view                  | none                     | 1                       | 2                  | 110 ms  |
| `slow-core-nested-timeouts` | The alternatives part, in compare mode only | Core banking 100 ms late | 1                       | 2                  | 210 ms  |
| `slow-core-flat-timeouts`   | The alternatives part, in compare mode only | Core banking 100 ms late | 1                       | 2                  | 210 ms  |

A1 is a concept lesson. It has no break part and no fix part, so every part that names no scenario plays the first scenario by id, `happy-path` (ST-27). In single view the learner sees one run, played once.

## Complexity counts

| Budget                      | Limit | A1, single view                                               | How measured                                               |
| --------------------------- | ----- | ------------------------------------------------------------- | ---------------------------------------------------------- |
| Nodes                       | 9     | 5                                                             | Count                                                      |
| Edges                       | 12    | 6                                                             | Count                                                      |
| SVG elements, still frame   | 400   | 75 (first frame) to 120 (reduced motion, `captured`, at 0.72) | Renderer output, every step, both motion modes, 1 and 0.72 |
| SVG elements, during a step | 400   | 127 at most (`captured`, reduced motion, at 0.72)             | The renderer's staging tree for each step                  |
| Elements animating at once  | 12    | 4 at most                                                     | See the note below                                         |
| Packets visible, travelling | 4, 2  | 1 visible and travelling; 2 at rest in reduced motion         | The trace: one message in flight at a time                 |
| State colours lit at once   | 3     | 2 at most                                                     | The [per-step table](#per-step-table)                      |
| Distinct keys               | 4     | 0                                                             | Count                                                      |

- The counts include the root element, as PERF-1 counts them. Sprites are larger in scene px at 0.72, and the renderer then adds 5 elements, so both scales are given.
- Animating: the scheduler reports at most one event intent at a time in every step (`maxConcurrent` 1). The card and the band start with the step, which makes three intents. A cell crossfade moves two elements, so four elements is the peak.
- The compare variant doubles nothing on this page: its counts are under [Compare variant](#compare-variant-after-p1-24).

## Per-step table

How to read it:

- **Scenario and slice.** Every step plays `happy-path`. The first step opens at the run's first event. A step holds the events from its marker up to the next step's marker (K-18). Only step 1 depends on opening at the first event: the app's `waiting` state comes before the `start` marker.
- **Marker.** The marker the step binds in `lesson.toml`. This page asks for no rebinding. Two requests for new markers are under [Rebinding requests](#rebinding-requests).
- **Focal element.** The change the card names. Everything the step did not change is dimmed (PAL-11).
- **Motion token.** The token of the focal motion. Travel times follow MOT-2: 360 ms between the app and the gateway, 330 ms to the payments service, 380 ms to core banking.
- **State colours.** The state colours on lit elements at the most crowded moment, in full motion. Reduced motion adds In-flight on the lit routes (A11Y-4).
- **State diff.** The lines the player lists under the card (CARD-6), as the player words them today.
- **Invariant bar.** `charged-once` at the end of the step. Before the first event the cell is in the Unknown state of INV-4, a dash. The lesson declares two invariants, so the bar has two cells: `charged-once` (money) and `reply-in-budget` (a quantity in milliseconds, "at most" 500 ms). The second cell is described under [Needs](#needs). The column below is the first cell.

| #   | Step                  | Part, scenario             | Marker       | Shows                                                                                                                                 | Focal element                                                 | Motion token                                                                    | State colours      | State diff items                                                                                                                                                                                                                                                           | Invariant bar (`charged-once`) |
| --- | --------------------- | -------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| 1   | `stakes`              | stakes, `happy-path`       | `start`      | App chip `WAITING`. `PAY` with `120.00 EUR` leaves Mobile app and reaches API gateway                                                 | The `PAY` packet and its amount tag                           | 360 ms travel, `--ls-ease-travel`                                               | In-flight, Waiting | Mobile app changes from idle to waiting. Mobile app sends pay to API gateway, amount 120.00 EUR. Customer charged exactly once: holds, 0.00 EUR. (One more line for the declared `reply-in-budget`, as a quantity in ms: see [Requests](#requests-to-other-tasks), item 2) | Holds, 0.00 EUR                |
| 2   | `front-door`          | naive, `happy-path`        | `forwarded`  | `PAY` with `120.00 EUR` travels from API gateway to Payments service                                                                  | API gateway, and the `PAY` packet leaving it                  | 330 ms travel, `--ls-ease-travel`                                               | In-flight          | API gateway sends pay to Payments service, amount 120.00 EUR                                                                                                                                                                                                               | Holds, 0.00 EUR                |
| 3   | `recorded`            | naive, `happy-path`        | `recorded`   | Row `p-1`, `pending`, `120.00 EUR` fades into Payment records. Nothing travels                                                        | Row `p-1` in Payment records                                  | `--ls-motion-quick`, `--ls-ease-arrive`                                         | none               | Payment records adds a row to payments: p-1, amount 120.00 EUR, ref p-1, status pending                                                                                                                                                                                    | Holds, 0.00 EUR                |
| 4   | `debit-sent`          | naive, `happy-path`        | `debit-sent` | `DEBIT` with `120.00 EUR` travels from Payments service to Core banking ledger                                                        | The `DEBIT` packet, then Core banking ledger as it arrives    | 380 ms travel, `--ls-ease-travel`                                               | In-flight          | Payments service sends debit to Core banking ledger, amount 120.00 EUR                                                                                                                                                                                                     | Holds, 0.00 EUR                |
| 5   | `money-moves`         | naive, `happy-path`        | `charged`    | `Dr customer 120.00 EUR`, then, 80 ms later, `Cr merchant 120.00 EUR`. Then `OK` travels up to Payments service                       | The T-account's one entry: the two legs                       | Legs: `--ls-motion-quick`, `--ls-motion-gap` apart. `OK`: 380 ms travel         | In-flight          | Core banking ledger posts Dr 120.00 EUR to customer, entry e1. Core banking ledger posts Cr 120.00 EUR to merchant, entry e1. Core banking ledger sends ok to Payments service. Customer charged exactly once: holds, 120.00 EUR                                           | Holds, 120.00 EUR              |
| 6   | `captured`            | naive, `happy-path`        | `captured`   | The STATUS cell of `p-1` crossfades from `pending` to `captured`. `PAID` with `120.00 EUR` travels to API gateway, then to Mobile app | The STATUS cell of row `p-1`                                  | Cell: `--ls-motion-quick`, `--ls-ease-fade`. `PAID`: 330 ms, then 360 ms travel | In-flight          | Payment records changes status of p-1 in payments from pending to captured. Payments service sends paid to API gateway, amount 120.00 EUR. API gateway sends paid to Mobile app, amount 120.00 EUR                                                                         | Holds, 120.00 EUR              |
| 7   | `budget`              | naive, `happy-path`        | `done`       | App chip `WAITING` crossfades to `DONE`. Nothing travels                                                                              | The app's `DONE` chip; then the bar's budget cell (see Needs) | `--ls-motion-instant`, `--ls-ease-fade`                                         | Committed          | Mobile app changes from waiting to done                                                                                                                                                                                                                                    | Holds, 120.00 EUR              |
| 8   | `alt-nested-timeouts` | alternatives, `happy-path` | `charged`    | Nothing plays. The scene keeps the run's last frame (still). After P1-24: compare mode, the nested side                               | The card                                                      | none                                                                            | Committed          | none                                                                                                                                                                                                                                                                       | Holds, 120.00 EUR              |
| 9   | `alt-flat-timeouts`   | alternatives, `happy-path` | `charged`    | Still, as step 8. After P1-24: compare mode, the flat side                                                                            | The card                                                      | none                                                                            | Committed          | none                                                                                                                                                                                                                                                                       | Holds, 120.00 EUR              |
| 10  | `costs`               | trade-offs, `happy-path`   | `done`       | Still, as step 8                                                                                                                      | The path of six routes: the "sum of every hop" in the table   | none                                                                            | Committed          | none                                                                                                                                                                                                                                                                       | Holds, 120.00 EUR              |
| 11  | `when-not`            | when-not, `happy-path`     | `done`       | Still, as step 8                                                                                                                      | The card                                                      | none                                                                            | Committed          | none                                                                                                                                                                                                                                                                       | Holds, 120.00 EUR              |
| 12  | `audit`               | compliance, `happy-path`   | `done`       | Still, as step 8                                                                                                                      | Row `p-1`, the record that links the two references           | none                                                                            | Committed          | none                                                                                                                                                                                                                                                                       | Holds, 120.00 EUR              |
| 13  | `book-of-record`      | compliance, `happy-path`   | `done`       | Still, as step 8                                                                                                                      | The two tables: Payment records and the T-account             | none                                                                            | Committed          | none                                                                                                                                                                                                                                                                       | Holds, 120.00 EUR              |
| 14  | `decide-source`       | decide, `happy-path`       | `done`       | Still, as step 8                                                                                                                      | The card                                                      | none                                                                            | Committed          | none                                                                                                                                                                                                                                                                       | Holds, 120.00 EUR              |
| 15  | `decide-timeouts`     | decide, `happy-path`       | `done`       | Still, as step 8                                                                                                                      | The card                                                      | none                                                                            | Committed          | none                                                                                                                                                                                                                                                                       | Holds, 120.00 EUR              |
| 16  | `decide-new-hop`      | decide, `happy-path`       | `done`       | Still, as step 8                                                                                                                      | The card                                                      | none                                                                            | Committed          | none                                                                                                                                                                                                                                                                       | Holds, 120.00 EUR              |
| 17  | `decide-batch-rail`   | decide, `happy-path`       | `done`       | Still, as step 8                                                                                                                      | The card                                                      | none                                                                            | Committed          | none                                                                                                                                                                                                                                                                       | Holds, 120.00 EUR              |

Notes on the table:

- **One hop or one change per step.** Steps 2 to 4 each play one event group, which is what an anatomy lesson wants. No step has more than six diff lines (ST-31).
- **The money moves, step 5.** The two legs are the only place in the lesson where the T-account changes. The learner sees them post before anything travels back. The `OK` that follows is the card's "news travelling back".
- **The row lags, steps 5 and 6.** At the end of step 5 the T-account holds the entry and row `p-1` still reads `pending`. That is the 30 ms the `captured` card names. The still frame of step 5 shows both, which is the lesson's second teaching point.
- **Steps 8 to 17 are stills.** Their markers are already claimed, so they hold no events (ST-29). Nothing is lit and nothing is dimmed (PAL-11). The frame is the run's last: app `DONE`, `p-1 captured`, one entry.
- **The alternatives, steps 8 and 9.** Their cards describe a slow core banking, 210 ms and a timeout. In single view the scene behind them is the happy path's last frame, which shows none of that. The cards carry the two steps until compare mode exists. This is the largest gap of slice 1, and it closes with P1-24.
- **Colour.** Debit and credit differ by column and by the `Dr` and `Cr` headers only (PAL-3). The amount tags stay ink in every state (MON-3).

### Rebinding requests

The script's bindings are kept. Two cards start with a sentence whose event plays one step earlier, and no marker exists to move them to. Both are requests for a new marker, to P1-01 with P1-13, and neither blocks the wiring.

| Step       | Marker today | Asked for                                         | Why                                                                                                                                                             |
| ---------- | ------------ | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `budget`   | `done`       | A marker on the gateway's `paid` send, bound here | The card starts "The gateway passes 'paid' back". That hop plays in `captured`, so `budget` only changes the chip. With the marker, `budget` shows the last hop |
| `captured` | `captured`   | No change if the first request is taken           | The card starts "Core banking answers". `OK` arrives at the end of `money-moves`. It reads well there as "news travelling back", so no marker is asked for it   |

## Reduced motion

In reduced motion nothing changes position and no animation lasts longer than 120 ms (A11Y-2). Each step ends on the same frame as in full motion, plus order badges, lit routes and the step's packets at rest.

| Step          | Order badges (A11Y-3), at the `from` end of each route | Still frame                                                                                                     |
| ------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `stakes`      | 1 `app-to-gateway`                                     | Route lit In-flight; `PAY` with `120.00 EUR` at rest at the API gateway end; `WAITING` chip                     |
| `front-door`  | 1 `gateway-to-payments`                                | Route lit; `PAY` with `120.00 EUR` at rest at the Payments service end                                          |
| `recorded`    | none                                                   | Row `p-1`, `pending`, `120.00 EUR`, with its tick; nothing lit on the edges                                     |
| `debit-sent`  | 1 `payments-to-core`                                   | Route lit; `DEBIT` with `120.00 EUR` at rest at the Core banking ledger end                                     |
| `money-moves` | 1 `core-to-payments`                                   | The two legs with their ticks; route lit; `OK` at rest at the Payments service end; `p-1` still `pending`       |
| `captured`    | 1 `payments-to-gateway`, 2 `gateway-to-app`            | `p-1 captured` with its tick; both routes lit; `PAID` with `120.00 EUR` at rest at each `to` end; app `WAITING` |
| `budget`      | none                                                   | `DONE`; nothing lit on the edges                                                                                |
| 8 to 16       | none                                                   | The run's last frame                                                                                            |

- The legs of step 5 fade in one at a time, 80 ms apart, as in full motion (MON-15). Their order is also their row order, so the still frame keeps it.
- No step has more than two messages, so every packet of a step keeps its rest (NEP-32).
- Continuous play holds each step for at least 2 seconds (A11Y-6).

### Known gaps

- A packet at rest no longer touches the app's chip: the rest rule A11Y-33 (#222) keeps it clear at every scale, and the every-step e2e checks A1 with no known-defect row.
- The open items of the B1 scene on order badges (#230, #233) apply here unchanged ([B1, Known gaps](b1-idempotency-keys.md#known-gaps-157-fixed)).

### Reading order and accessible names

The scene group holds the nodes in this order (A11Y-11): Mobile app; API gateway, Payments service; Payment records; Core banking ledger. That is the order of the `[scene]` block.

| Element             | State taught              | Accessible name, as the renderer builds it today                                |
| ------------------- | ------------------------- | ------------------------------------------------------------------------------- |
| Mobile app          | waiting (`stakes`)        | Mobile app, Customer zone, state: waiting                                       |
| Mobile app          | done (`budget`)           | Mobile app, Customer zone, state: done                                          |
| Payment records     | the table                 | Payment records, database, Data zone                                            |
| Row `p-1`           | pending (`recorded`)      | p-1, amount 120.00 EUR, ref p-1, status pending                                 |
| Row `p-1`           | captured (`captured`)     | p-1, amount 120.00 EUR, ref p-1, status captured                                |
| Core banking ledger | the T-account             | Core banking ledger, core banking, External parties zone                        |
| The two legs        | one entry (`money-moves`) | debit 120.00 EUR to customer, entry e1; credit 120.00 EUR to merchant, entry e1 |

Each row and each leg is a group with its own name, inside its node. The names of the legs are the ones the T-account of P1-25 slice 1 must keep or better: see [Needs](#needs).

## Phone and narrow screens

The renderer never draws a scene below scale 0.72. In a host narrower than 864 px the camera shows a window on the scene (P1-147). Every label fits at 0.72 in both themes (checked at 864 px).

### The windows at 375 px

At 375 px the window is 520 by 442 scene px (RSP-5). The windows are those of the [R1 table](../r1-actor-positions.md#phone-windows). The window moves with the packets (CAM-14); in reduced motion it cuts to the window on which the step ends.

| Step          | Focal region                                         | Window at the end | Pan during the step                                 |
| ------------- | ---------------------------------------------------- | ----------------- | --------------------------------------------------- |
| `stakes`      | Mobile app to API gateway                            | A                 | none: both fit                                      |
| `front-door`  | API gateway to Payments service                      | B                 | A to B with `PAY`                                   |
| `recorded`    | Payment records (no focal motion)                    | E                 | B to E, over `--ls-motion-settle`                   |
| `debit-sent`  | Payments service to Core banking ledger              | C                 | E to Payments service first, then to C with `DEBIT` |
| `money-moves` | Core banking ledger, then up                         | F                 | C while the legs post, then C to F with `OK`        |
| `captured`    | Payment records, then Payments service to Mobile app | A                 | F to A with `PAID`                                  |
| `budget`      | Mobile app                                           | A                 | none                                                |
| 8 to 16       | none                                                 | A                 | none                                                |

- `captured` changes a table and then sends a packet at once. A move to the table would leave again before the learner can read the cell, so there is none (CAM-14). Window A shows the top of Payment records at the end, with the row.
- No window holds Payment records and the T-account together. The "Whole scene" overview (RSP-8) is a later task.
- The label at the window's edge that names the source in reduced motion (RSP-6) is a later task.

### 768 to 1199 px

The scene takes the full content width, and its scale reaches 0.72 at 864 px of scene width. Every label fits at 0.72.

## Compare variant (after P1-24)

This section is a variant for later. Nothing in it is built or wired before P1-24 (batch 10 plan, ruling 9), and P1-24 may change it.

A1 is a concept lesson, so its two alternatives are compared with each other, not with a fix.

| Side | Design            | Scenario                    | What differs from the other side                                                                                                                                                  |
| ---- | ----------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A    | `nested-timeouts` | `slow-core-nested-timeouts` | The app waits. `PAID` arrives at 210 ms and the chip goes from `WAITING` to `DONE`. `reply-in-budget`: 210 ms of 500                                                              |
| B    | `flat-timeouts`   | `slow-core-flat-timeouts`   | The app's timer fires at 200 ms: chip `TIMEOUT`, hourglass badge on `app-to-gateway`. `PAID` arrives 10 ms later and changes nothing on the app. `reply-in-budget`: 210 ms of 500 |

What both sides share: the same five actors at the same positions (CMP-4), the same rules at y 120, 244 and 448, the same row and the same entry. Core banking ledger shows the chip `SLOW`, which selects Waiting: the hourglass and a dotted outline (K-13). The late `OK` waits at the midpoint of `core-to-payments` in its Waiting form, with an hourglass badge, then goes on (payload `delayed_by`).

| Budget, each side (CMP-10)  | Limit | Nested | Flat | How measured                                    |
| --------------------------- | ----- | ------ | ---- | ----------------------------------------------- |
| Nodes                       | 9     | 5      | 5    | Count                                           |
| Edges                       | 12    | 6      | 6    | Count                                           |
| SVG elements, still frame   | 400   | 123    | 123  | Renderer, the run played marker by marker; peak |
| SVG elements, during a step | 400   | 130    | 130  | The staging tree; peak, reduced motion, 0.72    |
| State colours lit at once   | 3     | 2      | 2    | In-flight with Waiting; then Committed alone    |
| Elements animating at once  | 12    | 4      | 4    | MOT-13 counts the page: 8 for the two sides     |

Open points, which the P1-24 slice of this page settles:

1. **What a compare step plays.** Both alternatives steps bind `charged`. At that marker the two sides are the same frame: the designs differ only after it. Each side must play its run to its end, with `charged` as the moment the two clocks meet.
2. **The flat side ends on `TIMEOUT`.** In the trace of `slow-core-flat-timeouts` the app goes to `timed-out` at 200 ms and stays there when the late `PAID` arrives at 210 ms. The card says the customer was told the payment timed out, and the last frame agrees. This is request 4 below.
3. **Phone.** Below 768 px compare mode is tabs (CMP-2), so each side uses the windows of the single view.

## Needs

Both needs are met on `main`. They are kept here because they say what the scene relies on.

### The T-account

The step `money-moves` is where the lesson's title is paid off: one entry, two legs, in one place. Its focal element is the T-account in Core banking ledger, drawn by the renderer from the scene data alone:

- `Dr` on the left and `Cr` on the right, with the account in the first column (MON-7);
- the two legs posted one at a time from the `post-entry` events, 80 ms apart (MON-15);
- amounts formatted from the minor-unit strings, here `120.00 EUR`;
- each leg named on its own, as "debit 120.00 EUR to customer, entry e1" and "credit 120.00 EUR to merchant, entry e1". Both names carry the entry `e1`, so a reader hears that the two belong together (A11Y-12).

The richer glyph of P1-25 slice 1 and its balance meter are not needed: A1 does not use the balance meter.

### The `reply-in-budget` quantity (#156)

The step `budget` says the app shows "paid" after 110 ms, against a 500 ms budget. That is the model's `reply-in-budget` invariant. Contract 1.2 (ADR-002, #221) carries it as a quantity in milliseconds with the `"at-most"` bound: it holds while the measured wait is at most the expected 500 ms, and the discrepancy is the overrun, `max(0, measured - expected)`. The happy-path trace has two events for it: 0 ms at the start, and 110 ms when the reply reaches the app (the app's `done` state and the `budget` marker).

The scene has a second bar cell. It is in the Unknown state of INV-4 until its first event, holds at 0 ms from the first event, and reads the wait against the budget (110 ms of 500 ms) at the end of `budget`. In the slow runs of the compare variant it stays inside the budget too: 210 ms in both. A value over the bound, such as 501 ms, is "waited so far", not a finished wait: under "at most" the wait is the budget plus 1 ms when the budget runs out with no answer, and the reply may still come. No A1 run exceeds the budget. The cell's exact wording is the invariant bar's (INV-3, INV-5), not this page's.

## Requests to other tasks

Settled by contract 1.2 and the model follow-ups (#221):

1. **`reply-in-budget` at the reply.** Done: the trace has an event at 0 ms and one when the reply reaches the app, with the measured time in milliseconds.
2. **An undeclared invariant in the state diff.** Done by declaring it: A1 declares `reply-in-budget`, so its state diff lines are lines of a declared invariant, as a quantity with its unit, never as money.

Still open, to P1-01 with P1-13 (script):

3. **A marker on the gateway's `paid` send**, from [Rebinding requests](#rebinding-requests). Not taken: `budget` keeps `done`.
4. **The flat run's last state.** Settled by the model: after the app gives up at 200 ms (`timed-out`), the late `PAID` at 210 ms does not change the app's state. The flat run ends on `TIMEOUT`, as the card says. The bar's `reply-in-budget` cell still reads 210 ms, inside the budget, because the reply arrived. A learner may find that odd: the card's "next lesson starts here" carries it.

To P1-24 (compare mode): the three open points of the [compare variant](#compare-variant-after-p1-24).

## Ready-to-paste scene block

The `[scene]` block for `lessons/a1-anatomy-of-a-payment-request/lesson.toml`. It has the same actors and edges as the provisional block that is there now, so only the comment changes. The edge order is part of the layout.

```toml
# Scene: docs/design/scenes/a1-anatomy-of-a-payment-request.md (P1-17 slice 1). Positions are
# those of docs/design/r1-actor-positions.md: every R1 lesson keeps each actor in one place.
# The API gateway sits in the Services zone. Payment records is written in place by the payments
# service, so it has no edge. Only the node that shows Dr and Cr is named a ledger (#143).
[scene]
actors = [
  { id = "app", name = "Mobile app", icon = "mobile-app", zone = "customer", x = 168, y = 64 },
  { id = "gateway", name = "API gateway", icon = "api-gateway", zone = "services", x = 168, y = 184 },
  { id = "payments", name = "Payments service", icon = "payments-service", zone = "services", x = 648, y = 184 },
  { id = "ledger", name = "Payment records", icon = "database", zone = "data", x = 200, y = 336 },
  { id = "core-banking", name = "Core banking ledger", icon = "core-banking", zone = "external", x = 648, y = 552 },
]
edges = [
  { id = "app-to-gateway", from = "app", to = "gateway", style = "sync" },
  { id = "gateway-to-app", from = "gateway", to = "app", style = "sync" },
  { id = "gateway-to-payments", from = "gateway", to = "payments", style = "sync" },
  { id = "payments-to-gateway", from = "payments", to = "gateway", style = "sync" },
  { id = "payments-to-core", from = "payments", to = "core-banking", style = "sync" },
  { id = "core-to-payments", from = "core-banking", to = "payments", style = "sync" },
]
```

The block is the one `sdc check` already accepts on `main`, where the lesson holds the same actors and edges (ST-41).

## Verification

The scene was drawn by the renderer on `main` (`buildTimeline`, `renderFrameSvg` and the staging tree) from the lesson's three golden traces, not from synthetic ones (ST-42). The steps and their scenarios were taken from `lesson.toml` as `sdc build` resolves them. The frames were captured in Chromium with the token and player stylesheets and the icon sprite. The captures and the scripts are in the project files, folder `batch10/G`:

- The first frame and every step's end frame at 1200 px, Sheet (`a1-00` to `a1-10`).
- Vault: `money-moves`.
- Reduced motion: `money-moves`, `captured`.
- Scale 0.72 at 864 px: `captured` in Sheet, and in Vault with reduced motion.
- Phone windows at 375 px: A (`stakes`), E (`recorded`), C (`money-moves`).
- The last frame of each alternative run, for the compare variant.

Not checked here: a packet at rest at each route midpoint. A1 adds no tagged packet to those B1 measured on the same routes. `OK` has no tag.
