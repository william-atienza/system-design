# A2 Timeouts, retries and the unknown outcome: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: slice 1, single view. The compare variants are specified [after P1-24](#compare-variants-after-p1-24).

This page fixes where every actor of the A2 lesson sits and what each step lights and moves. It also says how the scene reads in reduced motion and on a phone. It follows the [scene template](../scene-template.md) and the worked example, [`b1-idempotency-keys.md`](b1-idempotency-keys.md). Its positions are those of the [R1 actor-position table](../r1-actor-positions.md), so A2 looks like A1 with one more thing happening on the path to core banking.

**This page depends on issue #162.** A2 teaches the state word `unknown`. That word enters the design language through K-13 in pull request #195 (P0-05, batch 10 lane F), which was open when this page was written. This page uses the word exactly as #162 defines it and adds no cue of its own. [The `unknown` state](#the-unknown-state-162) quotes the definition as #195 had it at commit `4f00a5f`. The amended K-25 and NEP-15 of #195 (head `6b24425`) settle the row: see [The `unknown` state](#the-unknown-state-162). If the review of #195 changes a cue, #162 wins and this page is corrected. A2 must not merge before #162, and P1-18.A2 must not wire the lesson before both.

Sources:

- The script: `lessons/a2-timeouts-retries-unknown-outcome/` on `main` (P1-13 slice 1, pull request #178), 18 steps, with its five golden traces.
- The payment path model (P1-01): its actors, edges, operations, markers and retry policies, with the `ok` reply (#165).
- The design language: [`design-language.md`](../../design-language.md), [`kind-to-visual.md`](../../design-language/kind-to-visual.md) and [`tokens.md`](../../design-language/tokens.md), and the K-13 change of #162.

The numbers on this page were measured on the renderer of `main`, from the lesson's golden traces. [Verification](#verification) lists the captures. The renderer of `main` does not know `unknown` yet, so the captures show the word as plain text.

## The scene at a glance

```text
x:   0     168   200                 648                        1200
     CUSTOMER
y 64   [ Mobile app ]
         |  ^                                                        rule y = 120
     SERVICES
y184   [ API gateway ] -------> [ Payments service ]
                       <-------      |  ^                            rule y = 244
     DATA                            |  x  <- the answer is lost here
y336 [ Payment records ]             |  |
                                     v  |                            rule y = 424 or 448
     EXTERNAL PARTIES
y552                     [ Core banking ledger ]
```

Five nodes, six edges, four trust zones. The whole lesson happens on the vertical pair in the middle: the debit goes down, the money moves, and the answer is lost on its way up. Payment records, on the left, is where the service writes down what it believes.

## Names

| Actor id       | Name on the node    | What it shows                                                                      | Why this name                                                        |
| -------------- | ------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `app`          | Mobile app          | The customer's side: `WAITING`, then `DONE`                                        | The script's word                                                    |
| `gateway`      | API gateway         | It passes the payment in and the answer out                                        | The script's word                                                    |
| `payments`     | Payments service    | The service whose timer fires: chip `TIMEOUT`                                      | The script's word                                                    |
| `ledger`       | Payment records     | Row `p-1` and its status: `pending`, then `retrying` or `unknown`, then `captured` | It holds statuses, not double entries, so it is not a ledger (ST-12) |
| `core-banking` | Core banking ledger | The T-account: one entry when the customer is charged once, two when charged twice | The only node that shows `Dr` and `Cr`, so the only one named ledger |

The names are those of the [R1 table](../r1-actor-positions.md) (RP-1, RP-3). The two tables carry the lesson: Payment records shows what the service believes, and Core banking ledger shows what happened. In the `held-unknown` step they disagree on purpose.

## Layout on the 1200 by 675 grid

### Zones

A2 uses the four zones of the R1 table. The API gateway sits in Services and the Edge zone is not drawn (RP-4). The lost answer is on the link from core banking, which crosses the Data and External rules. Core banking stays in External parties, because its answer is the one in doubt (ST-10, RP-5).

| Zone             | Actors                        | Zone rule at y (scene px)                                | Label at        |
| ---------------- | ----------------------------- | -------------------------------------------------------- | --------------- |
| Customer         | Mobile app                    | none (first zone)                                        | x 8, top        |
| Services         | API gateway, Payments service | 120                                                      | x 8, below rule |
| Data             | Payment records               | 244                                                      | x 8, below rule |
| External parties | Core banking ledger           | 424 in the runs that charge twice, 448 in the other runs | x 8, below rule |

Vertical budget (ST-8), for the tallest run: 32 + 64 + 64 + 120 + 192 + 48 × 3 = 616, under 651. The External rule moves by 24 scene px between the break run and the others. The player cuts between runs at a part boundary, so no rule moves within a run, and no centre ever moves.

### Actors

| Actor id       | Name                | Icon               | Zone     | Kind (from the trace) | Centre x, y | Box: x range, y range (tallest run) | Rows reserved              |
| -------------- | ------------------- | ------------------ | -------- | --------------------- | ----------- | ----------------------------------- | -------------------------- |
| `app`          | Mobile app          | `mobile-app`       | customer | `client`: node        | 168, 64     | 32 to 304, 32 to 96                 | none                       |
| `gateway`      | API gateway         | `api-gateway`      | services | `service`: node       | 168, 184    | 32 to 304, 152 to 216               | none                       |
| `payments`     | Payments service    | `payments-service` | services | `service`: node       | 648, 184    | 512 to 784, 152 to 216              | none                       |
| `ledger`       | Payment records     | `database`         | data     | `store`: table        | 200, 336    | 24 to 376, 276 to 396 (1 row)       | 1 in every run             |
| `core-banking` | Core banking ledger | `core-banking`     | external | `external`: T-account | 648, 552    | 472 to 824, 456 to 648 (4 legs)     | 2 legs, or 4 (see Designs) |

Checks:

- Every centre is that of the R1 table (RP-1). The place of Idempotency keys, at 1000, 336, stays empty (RP-2). B1 fills it in the next lesson, which the `paid-once` card announces.
- Margin: every box keeps 24 scene px or more from each edge of the scene (ST-4). The first box starts at y 32 (ST-9). The ledger of the break run ends at y 648, 27 px from the lower edge.
- Zone spacing (ID-10): 60 scene px between the boxes of Services and Data in every run. Between Data and External, 60 in the runs that charge twice (396 to 456) and 84 in the others.
- Row budget: one row in Payment records in every run. The blind retry keeps the row `p-1` and changes its `ref`, so the double charge never adds a row. The ledger holds at most four legs, which is two charges. That is inside RP-8.
- In a run that charges twice, the ledger is four legs high from the first frame, with two empty lines until the second charge (NEP-11). The empty lines are correct, and they are also a tell. Nothing can be done about that in the scene.

### Edges

The six edges are those of the R1 table, in its order (RP-6).

| Edge id               | Route (scene px)           | Length     | Midpoint        | Carries in A2                                                    |
| --------------------- | -------------------------- | ---------- | --------------- | ---------------------------------------------------------------- |
| `app-to-gateway`      | x 160, y 96 to 152         | 56         | 160, 124        | `pay` with `120.00 EUR`                                          |
| `gateway-to-app`      | x 176, y 152 to 96         | 56         | 176, 124        | `paid` with `120.00 EUR`; `failed` in one alternative            |
| `gateway-to-payments` | y 176, x 304 to 512        | 208        | 408, 176        | `pay` with `120.00 EUR`                                          |
| `payments-to-gateway` | y 192, x 512 to 304        | 208        | 408, 192        | `paid` with `120.00 EUR`; `failed` in one alternative            |
| `payments-to-core`    | x 640, y 216 to 456 or 480 | 240 or 264 | 640, 336 or 348 | `debit` with `120.00 EUR`; `inquire`, no amount                  |
| `core-to-payments`    | x 656, y 456 or 480 to 216 | 240 or 264 | 656, 336 or 348 | `ok`, which is lost in four of the five runs; `found`, no amount |

- All edges are `sync`. `pay`, `debit` and `inquire` are pills (requests). `ok`, `found`, `paid` and `failed` are notched pills (responses, K-15).
- The lost `ok` stops at the midpoint of `core-to-payments`, at 656, 336 or 348. The hourglass badge of the service's timeout sits at the midpoint of `payments-to-core`, 16 scene px to its left. The two never cover each other: the cross badge and the hourglass take the free slots beside the packet (#157 item 4).
- No packet carries a key tag, so every tag stack is one tag high and keeps the clearances B1 measured with two (ST-18, ST-19). The fix run's Data rule is at 244, as in B1.
- No edge passes through a node, a chip or a zone label (NEP-19).

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used, with the one glyph that #162 adds.

| Element           | Where in A2                                                                                                                                                        | Rule           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| Packet labels     | `PAY` (`pay`), `DEB` (`debit`), `OK` (`ok`), `PAID` (`paid`), `INQ` (`inquire`), `FOU` (`found`), and `FAI` (`failed`) in one alternative. Seven ops, seven labels | NEP-24, NEP-25 |
| Amount tag        | `120.00 EUR` on `pay`, `debit`, `paid` and `failed`. None on `ok`, `inquire` or `found`: an inquiry carries no money, which the scene shows by the missing tag     | MON-1 to MON-3 |
| Sequence stamp    | `2` beside the second `DEB` of the blind retry (attempt 2). Also `2` beside `INQ` today, which is request 3                                                        | MON-9          |
| T-account         | Core banking ledger: ACCOUNT, `Dr`, `Cr`. One entry of two legs, and a second entry under a 1 px rule in the break run                                             | MON-7, K-9     |
| Row gutter glyphs | Tick on the inserted and the updated row. For the status `unknown`, the question mark in Muted, never a tick: see the next section                                 | NEP-15, K-25   |
| Chips             | Mobile app: `WAITING`, `DONE`. Payments service: `TIMEOUT`. In the alternatives: Mobile app `FAILED`                                                               | NEP-7, NEP-8   |
| Edge badges       | Cross at the midpoint of `core-to-payments` when the answer drops. Hourglass on `payments-to-core` when the service's timer fires                                  | PAL-16, K-3    |
| Failed packet     | The lost `OK`: no fill, broken outline, cross                                                                                                                      | PAL-15         |
| Key tag, ghost    | None. No message has a key, and the retry is a new instruction, not a copy (`duplicate_of` is absent)                                                              | MON-4, NEP-28  |

Table columns (K-7, ST-23): Payment records shows KEY, STATUS and AMOUNT. The longest status, `retrying`, has 8 characters and is not cut at 0.72. `unknown` has 7. The row's `ref` field is not shown, which matters in the break: see request 4.

### The `unknown` state (#162)

This is the definition A2 uses. It is quoted from the K-13 change of #162 (pull request #195 at `4f00a5f`), and nothing here adds to it.

| Fact                | As #162 defines it                                                                                                                                         |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Word                | `unknown`, by exact match. It selects the Unknown role (K-25). No other word does                                                                          |
| Meaning             | The outcome of an action is not known to the actor that took it: a request was sent, no answer came, and nobody has checked. Not a failure, and not a wait |
| Glyph               | The question mark                                                                                                                                          |
| Outline             | Long dash, short dash (`--ls-dash-unknown`)                                                                                                                |
| Colour              | `--ls-color-muted`. It is not a state colour, so it does not count toward PAL-8                                                                            |
| Where the cues show | A chip, a node and a row's gutter. The chip word is `UNKNOWN`                                                                                              |
| Words               | The transcript and the accessible name say "unknown" (K-26). Never "uncertain", "pending" or "failed"                                                      |
| Invariant bar       | A fourth cell state, "Outcome unknown", is specified and not drawn (INV-4a). The trace has no status for it                                                |

How A2 uses it:

- **Where it appears.** In the trace, `unknown` is the `status` of row `p-1` in Payment records, from the `held-unknown` marker to the `captured` marker. No node has a `state` event to `unknown`. So the scene shows the word in the STATUS cell of the row, with the Unknown cue in the row's gutter. No chip reads `UNKNOWN`, and no node takes the Unknown outline.
- **Only where the trace says it.** The steps of the break never show `unknown`. There the same silence is written down as `retrying`, a Waiting word, and that contrast is the lesson: the same event, two readings.
- **Never renamed.** The script says "unknown" in six cards and the trace says `unknown`. The scene uses no nearby word (ST-25).
- **The bar.** A2 declares one invariant, `charged-once`. The model measures it from the journal, so it reads "Holds, 120.00 EUR" while the row reads `unknown`. The bar is right and the service does not know it yet. A2 does not use the "Outcome unknown" cell state of INV-4a, and does not ask for it.
- **Two uses of one word.** The Unknown state of an INV-4 cell, a dash before its first event, is not the Unknown role. The bar cell of A2 is in that state only on the first frame.

Row `p-1` follows the amended K-25 and NEP-15 of #195 (head `6b24425`; batch 10 ruling 4). While its status is `unknown`, the gutter shows the 12 px question mark in Muted in place of the tick, and keeps it on later steps until the status changes. The STATUS cell reads the word `unknown`. The row has no dashed outline, because a row has no box to outline. At `4f00a5f` the renderer drew a tick there. Pull request #195 draws the question mark, so nothing is open for A2 on this point.

## Designs and runs

| Scenario                    | Played by                           | Policy          | Rows | Legs | External rule at y | Ends at  | `charged-once` at the end |
| --------------------------- | ----------------------------------- | --------------- | ---- | ---- | ------------------ | -------- | ------------------------- |
| `naive-happy`               | naive (and stakes, as requested)    | blind           | 1    | 2    | 448                | 110 ms   | Holds, 120.00 EUR         |
| `blind-answer-lost`         | break                               | blind           | 1    | 4    | 424                | 360 ms   | Violated, 240.00 EUR      |
| `unknown-aware-answer-lost` | fix, and every part that names none | unknown-aware   | 1    | 2    | 448                | 360 ms   | Holds, 120.00 EUR         |
| `give-up-answer-lost`       | alternatives, in compare mode only  | blind, no retry | 1    | 2    | 448                | 250 ms   | Holds, 120.00 EUR         |
| `long-timeout-answer-lost`  | alternatives, in compare mode only  | blind, 1,000 ms | 1    | 4    | 424                | 1,160 ms | Violated, 240.00 EUR      |

Every run has the same five actors, the same amount and the same seed. Every run but the first has the same fault: the first message on `core-to-payments` is dropped.

## Complexity counts

| Budget                      | Limit | A2, single view                                                    | How measured                                               |
| --------------------------- | ----- | ------------------------------------------------------------------ | ---------------------------------------------------------- |
| Nodes                       | 9     | 5                                                                  | Count                                                      |
| Edges                       | 12    | 6                                                                  | Count                                                      |
| SVG elements, still frame   | 400   | 75 (first frame) to 155 (reduced motion, `charged-twice`, at 0.72) | Renderer output, every step, both motion modes, 1 and 0.72 |
| SVG elements, during a step | 400   | 166 at most (`charged-twice`, reduced motion, at 0.72)             | The renderer's staging tree for each step                  |
| Elements animating at once  | 12    | 4 at most                                                          | See the note below                                         |
| Packets visible, travelling | 4, 2  | 1 visible and travelling; 4 at rest in reduced motion              | The trace: one message in flight at a time                 |
| State colours lit at once   | 3     | 3 at most (`answer-lost`, `charged-twice`, `held-unknown`)         | The [per-step table](#per-step-table)                      |
| Distinct keys               | 4     | 0                                                                  | Count                                                      |

- The counts include the root element, as PERF-1 counts them. They are the same for the bindings on `main` and for the bindings this page asks for: the same events play, split differently.
- Animating: the scheduler reports at most one event intent at a time in every step (`maxConcurrent` 1). The card and the band start with the step, which makes three intents. A cell crossfade moves two elements, so four elements is the peak.
- State colours: Unknown takes the Muted token and is not counted (#162). The count of three is In-flight, Waiting and Failed in the two steps where the answer is lost.
- The lost `OK` stays at the midpoint in its failed form to the end of its step, and is gone in the next.

## Per-step table

How to read it:

- **Scenario and slice.** Each part plays the scenario it names, or the fix scenario when it names none (ST-27). A step holds the events from its marker up to the next step's marker in the same run (K-18). The first step of each run opens at that run's first event: steps 1, 4 and 6 depend on that.
- **Marker.** The marker this specification needs. Where it differs from the script on `main`, that marker follows in brackets and the reason is under [Rebinding requests](#rebinding-requests).
- **Focal element.** The change the card names. Everything the step did not change is dimmed (PAL-11).
- **Motion token.** The token of the focal motion. Travel times follow MOT-2: 360 ms between the app and the gateway, 330 ms to the payments service, 380 ms to core banking. The lost `ok` has no latency of its own, so it travels half its route in 160 ms and stops (K-3).
- **State colours.** The state colours on lit elements at the most crowded moment, in full motion. Reduced motion adds In-flight on the lit routes (A11Y-4), which is already counted in every step that sends. Unknown is not a state colour.
- **State diff.** The lines the player lists under the card (CARD-6), as the player words them today. Six are shown.
- **Invariant bar.** `charged-once` at the end of the step. Before the first event of a run the cell is in the Unknown state of INV-4, a dash.

| #   | Step               | Part, scenario                            | Marker                           | Shows                                                                                                                                                                                                                                                                                                 | Focal element                                                        | Motion token                                                                      | State colours                 | State diff items                                                                                                                                                                                                                                                                                                                                        | Invariant bar (`charged-once`)                                                                                                                  |
| --- | ------------------ | ----------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `stakes`           | stakes, `naive-happy` (main: the fix run) | `start`                          | App chip `WAITING`. `PAY` with `120.00 EUR` leaves Mobile app and reaches API gateway                                                                                                                                                                                                                 | The `PAY` packet and its amount tag                                  | 360 ms travel, `--ls-ease-travel`                                                 | In-flight, Waiting            | Mobile app changes from idle to waiting. Mobile app sends pay to API gateway, amount 120.00 EUR. Customer charged exactly once: holds, 0.00 EUR                                                                                                                                                                                                         | Holds, 0.00 EUR                                                                                                                                 |
| 2   | `timer-rule`       | naive, `naive-happy`                      | `forwarded` (main: `debit-sent`) | `PAY` to Payments service. Row `p-1`, `pending`, `120.00 EUR` fades into Payment records. `DEB` with `120.00 EUR` travels to Core banking ledger                                                                                                                                                      | The `DEB` packet leaving Payments service: the call the timer guards | Row: `--ls-motion-quick`, `--ls-ease-arrive`. `DEB`: 380 ms travel                | In-flight                     | API gateway sends pay to Payments service, amount 120.00 EUR. Payment records adds a row to payments: p-1, amount 120.00 EUR, ref p-1, status pending. Payments service sends debit to Core banking ledger, amount 120.00 EUR                                                                                                                           | Holds, 0.00 EUR                                                                                                                                 |
| 3   | `good-day`         | naive, `naive-happy`                      | `charged`                        | `Dr customer 120.00 EUR`, then `Cr merchant 120.00 EUR`. `OK` travels up. `p-1` becomes `captured`. `PAID` to API gateway, then to Mobile app. App chip `DONE`                                                                                                                                        | The `OK` packet arriving at Payments service: the answer that came   | Legs: `--ls-motion-quick`, `--ls-motion-gap` apart. `OK`: 380 ms travel           | In-flight, Committed          | Core banking ledger posts Dr 120.00 EUR to customer, entry e1. Posts Cr 120.00 EUR to merchant, entry e1. Core banking ledger sends ok to Payments service. Customer charged exactly once: holds, 120.00 EUR. Payment records changes status of p-1 from pending to captured. Payments service sends paid to API gateway (8 lines; 6 shown)             | Holds, 120.00 EUR                                                                                                                               |
| 4   | `answer-lost`      | break, `blind-answer-lost`                | `timeout` (opens the run)        | The whole first attempt, as steps 1 and 2, and the two legs. Then `OK` stops at the midpoint of `core-to-payments`: no fill, broken outline, cross, and a cross badge on the edge. Payments service takes the chip `TIMEOUT`, with an hourglass badge on `payments-to-core`. `p-1` becomes `retrying` | The lost `OK` at 656, 336, then the `TIMEOUT` chip                   | Stop: `--ls-ease-stop` at the midpoint, after 160 ms. Form: `--ls-motion-instant` | In-flight, Failed, Waiting    | As steps 1 to 3 up to "sends ok". A message is lost on core to payments. Customer charged exactly once: holds, 120.00 EUR. Payments service stops waiting for a reply. Payment records changes status of p-1 from pending to retrying. Changes ref of p-1 from p-1 to p-1-r2 (15 lines; 6 shown)                                                        | Holds, 120.00 EUR (the first charge only)                                                                                                       |
| 5   | `charged-twice`    | break, `blind-answer-lost`                | `retry`                          | `DEB` with stamp `2` and `120.00 EUR` travels down. The second entry posts under a rule: `Dr customer`, `Cr merchant`. `OK` travels up and arrives. `p-1` becomes `captured`. `PAID` twice. App chip `DONE`                                                                                           | The second entry in the T-account (lines 3 and 4)                    | Legs: `--ls-motion-quick`, `--ls-motion-gap` apart                                | In-flight, Waiting, Committed | Payments service sends debit to Core banking ledger, amount 120.00 EUR. Posts Dr 120.00 EUR to customer, entry e2. Posts Cr 120.00 EUR to merchant, entry e2. Core banking ledger sends ok to Payments service. Customer charged exactly once: violated, 240.00 EUR. Payment records changes status of p-1 from retrying to captured (9 lines; 6 shown) | Violated. "Customer charged exactly once: violated. 240.00 EUR, expected 120.00 EUR (+120.00 EUR)." Stays violated to the end of the break part |
| 6   | `held-unknown`     | fix, `unknown-aware-answer-lost`          | `held-unknown` (opens the run)   | The whole first attempt and the lost `OK`, as step 4, with the same chip and badges. Then the STATUS cell of `p-1` crossfades from `pending` to `unknown`, and the row's gutter takes the Unknown cue of #162. Nothing is sent                                                                        | The STATUS cell of row `p-1`, reading `unknown`                      | Cell: `--ls-motion-quick`, `--ls-ease-fade`                                       | In-flight, Failed, Waiting    | As step 4 up to "stops waiting for a reply". Payment records changes status of p-1 in payments from pending to unknown (14 lines; 6 shown)                                                                                                                                                                                                              | Holds, 120.00 EUR                                                                                                                               |
| 7   | `inquire`          | fix, `unknown-aware-answer-lost`          | `inquiry`                        | `INQ`, with no amount tag, travels from Payments service to Core banking ledger. The T-account does not change                                                                                                                                                                                        | The `INQ` packet, and the missing amount tag                         | 380 ms travel, `--ls-ease-travel`                                                 | In-flight, Waiting            | Payments service sends inquire to Core banking ledger                                                                                                                                                                                                                                                                                                   | Holds, 120.00 EUR                                                                                                                               |
| 8   | `found`            | fix, `unknown-aware-answer-lost`          | `found`                          | `FOU` travels up and arrives. The STATUS cell of `p-1` crossfades from `unknown` to `captured`. `PAID` to API gateway, then to Mobile app. The T-account still holds one entry                                                                                                                        | The STATUS cell of row `p-1`, and the T-account that did not change  | `FOU`: 380 ms travel. Cell: `--ls-motion-quick`, `--ls-ease-fade`                 | In-flight, Waiting            | Core banking ledger sends found to Payments service. Payment records changes status of p-1 in payments from unknown to captured. Payments service sends paid to API gateway, amount 120.00 EUR. API gateway sends paid to Mobile app, amount 120.00 EUR                                                                                                 | Holds, 120.00 EUR                                                                                                                               |
| 9   | `paid-once`        | fix, `unknown-aware-answer-lost`          | `done`                           | App chip `WAITING` crossfades to `DONE`. Nothing travels                                                                                                                                                                                                                                              | The app's `DONE` chip                                                | `--ls-motion-instant`, `--ls-ease-fade`                                           | Committed                     | Mobile app changes from waiting to done                                                                                                                                                                                                                                                                                                                 | Holds, 120.00 EUR                                                                                                                               |
| 10  | `alt-give-up`      | alternatives, `unknown-aware-answer-lost` | `timeout`                        | Nothing plays. The scene keeps the fix run's last frame (still). After P1-24: compare mode against `give-up-answer-lost`                                                                                                                                                                              | The card                                                             | none                                                                              | Committed, Waiting            | none                                                                                                                                                                                                                                                                                                                                                    | Holds, 120.00 EUR                                                                                                                               |
| 11  | `alt-long-timeout` | alternatives, `unknown-aware-answer-lost` | `timeout`                        | Still, as step 10. After P1-24: compare mode against `long-timeout-answer-lost`                                                                                                                                                                                                                       | The card                                                             | none                                                                              | Committed, Waiting            | none                                                                                                                                                                                                                                                                                                                                                    | Holds, 120.00 EUR                                                                                                                               |
| 12  | `costs`            | trade-offs, `unknown-aware-answer-lost`   | `done`                           | Still, as step 10                                                                                                                                                                                                                                                                                     | Row `p-1`: the "one more status" of the table                        | none                                                                              | Committed, Waiting            | none                                                                                                                                                                                                                                                                                                                                                    | Holds, 120.00 EUR                                                                                                                               |
| 13  | `when-not`         | when-not, `unknown-aware-answer-lost`     | `done`                           | Still, as step 10                                                                                                                                                                                                                                                                                     | The card                                                             | none                                                                              | Committed, Waiting            | none                                                                                                                                                                                                                                                                                                                                                    | Holds, 120.00 EUR                                                                                                                               |
| 14  | `audit`            | compliance, `unknown-aware-answer-lost`   | `done`                           | Still, as step 10                                                                                                                                                                                                                                                                                     | Row `p-1` and the one entry: one debit per reference                 | none                                                                              | Committed, Waiting            | none                                                                                                                                                                                                                                                                                                                                                    | Holds, 120.00 EUR                                                                                                                               |
| 15  | `resolve-unknown`  | compliance, `unknown-aware-answer-lost`   | `done`                           | Still, as step 10                                                                                                                                                                                                                                                                                     | The card                                                             | none                                                                              | Committed, Waiting            | none                                                                                                                                                                                                                                                                                                                                                    | Holds, 120.00 EUR                                                                                                                               |
| 16  | `decide-timeout`   | decide, `unknown-aware-answer-lost`       | `done`                           | Still, as step 10                                                                                                                                                                                                                                                                                     | The card                                                             | none                                                                              | Committed, Waiting            | none                                                                                                                                                                                                                                                                                                                                                    | Holds, 120.00 EUR                                                                                                                               |
| 17  | `decide-refund`    | decide, `unknown-aware-answer-lost`       | `done`                           | Still, as step 10                                                                                                                                                                                                                                                                                     | The card                                                             | none                                                                              | Committed, Waiting            | none                                                                                                                                                                                                                                                                                                                                                    | Holds, 120.00 EUR                                                                                                                               |
| 18  | `decide-spent`     | decide, `unknown-aware-answer-lost`       | `done`                           | Still, as step 10                                                                                                                                                                                                                                                                                     | The card                                                             | none                                                                              | Committed, Waiting            | none                                                                                                                                                                                                                                                                                                                                                    | Holds, 120.00 EUR                                                                                                                               |

Notes on the table:

- **The lost answer, steps 4 and 6.** Both steps open their run, so the first attempt plays again before the answer drops. The learner sees the two legs post, then the `OK` stop half way up. The T-account and the failed packet are on screen together: the money moved, and the news did not arrive. That frame is the lesson's stakes.
- **One event, two readings.** Steps 4 and 6 end on the same frame but for one cell: `retrying` in the break, `unknown` in the fix. Keep the two steps as alike as the trace allows, so the cell is the only thing that differs.
- **The second charge, step 5.** The second `DEB` is solid and carries stamp `2`. The second entry posts under a rule, and the bar turns to violated. The break ends on the app's `DONE`, in Committed, so the bar is the only failure signal in colour. The evidence in the scene is the four lines of the T-account.
- **Nothing is sent, step 6.** After the cell changes, the scene is still. That stillness is the mechanism: "the service sends nothing that could move it again".
- **The inquiry, step 7.** `INQ` has no amount tag, and the T-account does not light. An inquiry reads and moves no money. The learner sees both.
- **Steps 10 to 18 are stills.** Their markers are already claimed or earlier than the last one, so they hold no events (ST-29). Nothing is lit and nothing is dimmed. The frame is the fix run's last: `p-1 captured`, one entry, app `DONE`. Payments service still shows `TIMEOUT`, which is request 2.
- **Long steps.** Steps 4 and 6 have 15 and 14 diff lines, and the line their card names is the eleventh or the last. Six are shown (CARD-6), so the focal change is not among them (ST-31). Request 6 asks the script for one more step in each part. Until then the transcript link carries the rest.
- **The undeclared invariant.** Steps 1, 4 and 6 also list "reply in budget: holds, 0.00 EUR" today. The lesson does not declare it. It is left out of the table above and is request 2 of the [A1 scene](a1-anatomy-of-a-payment-request.md#requests-to-other-tasks).
- **Colour.** Debit and credit differ by column and by the `Dr` and `Cr` headers only (PAL-3). The amount tags stay ink in every state (MON-3).

### Rebinding requests

Each request keeps the script's words and moves a step's start to where its card's change appears. They go to P1-13 (the script). The lesson plays without them, and the "main" column says how.

| Step            | On `main`                | Asked for                  | Why                                                                                                                                                                                                                                                                      |
| --------------- | ------------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `stakes` (part) | no scenario: the fix run | `scenario = "naive-happy"` | On `main` the stakes step opens the fix run and holds 16 events: the whole first attempt, the lost answer and the timeout, under a card of two sentences. The fix then starts after its own fault. With `naive-happy`, the stakes shows the tap, as B1's does            |
| `timer-rule`    | `debit-sent`             | `forwarded`                | Follows from the first request. `stakes` then holds the tap, and `timer-rule` holds the payment reaching the service, the row and the debit. Its card starts "The payment reaches the payments service". With `debit-sent`, the reach and the row would play in `stakes` |
| `held-unknown`  | `held-unknown`           | no change                  | With the first request, this step opens the fix run and replays the first attempt, as `answer-lost` does in the break. Its card starts "Same lost answer, same 200 ms timer", so the replay is the card's first sentence. Request 6 would shorten it                     |

The element counts and the still frames of this page hold for both sets of bindings.

## Reduced motion

In reduced motion nothing changes position and no animation lasts longer than 120 ms (A11Y-2). Each step ends on the same frame as in full motion, plus order badges, lit routes and the step's packets at rest.

| Step            | Order badges (A11Y-3), at the `from` end of each route                                  | Still frame                                                                                                                                                                      |
| --------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stakes`        | 1 `app-to-gateway`                                                                      | Route lit In-flight; `PAY` with `120.00 EUR` at rest at the API gateway end; `WAITING` chip                                                                                      |
| `timer-rule`    | 1 `gateway-to-payments`, 2 `payments-to-core`                                           | Both routes lit; `PAY` and `DEB` at rest at their `to` ends, each with `120.00 EUR`; row `p-1` with its tick                                                                     |
| `good-day`      | 1 `core-to-payments`, 2 `payments-to-gateway`, 3 `gateway-to-app`                       | Three routes lit; `OK`, `PAID` and `PAID` at rest; one entry with ticks; `p-1 captured`; `DONE`                                                                                  |
| `answer-lost`   | 1 `app-to-gateway`, 2 `gateway-to-payments`, 3 `payments-to-core`, 4 `core-to-payments` | The lost `OK` at rest at the midpoint, failed form, with the cross and hourglass badges beside it; `PAY`, `PAY` and `DEB` at rest; `TIMEOUT` on Payments service; `p-1 retrying` |
| `charged-twice` | 1 `payments-to-core`, 2 `core-to-payments`, 3 `payments-to-gateway`, 4 `gateway-to-app` | Two entries in the T-account; `DEB` with stamp `2` at rest at the ledger end; `OK`, `PAID`, `PAID` at rest; `p-1 captured`; `DONE`                                               |
| `held-unknown`  | 1 to 4, as `answer-lost`                                                                | As `answer-lost`, with `p-1 unknown` and the Unknown cue in the row's gutter                                                                                                     |
| `inquire`       | 1 `payments-to-core`                                                                    | Route lit; `INQ` at rest at the ledger end, with no amount tag; the T-account unlit, one entry; `p-1 unknown`                                                                    |
| `found`         | 1 `core-to-payments`, 2 `payments-to-gateway`, 3 `gateway-to-app`                       | Three routes lit; `FOU`, `PAID` and `PAID` at rest; `p-1 captured` with its tick; one entry                                                                                      |
| `paid-once`     | none                                                                                    | `DONE`; nothing lit on the edges                                                                                                                                                 |
| 10 to 18        | none                                                                                    | The fix run's last frame                                                                                                                                                         |

- The steps with the lost answer have four messages, and all four stay visible: three at rest and the lost one at the midpoint (NEP-32). No step has more.
- In `held-unknown` the still frame must show the status without motion. The word `unknown` in the cell and the cue in the gutter do that. Neither depends on the crossfade.
- Continuous play holds each step for at least 2 seconds (A11Y-6).

### Known gaps

The still frame must show every state, amount and order that full motion shows (A11Y-5). These gaps were found on the renderer of `main`. Each is a defect to fix, not a design choice. The transcript and the state diff are the stopgap.

1. **A packet at rest covers the receiving node's chip.** In `answer-lost` and `held-unknown`, the `PAY` at rest at the Payments service end sits on the left port, with its amount tag below it. The packet covers the node's icon, and the tag covers the hourglass of the `TIMEOUT` chip. The chip's word stays readable. It shows at scale 1 and at 0.72. B1 never met it, because its Payments service has no chip. A smaller case: at 0.72 a `PAID` at rest at the Mobile app end touches the app's chip. Intended: a resting packet and its tags keep clear of the chip of the node they rest on. No issue exists yet; the lead is asked to open one beside #157.
2. **The Unknown cue in the row gutter.** See request 1. Ruling 4 settles it: the gutter shows the question mark in Muted, never a tick, so the row never reads `unknown` beside a tick. A2 depends on #195 for the drawing.
3. **Two stamps marked `2`.** In `charged-twice` the order badge of the second message and the attempt stamp of the resent `DEB` are both a ring with `2`, a few px apart at the ledger end. B1 lists the same case as "One sequence stamp" ([B1, Known gaps](b1-idempotency-keys.md#known-gaps-157-fixed)).

### Reading order and accessible names

The scene group holds the nodes in this order (A11Y-11): Mobile app; API gateway, Payments service; Payment records; Core banking ledger. That is the order of the `[scene]` block.

| Element             | State taught                              | Accessible name, as the renderer builds it today         |
| ------------------- | ----------------------------------------- | -------------------------------------------------------- |
| Payments service    | timed out (`answer-lost`, `held-unknown`) | Payments service, Services zone, state: timeout          |
| Row `p-1`           | held as unknown (`held-unknown`)          | p-1, amount 120.00 EUR, ref p-1, status unknown          |
| Row `p-1`           | retrying, new reference (`answer-lost`)   | p-1, amount 120.00 EUR, ref p-1-r2, status retrying      |
| Row `p-1`           | captured (`found`)                        | p-1, amount 120.00 EUR, ref p-1, status captured         |
| Core banking ledger | the T-account                             | Core banking ledger, core banking, External parties zone |
| A leg               | posted (`answer-lost`, `charged-twice`)   | debit 120.00 EUR to customer, entry e1 (or e2)           |
| Mobile app          | done (`charged-twice`, `paid-once`)       | Mobile app, Customer zone, state: done                   |

Each row and each leg is a group with its own name, inside its node. The row's name carries the `ref` that the table does not show, so a screen reader user hears the new reference of the blind retry.

The row's name says "unknown", the word of the trace (K-26 of #162). The transcript line of the step is "Payment records changes status of p-1 in payments from pending to unknown."

## Phone and narrow screens

### Today

The renderer never draws a scene below scale 0.72, and a host narrower than 864 px scrolls the scene sideways. At 375 px the learner first sees x 0 to 520: Mobile app, API gateway and Payment records. That is a fair first view for A2, because Payment records is where `unknown` appears. The lost answer, at x 656, is off screen to the right until the learner scrolls. The card and the state diff name it. Every label fits at 0.72 in both themes (checked at 864 px), and no status is cut.

### When the crop lands

At 375 px the window is 520 by 293 scene px (RSP-5). The windows are those of the [R1 table](../r1-actor-positions.md#phone-windows). A2 adds window F, which holds Payments service and the midpoint where the answer is lost. Between steps the window moves over `--ls-motion-settle`; in reduced motion it cuts (RSP-7).

| Step            | Focal region                             | Window at the end | Pan during the step                                                 |
| --------------- | ---------------------------------------- | ----------------- | ------------------------------------------------------------------- |
| `stakes`        | Mobile app to API gateway                | A                 | none: both fit                                                      |
| `timer-rule`    | API gateway to Core banking ledger       | C                 | A to B with `PAY`, B to C with `DEB`                                |
| `good-day`      | Core banking ledger to Mobile app        | A                 | C to B with `OK`, B to A with `PAID`                                |
| `answer-lost`   | Core banking ledger to the midpoint      | F                 | As the two steps before, then C to F with `OK`, which stops in view |
| `charged-twice` | Payments service to the ledger, and back | A                 | F to C with the second `DEB`, C to B with `OK`, B to A with `PAID`  |
| `held-unknown`  | The midpoint, then Payment records       | E                 | As `answer-lost` to F, then F to E for the cell                     |
| `inquire`       | Payments service to Core banking ledger  | C                 | E to B before the step, then B to C with `INQ`                      |
| `found`         | Core banking ledger to Mobile app        | A                 | C to B with `FOU`, then B to A with `PAID`                          |
| `paid-once`     | Mobile app                               | A                 | none                                                                |
| 10 to 18        | none                                     | A                 | none                                                                |

- Window F shows the `TIMEOUT` chip, the hourglass badge and the lost `OK` together. Window B is too high for the midpoint and window C too low.
- `held-unknown` ends on Payment records, the table its card names. The lost answer is then out of view, and the state diff lists it.
- `found` changes the row while the window follows the packets. The state diff lists the change, and "Whole scene" (RSP-8) shows both tables.
- In reduced motion a step that would pan shows its end window. A label at the window's edge names the source (RSP-6), for example "from Core banking ledger" in `answer-lost`.

### 768 to 1199 px

The scene takes the full content width, and its scale reaches 0.72 at 864 px of scene width. Every label fits at 0.72.

## Compare variants (after P1-24)

This section holds variants for later. Nothing in it is built or wired before P1-24 (batch 10 plan, ruling 9), and P1-24 may change it.

Each alternative is compared with the fix, one pair at a time.

| Step               | Side A (the fix)            | Side B                     | What side B shows that side A does not                                                                                                                        |
| ------------------ | --------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `alt-give-up`      | `unknown-aware-answer-lost` | `give-up-answer-lost`      | `p-1` becomes `failed`. `FAI` with `120.00 EUR` travels back twice. App chip `FAILED`, in Failed. One entry in the T-account, and the bar holds at 120.00 EUR |
| `alt-long-timeout` | `unknown-aware-answer-lost` | `long-timeout-answer-lost` | Nothing for 1,000 ms. Then `TIMEOUT`, `retrying`, the second `DEB` with stamp `2`, the second entry at 1,105 ms, and the bar violated. It ends at 1,160 ms    |

The give-up pair is the sharper one. Both sides charge once and both bars hold, and yet side B's app says `FAILED` above a T-account that holds the entry. The compare strip's invariant row shows no difference there (CMP-6), so the scene must: the `FAILED` chip and the entry are in one frame.

| Budget, each side (CMP-10)  | Limit | Fix | Give up | Long timeout | How measured                                     |
| --------------------------- | ----- | --- | ------- | ------------ | ------------------------------------------------ |
| Nodes                       | 9     | 5   | 5       | 5            | Count                                            |
| Edges                       | 12    | 6   | 6       | 6            | Count                                            |
| SVG elements, still frame   | 400   | 124 | 124     | 131          | Renderer, the run played marker by marker; peak  |
| SVG elements, during a step | 400   | 131 | 131     | 138          | The staging tree; peak, reduced motion, 0.72     |
| State colours lit at once   | 3     | 3   | 3       | 3            | In-flight, Failed, Waiting when the answer drops |
| Elements animating at once  | 12    | 4   | 4       | 4            | MOT-13 counts the page: 8 for the two sides      |

Open points, which the P1-24 slice of this page settles:

1. **Rules at two heights.** The fix run has 2 legs and the long-timeout run has 4, so the External rule is at y 448 on side A and at 424 on side B, and the two ledgers differ in height (ST-5). The give-up pair has no such difference. Reserving 4 legs on both sides of that one pair would fix it, and needs a rule from P1-24.
2. **What a compare step plays.** Both steps bind `timeout`. On side B of the long-timeout pair that marker is at 1,025 ms, and on side A at 225 ms. One clock runs both sides (CMP-3), so side A finishes 800 ms before side B's timer fires. The pair needs each side to play its run to the end.
3. **The budget.** The long-timeout card says the app's 500 ms budget runs out first. The trace marks it (`over-budget`, and `reply-in-budget` violated), but as money, which no lesson may show. This is the need of [A1](a1-anatomy-of-a-payment-request.md#the-reply-in-budget-quantity-156), and A2 has it only in this variant and in the `paid-once` card.
4. **Phone.** Below 768 px compare mode is tabs (CMP-2), so each side uses the windows of the single view.

## Requests to other tasks

The scene depends on facts that only the trace or the renderer can carry (K-1). These are requested, not assumed.

To #162 (P0-05), or its follow-up:

1. **The row gutter for `unknown`. Resolved.** Ruling 4 of batch 10 (wave 1) lets NEP-15 yield to K-25: while the status is `unknown`, row `p-1` shows the 12 px question mark in Muted in its gutter, never a tick, with the word `unknown` in its STATUS cell and no dashed outline. #195 (head `6b24425`) amends K-25 and NEP-15 and draws it. A2 asks for nothing more here.

To P1-01 (payment path model):

2. **The `TIMEOUT` chip never clears.** The payments service has no `state` event, so the chip of its timeout stays to the end of the run. In the break it stands beside the app's `DONE`. In the fix it is on the last frame, which ten steps hold as a still, after the payment was found and captured. The scene needs an event that ends the wait. A `state` event to `unknown` at `held-unknown` would also put the Unknown cues on the node. That is the model's choice, and any word it uses must be in the state vocabulary.
3. **The stamp on the inquiry.** `inquire` carries `attempt: 2`, so `INQ` shows the stamp `2` that marks the blind retry in the break. An inquiry is not a second try of the debit, and the card says so. The first inquiry should carry attempt 1, or none.
4. **Where the new reference shows.** The `charged-twice` card names the new reference, `p-1-r2`. The scene cannot show it: a message's `ref` has no visual (K payload table), and the table shows KEY, STATUS and AMOUNT (K-7). The row's `ref` changes one event before the `retry` marker, so the change plays in `answer-lost`, as its fifteenth diff line. Two asks. Put the `retry` marker on that row update, so it opens `charged-twice` and is its first diff line. And decide with the design owner whether a reference may show on a packet. That would be a new element, so it is a new issue to P0-05 and is not drawn here (ST-26).
5. **Two labels read badly.** `found` gives `FOU` and `failed` gives `FAI` (NEP-24). They do not clash, so the scene accepts them. An `op` of four letters or fewer would read whole.

To P1-13 (script):

6. **One more step in the break and in the fix.** A step bound to `start` in each part would hold the replay of the first attempt. `held-unknown` would then hold one event and one diff line, and `answer-lost` could bind `charged`, with the lost answer as its fourth line.
7. The two bindings of [Rebinding requests](#rebinding-requests).

To the player's owner, through the lead: known gap 1, and request 2 of the A1 scene (an undeclared invariant in the state diff).

To P1-24 (compare mode): the open points of the [compare variants](#compare-variants-after-p1-24).

## Ready-to-paste scene block

The `[scene]` block for `lessons/a2-timeouts-retries-unknown-outcome/lesson.toml`. It has the same actors and edges as the provisional block that is there now, so only the comment changes. The edge order is part of the layout.

```toml
# Scene: docs/design/scenes/a2-timeouts-retries-unknown-outcome.md (P1-17 slice 1). Positions are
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

The scene was drawn by the renderer on `main` (`buildTimeline`, `renderFrameSvg` and the staging tree) from the lesson's five golden traces, not from synthetic ones (ST-42). The steps and their scenarios were taken from `lesson.toml` as `sdc build` resolves them, once with the bindings of `main` and once with the bindings this page asks for. The frames were captured in Chromium with the token and player stylesheets and the icon sprite. The captures and the scripts are in the project files, folder `batch10/G`:

- Every step's end frame at 1200 px, Sheet (`a2-01` to `a2-10`).
- Vault: the break and fix steps, `answer-lost` to `paid-once`.
- Reduced motion: `answer-lost`, `charged-twice`, `held-unknown`, `found`.
- Scale 0.72 at 864 px: `held-unknown` in both themes, `charged-twice` in Vault, and in Sheet with reduced motion.
- Phone windows at 375 px: E (`held-unknown`), F (`answer-lost`, and `held-unknown` in Vault with reduced motion), C (`inquire`).
- The last frame of each alternative run, for the compare variants.

Two things the captures cannot show:

- **The Unknown cues.** `main` does not have #162, so `unknown` is plain text beside a tick in every capture. When #162 merges, P1-18.A2 captures `held-unknown` and `inquire` again in both themes and checks them against [The `unknown` state](#the-unknown-state-162).
- **A packet at rest at each route midpoint.** A2 adds no tagged packet to those B1 measured on the same routes. `OK`, `INQ` and `FOU` have no tag. The lost `OK` at its midpoint is in the captures.
