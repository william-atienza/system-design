# B1 Idempotency keys: scene and motion specification

Owner: P1-12 (Motion and Visual Designer). Status: slice 1, single view, and the compare view of P1-24 (batch 12): see [Compare mode](#compare-mode-p1-24) and steps 10 and 11.

This page fixes where every actor of the B1 lesson sits and what each step lights and moves. It also says how the scene reads in reduced motion and on a phone. It is the first scene specification and the template for the nine other R1 scenes. The general rules it follows are in [`scene-template.md`](../scene-template.md).

Sources:

- The script: `lessons/b1-idempotency-keys/` on branch `task/P1-11-b1-script` (P1-11 slice 1, pull request #152), 19 steps.
- The payment path model (P1-01, pull request #151): its actors, edges, operations and markers. The idempotency model (P1-02) composes it and is not written yet. So every key-table fact below is a request to P1-02 (see [Requests](#requests-to-other-tasks)).
- The design language: [`design-language.md`](../../design-language.md), [`kind-to-visual.md`](../../design-language/kind-to-visual.md) and [`tokens.md`](../../design-language/tokens.md). P0-08 is not built, so the live toy lesson and the renderer on `main` are the visual reference (ruling 7).
- The scene geometry of the authoring guide (P0-22, pull request #148). It gives the box sizes, the 24 px margin, the centre ranges and the 20-character names. A store table holds at most 3 columns and 4 rows.

The numbers on this page were checked on the real renderer. The `packages/player` scene code drew every step in Chromium, from synthetic traces shaped like P1-01 plus the expected key table. [Verification](#verification) lists the captures.

## The scene at a glance

```text
x:   0     168   200                 648              1000      1200
     CUSTOMER
y 64   [ Mobile app ]
         |  ^                                                        rule y = 120
     SERVICES
y184   [ API gateway ] -------> [ Payments service ]
                       <-------      |  ^                            rule y = 232 or 244
     DATA                            |  |
y336 [ Payment records ]             |  |         [ Idempotency keys ]
                                     v  |                            rule y = 424 or 448
     EXTERNAL PARTIES
y552                     [ Core banking ledger ]
```

Six nodes, six edges, four trust zones. The request path runs top-left to bottom-centre. The two tables that the payments service writes in place sit on either side of the path to core banking, so no edge crosses them.

## Names: which node is the ledger (#143)

On the toy lesson a node named "Key store" showed the debits and credits, and readers took it for the ledger. B1 has three tables, so each name states what it holds.

| Actor id       | Name on the node    | What it shows                                                                                | Why this name                                                                                               |
| -------------- | ------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `core-banking` | Core banking ledger | The T-account: the `Dr` and `Cr` legs of each charge (accounts `customer` and `merchant`)    | It is the only node that shows `Dr` and `Cr`, so it is the only node named a ledger                         |
| `ledger`       | Payment records     | The payments service's own table `payments`: one row per payment, with its status and amount | P1-01 calls it a "ledger store", but it holds statuses, not double entries. "Ledger" here would repeat #143 |
| `keys`         | Idempotency keys    | The key table: one row per key, with its status and stored reply                             | Named for its rows. It never shows an amount column, so it can't be read as money                           |

Rules for the names:

- Only a node whose trace has `post-entry` events (a T-account) carries the word "ledger" in its name. The `ledger` icon is used by no B1 node: core banking keeps its `core-banking` icon, and both tables use `database`.
- The actor ids stay as P1-01 and P1-02 give them. A learner never sees an id.
- All names fit the 20-character limit (NEP-4): the longest is "Core banking ledger", 19 characters.
- The script's card `alt-unique-reference` says "the payments ledger refuses a second row". It should say "the payment records table", to match the node (request to P1-11).

## Layout on the 1200 by 675 grid

### Zones

The B1 actors would need five zones: customer, edge, services, data and external parties. Five do not fit. The break run has the tallest tables: Payment records with 2 rows (144 high) and Core banking ledger with 4 legs (192 high). With them, five zones need 744 scene px from the top of the first box. Only 627 are available (24 to 651).

**Decision: the API gateway sits in the Services zone, beside the payments service.** The Edge zone is not drawn (ID-9). B1 does not teach the edge boundary: the lost reply is on the app's link, which still crosses the Customer to Services rule. The other zones keep their actors' default zones. Moving core banking or a table instead would misstate who controls the money.

| Zone             | Actors                            | Zone rule at y (scene px)                                            | Label at        |
| ---------------- | --------------------------------- | -------------------------------------------------------------------- | --------------- |
| Customer         | Mobile app                        | none (first zone)                                                    | x 8, top        |
| Services         | API gateway, Payments service     | 120                                                                  | x 8, below rule |
| Data             | Payment records, Idempotency keys | 232 in the break run, 244 in the others (32 above the tallest table) | x 8, below rule |
| External parties | Core banking ledger               | 424 in the break run, 448 in the others                              | x 8, below rule |

The Data and External rules move by 12 and 24 scene px between runs. A table's height follows the rows of the run being played (NEP-11). The player cuts between runs at a part boundary, so no rule ever moves within a run. The box centres never move.

### Actors

Centres are on the 8 px grid. Boxes are given for the tallest run; a table centred at the same point is shorter in the other runs.

| Actor id       | Name                | Icon               | Zone     | Kind (from the trace) | Centre x, y | Box: x range, y range (tallest run) | Rows reserved                       |
| -------------- | ------------------- | ------------------ | -------- | --------------------- | ----------- | ----------------------------------- | ----------------------------------- |
| `app`          | Mobile app          | `mobile-app`       | customer | node, 272 by 64       | 168, 64     | 32 to 304, 32 to 96                 | none                                |
| `gateway`      | API gateway         | `api-gateway`      | services | node, 272 by 64       | 168, 184    | 32 to 304, 152 to 216               | none                                |
| `payments`     | Payments service    | `payments-service` | services | node, 272 by 64       | 648, 184    | 512 to 784, 152 to 216              | none                                |
| `ledger`       | Payment records     | `database`         | data     | store, 352 wide       | 200, 336    | 24 to 376, 264 to 408 (2 rows)      | 1 (naive, fix), 2 (break)           |
| `keys`         | Idempotency keys    | `database`         | data     | store, 352 wide       | 1000, 336   | 824 to 1176, 276 to 396 (1 row)     | 1; at most 2 fit                    |
| `core-banking` | Core banking ledger | `core-banking`     | external | ledger, 352 wide      | 648, 552    | 472 to 824, 456 to 648 (4 legs)     | 2 legs (naive, fix), 4 legs (break) |

Checks against the authoring guide and the design language:

- Margin: every box keeps 24 scene px or more from each edge of the scene. Node centres are within x 160 to 1040 and y 64 to 616. Table centres are within x 200 to 1000. The two tables sit at the ends of that range, so they must not move outward.
- The first box starts at y 32, not 24. The Customer label is a sprite of 12 px. At scene scale 0.72 it reaches y 22, so a box at 24 would sit 2 scene px under it. 32 gives the same 10 scene px clearance as every other zone.
- Zone spacing (ID-10): 48 scene px or more between the boxes of two zones in every run. The break run has exactly 48 twice (216 to 264 and 408 to 456), so the vertical budget is spent.
- Row budget: in every B1 scenario, Payment records and Idempotency keys hold at most 2 rows. Core banking ledger holds at most 4 legs, which is two charges. A third row in a table, or a third charge, breaks ID-10 and needs a new layout. The P1-02 scenarios stay inside it: one key, at most two payments, at most two charges.
- The key table is drawn in every run, empty in the naive and break runs. The fix then adds a row, not a box, and compare mode keeps every actor in one place (CMP-4). P1-02 must declare `keys` with kind `store` in every design. An actor with no kind and no rows is drawn as a 272 by 64 node, so its box would change size between parts.

### Edges

The six edges and their order are those of the provisional scene, which follow P1-01. Each pair joins two nodes whose centres line up, so both routes are straight. If they did not line up, both routes would bend at the same height, and their middle segments would lie on top of each other. NEP-18 rule 3 places both bends at one y.

| Edge id               | From, to                                | Ports                      | Route (scene px)                   | Length     | Midpoint        | Carries in B1     |
| --------------------- | --------------------------------------- | -------------------------- | ---------------------------------- | ---------- | --------------- | ----------------- |
| `app-to-gateway`      | Mobile app to API gateway               | bottom, top; shifted left  | x 160, y 96 to 152                 | 56         | 160, 124        | `pay`             |
| `gateway-to-app`      | API gateway to Mobile app               | top, bottom; shifted right | x 176, y 152 to 96                 | 56         | 176, 124        | `paid`            |
| `gateway-to-payments` | API gateway to Payments service         | right, left; shifted up    | y 176, x 304 to 512                | 208        | 408, 176        | `pay`             |
| `payments-to-gateway` | Payments service to API gateway         | left, right; shifted down  | y 192, x 512 to 304                | 208        | 408, 192        | `paid`            |
| `payments-to-core`    | Payments service to Core banking ledger | bottom, top; shifted left  | x 640, y 216 to 456 (break) or 480 | 240 or 264 | 640, 336 or 348 | `debit`           |
| `core-to-payments`    | Core banking ledger to Payments service | top, bottom; shifted right | x 656, y 456 or 480 to 216         | 240 or 264 | 656, 336 or 348 | the debit's reply |

- All edges are `sync`, so every message is a pill (a request) or a notched pill (a response, K-15).
- No edge passes through a node, a chip or a zone label (NEP-19). The path to core banking runs through the 448 scene px gap between the two tables, at x 640 and 656.
- The gap between API gateway and Payments service is 208 scene px. On a side-port route a packet's tags stack below it, left-aligned with the packet. Tags are sprites, so they are wider in scene px at a smaller scale. At scale 0.72 the stack under `PAY` (`120.00 EUR`, then `k:1578`) reaches 96 scene px right of the midpoint, which leaves 8 px before the payments box. A 128 px gap let the key tag overlap the box at scale 1, and a 160 px gap at scale 0.72.
- At 0.72 the two-tag stack under the keyed `PAY` reaches about 66 scene px below its route, to y 242. That is 2 px above the Data rule of the fix run (244). Only the keyed run has a two-tag stack. The break run's rule (232) only meets one-tag stacks, which end near y 215.
- On the two vertical pairs the tags form a row to the right of the packet. The `PAY` row on `app-to-gateway` ends near x 435 at scale 0.72, over empty canvas. The `DEBIT` row on `payments-to-core` ends near x 790 at scale 0.72, about 35 px short of the key table.

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used. Nothing on this page needs a new one.

| Element           | Where in B1                                                                                                                                              | Rule             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Packet labels     | `PAY` (`pay`), `PAID` (`paid`), `DEBIT` (`debit`), and the debit's reply (see [Requests](#requests-to-other-tasks))                                      | NEP-24, NEP-25   |
| Amount tag        | `120.00 EUR` on every `pay` and `debit` packet; never a state colour                                                                                     | MON-1 to MON-3   |
| Key tag           | `k:1578` with the first key pattern (diagonal lines) on every keyed `pay` packet and on the key table's row                                              | MON-4 to MON-6   |
| Ghost packet      | None in B1. The resend is an ordinary packet with stamp `2` and a "resend" cue (SA ruling 1a). A ghost is for a copy the trace marks with `duplicate_of` | NEP-28           |
| Sequence stamp    | `2` beside the resent `pay` (attempt 2) and a "resend" cue (SA ruling 1a)                                                                                | MON-9, K payload |
| T-account         | Core banking ledger: ACCOUNT, `Dr EUR`, `Cr EUR`; legs drawn one at a time, 80 ms apart                                                                  | MON-7, MON-15    |
| Row gutter glyphs | Tick on an inserted or updated row                                                                                                                       | NEP-15           |
| Chips             | Mobile app: `WAITING`, `TIMED OUT`, `DONE`, `REJECTED`. Payments service: `REJECTED` when it refuses the resend (alternatives); none on a replay (#158)  | NEP-7, NEP-8     |
| Edge badges       | Cross at the midpoint of `gateway-to-app` when the reply drops; hourglass on `app-to-gateway` when the app times out                                     | PAL-16, K-3      |

One key appears in the scene, so the scene defines two key patterns: the ink pattern and its dim twin (PERF-4).

## Complexity counts

| Budget                      | Limit | B1, single view                                              | How measured                                     |
| --------------------------- | ----- | ------------------------------------------------------------ | ------------------------------------------------ |
| Nodes                       | 9     | 6                                                            | Count                                            |
| Edges                       | 12    | 6                                                            | Count                                            |
| SVG elements, still frame   | 400   | 82 (first frame) to 145 (reduced motion, `reply-stored`)     | Renderer output, every step, both motion modes   |
| SVG elements, during a step | 400   | 182 at most (`reply-stored`, reduced motion)                 | The renderer's staging tree for each step        |
| Elements animating at once  | 12    | 3 at most                                                    | The longest overlap of the step's motion intents |
| Packets visible, travelling | 4, 2  | 2 visible (a resting reply and one travelling), 1 travelling | The trace: one message in flight at a time       |
| State colours lit at once   | 3     | 3 at most (`reply-lost`, `reply-stored`)                     | The [per-step table](#per-step-table)            |
| Distinct keys               | 4     | 1                                                            | Count                                            |

The renderer refuses a frame over 400 elements (`checkElementCount`), so the measured counts are the real ones. The allowances of PERF-2 add up to about 240 for this scene, which also stays under 400. That sum counts 3 nodes, 3 tables at their tallest, 6 edges, 4 zones, 4 packets, 6 order badges, the patterns and the layers.

## Per-step table

How to read it:

- **Scenario and slice.** Each part plays the scenario it names, or the fix scenario when it names none (#146, and `sdc build` since #154). B1's parts: stakes `naive-happy` (requested, see [Rebinding](#rebinding-requests); today the part plays the fix scenario), naive `naive-happy`, break `naive-reply-lost`, fix `keyed-reply-lost`; alternatives `unique-reference-reply-lost` (until compare mode, PR #200); trade-offs, when-not, compliance and decide name none and play `keyed-reply-lost`. On a scenario's timeline the first step of that run opens at its first event. A step holds the events from its marker up to the next step's marker in the same run (K-18). The "Shows" column lists what the step plays, in order. Steps 1, 4, 6, 10 and 12 to 19 depend on #146 opening each part's first step at its run's first event.
- **Marker.** The marker this specification needs. Where it differs from the script's draft, the draft marker follows in brackets and the reason is under [Rebinding](#rebinding-requests).
- **Focal element.** What the learner should look at, which is the element the card names. Everything the step did not change is dimmed (PAL-11).
- **Motion token.** The token of the focal motion. Travel times follow MOT-2 with the P1-01 latencies. App to gateway takes 360 ms, gateway to payments 330 ms, and payments to core banking 380 ms.
- **State colours.** The state colours lit at the most crowded moment of the step, in full motion. Reduced motion adds In-flight on the lit routes (A11Y-4). Ghost is not a state colour. The invariant bar is outside the scene and is not counted (PAL-8).
- **State diff.** The lines the player lists under the card (CARD-6), in order. Each is one event.
- **Invariant bar.** The state of `charged-once` at the end of the step: holds or violated, with the INV-5 sentence when violated. Before the first charge the bar follows the trace: the model measures 0.00 EUR charged against 0.00 EUR expected, so it reads "Holds, 0.00 EUR" from the first frame, and again at the start of the fix part. It does not read "unknown": that state arrives with the A1 and A2 scenes (#162), where the `held-unknown` row needs it. The trace also carries `paid-means-charged`, which `lesson.toml` does not declare, so it has no bar cell. That is intended: the lesson teaches one promise, and the bar shows the invariants the lesson declares.

| #   | Step                   | Part, scenario                              | Marker                                           | Shows                                                                                                                                                                                                                                                                                                                                                                                                                     | Focal element                                                       | Motion token                                                                          | State colours                                | State diff items                                                                                                                                                                                                                                                    | Invariant bar (`charged-once`)                                                                                                                  |
| --- | ---------------------- | ------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `stakes`               | stakes, `naive-happy`                       | `start`                                          | `PAY` with `120.00 EUR` leaves Mobile app and reaches API gateway. App chip `WAITING`                                                                                                                                                                                                                                                                                                                                     | The `PAY` packet and its amount tag                                 | `--ls-motion-travel-min` to `-max` (360 ms), `--ls-ease-travel`                       | In-flight, Waiting                           | Mobile app sends PAY to API gateway, amount 120.00 EUR. API gateway receives PAY. Mobile app: waiting                                                                                                                                                               | Holds, 0.00 EUR                                                                                                                                 |
| 2   | `one-tap`              | naive, `naive-happy`                        | `forwarded` (draft: `start`)                     | `PAY` to Payments service; row `p-1`, `pending`, `120.00 EUR` fades into Payment records; `DEBIT` with `120.00 EUR` travels to Core banking ledger                                                                                                                                                                                                                                                                        | Row `p-1` in Payment records, then the `DEBIT` packet               | Row: `--ls-motion-quick`, `--ls-ease-arrive`. `DEBIT`: 380 ms travel                  | In-flight                                    | API gateway sends PAY to Payments service. Payment records adds p-1, pending, 120.00 EUR. Payments service sends DEBIT to Core banking ledger, amount 120.00 EUR. Core banking ledger receives DEBIT                                                                | Holds, 0.00 EUR                                                                                                                                 |
| 3   | `good-day`             | naive, `naive-happy`                        | `charged` (draft: `done`)                        | `Dr customer 120.00` then, 80 ms later, `Cr merchant 120.00`; the reply travels up; `p-1` becomes `captured`; `PAID` to API gateway, then to Mobile app; app chip `DONE`                                                                                                                                                                                                                                                  | The T-account's first entry, then the app's `DONE` chip             | Legs: `--ls-motion-quick` with `--ls-motion-gap` between. Chip: `--ls-motion-instant` | In-flight, Committed                         | Core banking ledger posts Dr customer 120.00 EUR. Posts Cr merchant 120.00 EUR. Payment records: p-1 captured. Payments service sends PAID to API gateway. API gateway sends PAID to Mobile app. Mobile app: done                                                   | Holds, 120.00 EUR                                                                                                                               |
| 4   | `reply-lost`           | break, `naive-reply-lost`                   | `app-timeout` (opens the run at its first event) | The whole first attempt, as in steps 1 to 3. Then `PAID` from API gateway stops at the midpoint of `gateway-to-app`. It loses its fill and takes a broken outline and a cross. The edge shows a cross badge. App chip `TIMED OUT`, with an hourglass badge on `app-to-gateway`                                                                                                                                            | The dropped `PAID` packet at 176, 124                               | Stop: `--ls-ease-stop` at the midpoint. Form change: `--ls-motion-instant`            | In-flight, Failed, Waiting                   | ... as steps 1 to 3 up to p-1 captured. API gateway sends PAID to Mobile app. PAID is lost. Mobile app times out (6 lines shown; the rest counted in the transcript link)                                                                                           | Holds, 120.00 EUR (the first charge only)                                                                                                       |
| 5   | `charged-twice`        | break, `naive-reply-lost`                   | `app-retry` (draft: `charged-again`)             | `PAY` with stamp `2`, a "resend" cue and `120.00 EUR` to API gateway, then to Payments service. Row `p-2` fades in. A solid `DEBIT` travels down, and the second entry posts. Then the reply, `p-2 captured` and `PAID` twice. App chip `DONE`                                                                                                                                                                            | The second entry in the T-account (rows 3 and 4)                    | Legs: `--ls-motion-quick`, `--ls-motion-gap` apart                                    | In-flight, Waiting, Committed                | Mobile app sends PAY to API gateway, amount 120.00 EUR, attempt 2. Payment records adds p-2, pending, 120.00 EUR. Payments service sends DEBIT, amount 120.00 EUR. Core banking ledger posts Dr customer 120.00 EUR. Posts Cr merchant 120.00 EUR. Mobile app: done | Violated. "Customer charged exactly once: violated. 240.00 EUR, expected 120.00 EUR (+120.00 EUR)." Stays violated to the end of the break part |
| 6   | `key-sent`             | fix, `keyed-reply-lost`                     | `start`                                          | `PAY` with `120.00 EUR` and `k:1578` to API gateway, then to Payments service; app chip `WAITING`                                                                                                                                                                                                                                                                                                                         | The key tag `k:1578` and its diagonal-line swatch                   | 360 ms, then 330 ms travel, `--ls-ease-travel`                                        | In-flight, Waiting                           | Mobile app sends PAY to API gateway, amount 120.00 EUR, key k-1578. API gateway sends PAY to Payments service, key k-1578. Mobile app: waiting                                                                                                                      | Holds, 0.00 EUR                                                                                                                                 |
| 7   | `key-inserted`         | fix, `keyed-reply-lost`                     | `key-inserted`                                   | Row `k:1578`, `in-progress`, `none` fades into Idempotency keys; then row `p-1`, `pending` fades into Payment records. Nothing travels                                                                                                                                                                                                                                                                                    | The new key row, whose swatch matches the packet's                  | `--ls-motion-quick`, `--ls-ease-arrive`                                               | none                                         | Idempotency keys adds k-1578, in-progress. Payment records adds p-1, pending, 120.00 EUR                                                                                                                                                                            | Holds, 0.00 EUR                                                                                                                                 |
| 8   | `reply-stored`         | fix, `keyed-reply-lost`                     | `debit-sent` (draft: `key-completed`)            | `DEBIT` down, and one entry posts. The reply goes up, and `p-1` becomes `captured`. The key row's cells crossfade to `completed` and `paid`. `PAID` goes to API gateway. `PAID` to Mobile app stops at the midpoint, failed. App chip `TIMED OUT`                                                                                                                                                                         | The key row's `completed` and `paid` cells, then the dropped `PAID` | Cells: `--ls-motion-quick`, `--ls-ease-fade`. Stop: `--ls-ease-stop`                  | In-flight, Failed, Waiting                   | Payments service sends DEBIT. Core banking ledger posts Dr and Cr, 120.00 EUR. Payment records: p-1 captured. Idempotency keys: k-1578 completed, reply paid. PAID is lost. Mobile app times out                                                                    | Holds, 120.00 EUR                                                                                                                               |
| 9   | `replayed`             | fix, `keyed-reply-lost`                     | `app-retry` (draft: `replayed`)                  | `PAY` with stamp `2`, a "resend" cue and `k:1578` to API gateway and on; `PAID` to API gateway and to Mobile app; app chip `DONE`. Core banking ledger is not lit: nothing posts                                                                                                                                                                                                                                          | The resent `PAY` and the unlit T-account, still one entry           | Chip: `--ls-motion-instant`. Travel: 330 ms, then 360 ms                              | In-flight, Waiting, Committed                | Mobile app sends PAY to API gateway, amount 120.00 EUR, key k-1578, attempt 2. Payments service sends PAID to API gateway. API gateway sends PAID to Mobile app. Mobile app: done                                                                                   | Holds, 120.00 EUR                                                                                                                               |
| 10  | `alt-unique-reference` | alternatives, `unique-reference-reply-lost` | `app-retry` (opens the run at its first event)   | The whole unique-reference run: the first attempt as in steps 1 to 3, the dropped `PAID`, the app's timeout and resend with stamp `2`. Payments service answers `DUPLICATE` without calling core banking; its chip turns `REJECTED`; `DUPLICATE` goes back to Mobile app, whose chip turns `REJECTED`. The key table stays empty. In compare mode (C), the fixed design against the unique-reference design, side by side | Payments service's `REJECTED` chip                                  | As steps 1 to 5. Chips: `--ls-motion-instant`                                         | In-flight, Failed, Waiting                   | ... as steps 1 to 3. PAID is lost. Mobile app times out and resends. Payments service: rejected. Payments service sends DUPLICATE. Mobile app: rejected                                                                                                             | Holds, 120.00 EUR                                                                                                                               |
| 11  | `alt-dedupe-window`    | alternatives, `unique-reference-reply-lost` | `app-retry`                                      | Still, as step 10: the dedupe window refuses this resend the same way. In compare mode (C), the fixed design against `dedupe-window-reply-lost`                                                                                                                                                                                                                                                                           | The card                                                            | none                                                                                  | Failed (app and Payments service `REJECTED`) | none                                                                                                                                                                                                                                                                | Holds, 120.00 EUR                                                                                                                               |
| 12  | `costs`                | trade-offs, `keyed-reply-lost`              | `app-retry` (draft: `key-inserted`)              | Still: the fix run's last frame (app `DONE`, one key row)                                                                                                                                                                                                                                                                                                                                                                 | The key table and its one row: the cost the card's table names      | none                                                                                  | Committed                                    | none                                                                                                                                                                                                                                                                | Holds, 120.00 EUR                                                                                                                               |
| 13  | `when-not`             | when-not, `keyed-reply-lost`                | `app-retry` (draft: `done`)                      | Still, as step 12                                                                                                                                                                                                                                                                                                                                                                                                         | The card                                                            | none                                                                                  | Committed                                    | none                                                                                                                                                                                                                                                                | Holds, 120.00 EUR                                                                                                                               |
| 14  | `audit`                | compliance, `keyed-reply-lost`              | `app-retry` (draft: `done`)                      | Still, as step 12                                                                                                                                                                                                                                                                                                                                                                                                         | One key row, one entry in the T-account: the evidence               | none                                                                                  | Committed                                    | none                                                                                                                                                                                                                                                                | Holds, 120.00 EUR                                                                                                                               |
| 15  | `data-scope`           | compliance, `keyed-reply-lost`              | `app-retry` (draft: `key-completed`)             | Still, as step 12                                                                                                                                                                                                                                                                                                                                                                                                         | The key table's REPLY column: what the table stores                 | none                                                                                  | Committed                                    | none                                                                                                                                                                                                                                                                | Holds, 120.00 EUR                                                                                                                               |
| 16  | `decide-scope`         | decide, `keyed-reply-lost`                  | `app-retry` (draft: `done`)                      | Still, as step 12                                                                                                                                                                                                                                                                                                                                                                                                         | The card                                                            | none                                                                                  | Committed                                    | none                                                                                                                                                                                                                                                                | Holds, 120.00 EUR                                                                                                                               |
| 17  | `decide-retention`     | decide, `keyed-reply-lost`                  | `app-retry` (draft: `done`)                      | Still, as step 12                                                                                                                                                                                                                                                                                                                                                                                                         | The card                                                            | none                                                                                  | Committed                                    | none                                                                                                                                                                                                                                                                | Holds, 120.00 EUR                                                                                                                               |
| 18  | `decide-mismatch`      | decide, `keyed-reply-lost`                  | `app-retry` (draft: `done`)                      | Still, as step 12                                                                                                                                                                                                                                                                                                                                                                                                         | The card                                                            | none                                                                                  | Committed                                    | none                                                                                                                                                                                                                                                                | Holds, 120.00 EUR                                                                                                                               |
| 19  | `decide-race`          | decide, `keyed-reply-lost`                  | `app-retry` (draft: `done`)                      | Still, as step 12                                                                                                                                                                                                                                                                                                                                                                                                         | The card                                                            | none                                                                                  | Committed                                    | none                                                                                                                                                                                                                                                                | Holds, 120.00 EUR                                                                                                                               |

Notes on the table:

- **One focal motion.** Steps 2 to 9 play several events, one after another (K-21). Only one packet travels at a time, and every effect waits for its cause plus 80 ms (MOT-3). The focal element is the change the card names; the other motions of the step lead to it.
- **The break, step 4.** The break part opens its run at the first event, so the first attempt plays again in step 4 before the reply drops. The card says "Core banking debits 120.00 EUR, and the service replies", so the replay is part of the story, not noise.
- **The second charge, step 5.** The resent `PAY` carries stamp `2` and the "resend" cue, and the second `DEBIT` is solid. The resend looks like the first request, and real money moves again: that is the lesson. In the bar above the scene, the invariant cell turns to violated: 240.00 EUR, expected 120.00 EUR (+120.00 EUR). The bar is outside the colour count. The break run ends on the app's `DONE`, in Committed, so the bar is the only failure signal in colour. The in-scene evidence of the break is the four legs in the T-account and the second row, `p-2`, in Payment records.
- **The replay, step 9.** Core banking ledger and both edges to it are dimmed, and the T-account still shows one entry. The learner sees the money not move.
- **Step 10 plays the unique-reference run; steps 11 to 19 are stills.** Step 10 opens that run at its first event and ends with Payments service and Mobile app `REJECTED` and an empty key table; step 11 keeps that frame. Step 12 returns to the fix run's last frame: one key row `completed` with reply `paid`, `p-1 captured`, one entry, app `DONE`; steps 13 to 19 keep it. Stills hold no events, so nothing is lit and nothing is dimmed (PAL-11). The card carries the step. In slice 2 the alternatives steps open compare mode.
- **Long step, step 4.** `reply-lost` has more than six diff lines, so "PAID is lost" may fall outside the six shown (CARD-6). Slice 2 asks the script for a marker at the gateway's `PAID` send. The replay of the first attempt and the drop then become two steps. Until then lane F checks on the renderer that the drop is among the lines shown.
- **Colour.** Debit and credit differ by column and by the `Dr` and `Cr` headers only (PAL-3). The amount tags stay ink in every state (MON-3).

### Steps 10 and 11 in compare mode

Turning compare mode on at step 10 or 11 pairs the fix with that step's alternative: the fixed design (`keyed-reply-lost`) on side A, and `unique-reference-reply-lost` (step 10) or `dedupe-window-reply-lost` (step 11) on side B. The rule is the authoring guide's "one pair at a time": the k-th step of part 5 compares the fix with the k-th entry of `[parts.alternatives] designs`.

| #   | Step                   | Side A (fixed design)                                                                          | Side B                                                                                                                                                                      | Strip at the end of the run (B against A)                                                            | Card                                                                                     |
| --- | ---------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 10  | `alt-unique-reference` | The fix run as in steps 6 to 9: one key row, the replayed `PAID`, app `DONE`, one entry posted | Unique reference: the first attempt, the dropped `PAID`, the resend refused with `DUPLICATE`; Payments service and Mobile app `REJECTED`; one entry posted, key table empty | Latency the same (2 050 ms), messages the same (10), storage writes 2 fewer, invariant holds on both | "Alternative: a unique payment reference", which ends "The first payment stands." (#187) |
| 11  | `alt-dedupe-window`    | As step 10                                                                                     | Dedupe window: as the unique reference, refused at `deduped` instead of `duplicate-refused`                                                                                 | As step 10                                                                                           | "Alternative: a duplicate window on the server"                                          |

Both sides end with one charge: the bars of both sides hold at 120.00 EUR. Side B's `REJECTED` chips do not mean the payment failed; the card's last sentence says so, and the strip's invariant row reads "Holds" on both sides.

### Rebinding requests

Each marker below keeps the script's words and moves the step's start to where its card's change appears. The markers are bound in `lessons/b1-idempotency-keys/lesson.toml` and the rows stay as the reason. One request is still open, to P1-11 (the script): `[parts.stakes] scenario = "naive-happy"`.

| Step                                                   | Draft marker    | Marker here   | Why                                                                                                                                                                                                                                                 |
| ------------------------------------------------------ | --------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stakes` (part)                                        | none            | `naive-happy` | The stakes part names no scenario, so it plays the fix scenario (#154). It would then show the keyed `PAY` with `k:1578` before the key is introduced, and `key-sent` would hold nothing. Set `[parts.stakes] scenario = "naive-happy"`             |
| `one-tap`                                              | `start`         | `forwarded`   | `stakes` also binds `start` and comes first, so it would hold the whole request and `one-tap` none (the toy shows the same). With `forwarded`, the stakes shows the tap and `one-tap` the rest of the request                                       |
| `good-day`                                             | `done`          | `charged`     | With `done`, the debit, the reply and `captured` all play in `one-tap`, and `good-day` only changes the app's chip. Its card describes the debit and the reply                                                                                      |
| `charged-twice`                                        | `charged-again` | `app-retry`   | The card starts with "The app retries with the same reference". With `charged-again`, the resend and the second record play in `reply-lost`                                                                                                         |
| `reply-stored`                                         | `key-completed` | `debit-sent`  | The card starts with "Core banking debits 120.00 EUR". With `key-completed`, the debit plays in `key-inserted`, whose card says "Before any money moves"                                                                                            |
| `replayed`                                             | `replayed`      | `app-retry`   | The card starts with "The app retries with the same key". With `replayed`, the resend plays in `reply-stored`                                                                                                                                       |
| `costs`, `when-not`, `audit`, `data-scope`, `decide-*` | various         | `app-retry`   | These parts play the fix run too. A later marker that the fix part has not claimed, such as `done`, would take the end of the run away from `replayed`. `app-retry` is claimed by `replayed`, so these steps hold no events and keep the last frame |

The two alternatives steps already bind `app-retry`, which compare mode uses (P1-24).

## Reduced motion

In reduced motion nothing changes position and no animation lasts longer than 120 ms (A11Y-2). Each step ends on the same frame as in full motion, plus order badges and lit routes.

| Step            | Order badges (A11Y-3), at the `from` end of each route                                                                           | Still frame                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `stakes`        | 1 `app-to-gateway`                                                                                                               | Route lit In-flight; `PAY` with `120.00 EUR` at rest at the `to` end; `WAITING` chip                                |
| `one-tap`       | 1 `gateway-to-payments`, 2 `payments-to-core`                                                                                    | Both routes lit; row `p-1` with its tick                                                                            |
| `good-day`      | 1 `core-to-payments`, 2 `payments-to-gateway`, 3 `gateway-to-app`                                                                | Three routes lit; one entry with ticks; `p-1 captured`; `DONE`                                                      |
| `reply-lost`    | 1 to 6: `app-to-gateway`, `gateway-to-payments`, `payments-to-core`, `core-to-payments`, `payments-to-gateway`, `gateway-to-app` | The dropped `PAID` at rest at the midpoint, failed form, with the cross and hourglass badges beside it; `TIMED OUT` |
| `charged-twice` | 1 to 6, the same routes in the same order                                                                                        | Two entries in the T-account; `p-2` with its tick; `DONE`                                                           |
| `key-sent`      | 1 `app-to-gateway`, 2 `gateway-to-payments`                                                                                      | Routes lit; `PAY` with `120.00 EUR` and `k:1578` at rest at the `to` end                                            |
| `key-inserted`  | none                                                                                                                             | The key row and `p-1` with ticks; nothing lit on the edges                                                          |
| `reply-stored`  | 1 `payments-to-core`, 2 `core-to-payments`, 3 `payments-to-gateway`, 4 `gateway-to-app`                                          | `completed`, `paid` on the key row; the dropped `PAID` at the midpoint, with both badges visible; `TIMED OUT`       |
| `replayed`      | 1 `app-to-gateway`, 2 `gateway-to-payments`, 3 `payments-to-gateway`, 4 `gateway-to-app`                                         | `DONE`; Core banking ledger dimmed with its one entry; the resent `PAY` at rest with stamp `2`                      |
| 10              | As steps 1 to 5 up to the resend, then 3 `payments-to-gateway` with `DUPLICATE`, 4 `gateway-to-app` with `DUPLICATE`             | Both `REJECTED` chips; the dropped `PAID` at the midpoint; at most four packets (NEP-32)                            |
| 11              | none                                                                                                                             | Step 10's last frame                                                                                                |
| 12 to 19        | none                                                                                                                             | The fix run's last frame                                                                                            |

### Known gaps (#157): fixed

The still frame must show every state, amount and order that full motion shows (A11Y-5). Four gaps of the renderer on `main` broke this. Pull request #180 fixes them, with #157 items 1 and 3 to 6. The transcript and the state diff carry the facts and never replace the still frame.

1. **A packet fades at its `to` end** (#157 item 5, fixed by #180). Each packet of the step now rests at its `to` end with its amount tag, key tag and stamp. In `stakes`, `PAY` with `120.00 EUR` at the API gateway end. In `key-sent`, `PAY` with `120.00 EUR` and `k:1578` at the Payments service end, and the first hop's packet at the API gateway end. At most four packets rest (NEP-32). A resend keeps its rest first, so `charged-twice` shows the resend (stamp `2`) and the last three messages. Packets that carry a cue keep their place.
2. **Resend routes are not lit** (#157 item 3, fixed by #180). The route of the resent `pay` is lit In-flight, with the resent packet at rest at the API gateway end and stamp `2`. The resend is not a copy (#158, ruling 1a), so it has no ghost cue. A route lit only by ghost copies shows the Ghost colour and chevrons, with no dashed line, because an edge's line style shows its channel type and never changes with state (PAL-16).
3. **Badges on the short pair** (#157 item 4, fixed by #180). On the 56 scene px `app-to-gateway` and `gateway-to-app` pair, each order badge sits at its own route's `from` end, on its own side, and never beside the other line. The layout keeps the pair at 56 px.
4. **Midpoint badges under a resting packet** (#157 item 6, fixed by #180). In `reply-lost` and `reply-stored` the cross badge and the hourglass badge move to the nearest free slot beside the dropped `PAID`, so both stay visible. The cross sits nearest the packet.

The key tag also survives at scene scale 0.72 to 0.83 (#157 item 1, fixed by #180). The first finding under [Phone and narrow screens](#phone-and-narrow-screens) about the plain `k-1578` text therefore no longer applies; the `in-progress` cut at 0.72 (item 2) stays open.

Still open:

- **Order badge placement** (Design's follow-up on #157). In `reply-lost` and `reply-stored` the badge of the dropped `PAID` lands far from its line, up to scene x 392 at the worst (`reply-stored`), because the packet's tag row fills the `from` end. Intended: attach the order badge to its own packet's tag row, 4 px after the last tag, when the free from-end slot is more than 24 scene px from the line.
- **One sequence stamp.** The retry stamp and the order badge are the same sequence stamp (MON-9). So `charged-twice` shows two circles marked `2`, 190 px apart: the badge of the second message and the stamp on the resent packet. This is the design, and Design may want to tell them apart.

Continuous play holds each step for at least 2 seconds (A11Y-6).

### Reading order and accessible names

The scene group holds the nodes in this order (A11Y-11): Mobile app; API gateway, Payments service; Payment records, Idempotency keys; Core banking ledger. That is the order of the `[scene]` block. The accessible names of the states the lesson teaches (A11Y-12, R25). The renderer builds each from the node's name, its icon id ("core banking", not the manifest title) and its zone, and leaves the icon out where it repeats the name:

| Node                | State taught                             | Accessible name                                                                                |
| ------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Mobile app          | timed out (`reply-lost`)                 | Mobile app, Customer zone, state: timed out                                                    |
| Mobile app          | done (`charged-twice`, `replayed`)       | Mobile app, Customer zone, state: done                                                         |
| Idempotency keys    | one row (`key-inserted`, `reply-stored`) | Idempotency keys, database, Data zone; its row k-1578, in-progress, then completed, reply paid |
| Payment records     | two rows (`charged-twice`)               | Payment records, database, Data zone; rows p-1 and p-2, captured, 120.00 EUR                   |
| Core banking ledger | two entries (`charged-twice`)            | Core banking ledger, core banking, External parties zone                                       |

## Phone and narrow screens

The renderer never draws a scene below scale 0.72. In a host narrower than 864 px the camera shows a window on the scene (P1-147).

Two findings about the key table at small scales (#157):

- Fixed by #180: the key table keeps the key tag below scene scale 0.84, so the swatch that matches the packet shows at 0.72 to 0.83. The fit check now has a tolerance of 1e-6 px for the 91.2 px tag.
- At scene scale 0.72, the key table's status `in-progress` is cut to `in-progr…` in its 73 px column. The full value stays in the row's accessible name and the transcript (NEP-13).

### The windows at 375 px

At 375 px the window is 520 by 442 scene px (RSP-5). The table gives the window each step ends on, as its top-left corner in scene px. The window moves with the packets (CAM-14); in reduced motion it cuts to the window on which the step ends.

| Window | Top-left (scene px) | Shows                                                          |
| ------ | ------------------- | -------------------------------------------------------------- |
| A      | 0, 0                | Mobile app, API gateway, the top of Payment records            |
| B      | 321, 0              | Payments service, and the end of the rail from the API gateway |
| C      | 388, 232            | Core banking ledger, whole, and the end of the path to it      |
| D      | 679, 115            | Idempotency keys                                               |
| F      | 388, 0              | Payments service, and the path to the bank as far as y 442     |

| Step            | Focal region                               | Window at the end | Pan during the step                                               |
| --------------- | ------------------------------------------ | ----------------- | ----------------------------------------------------------------- |
| `stakes`        | Mobile app to API gateway                  | A                 | none: both fit                                                    |
| `one-tap`       | API gateway to Core banking ledger         | C                 | A to B with `PAY`, B to C with `DEBIT`                            |
| `good-day`      | Core banking ledger to Mobile app          | A                 | C to F with the reply, F to A with `PAID`                         |
| `reply-lost`    | API gateway to Mobile app                  | A                 | as steps 1 to 3, then A                                           |
| `charged-twice` | Mobile app to Core banking ledger and back | A                 | A to B to C with the resend and `DEBIT`, C to F to A with `PAID`  |
| `key-sent`      | Mobile app to Payments service             | B                 | A to B with the second `PAY`                                      |
| `key-inserted`  | Idempotency keys (no focal motion)         | D                 | B to D, over `--ls-motion-settle`                                 |
| `reply-stored`  | Payments service to Mobile app             | A                 | D to Payments service, then to C, to F and to A, with each packet |
| `replayed`      | Mobile app to Payments service and back    | A                 | A to B with the resend, B to A with `PAID`                        |
| 10              | Mobile app to Payments service and back    | A                 | as steps 1 to 5, then B to A with `DUPLICATE`                     |
| 11 to 19        | none                                       | A                 | none                                                              |

- `key-inserted` changes two tables 448 scene px apart, which no window holds. The window shows Idempotency keys, the table the card names, and Payment records stays out of view. The state diff lists both rows.
- Steps 11 to 19 change nothing, so the window shows the scene's top-left region (RSP-7). The "Whole scene" overview (RSP-8) is a later task.
- The label at the window's edge that names the source in reduced motion (RSP-6) is a later task.
- In `key-sent` and `replayed`, the slip with a key tag is wide, so window B starts at x 319.

### 768 to 1199 px

The scene takes the full content width, and its scale reaches 0.72 at 864 px of scene width. Every label fits at 0.72 (checked at 864 px in both themes).

## Compare mode (P1-24)

Key C, or the Compare designs button under the player, shows two designs side by side on one clock (CMP-1 to CMP-11). Entered anywhere but part 5, the pair is naive (`naive-reply-lost`) against fixed (`keyed-reply-lost`); a selector above each side picks another design, and the two never hold the same one. Each side plays its design's run over the lesson's steps, so steps 1 to 5 play on both sides at the same markers (`start`, `forwarded`, `charged`, `app-timeout`, `app-retry`) and steps 6 to 19 hold the last frame on both. A side whose run lacks a step's marker holds still in that step.

| Step              | Naive (side A)                                | Fixed (side B)                                                                 |
| ----------------- | --------------------------------------------- | ------------------------------------------------------------------------------ |
| 1 to 3            | The request, the debit, the reply             | The same, with `k:1578` on `PAY` and the key row inserted first                |
| 4 `reply-lost`    | `PAID` dropped, app `TIMED OUT`               | The same; the key row is `completed` with reply `paid`                         |
| 5 `charged-twice` | The resend posts a second entry; bar violated | The resend gets the stored `PAID`; core banking unlit; bar holds at 120.00 EUR |

- **Layout.** From 768 px the two scenes sit in two columns, each under its selector and bar. The deck is under both, then the strip (CMP-2, P1-257). Below 768 px two buttons show one scene at a time; the deck is under it, then a summary (the strip and both bars, each with its name). From 1240 px each side shows the whole scene, with larger names (CMP-12). From 768 to 1239 px each is a window on its scene. The two have one camera (CMP-5, CAM-12).
- **Strip at the end of the run**, fixed against naive: latency 2 050 against 2 110 ms (-60 ms), 10 against 12 messages (-2), 6 against 8 storage writes (-2), invariants holds against 1 violated (-1).
- **Motion.** Side B begins each step three frames after side A (the per-step hold of #234), so the two scenes never commit in one frame. Entering fades side B in over `--ls-motion-scene` (120 ms in reduced motion). Element counts are per scene (CMP-10): each scene stays at the counts of [Complexity counts](#complexity-counts).
- **Names.** Each side is a region named after its design, its bar is "Invariants: Naive design" and "Invariants: Fixed design" (#164), and a violation is announced as "Naive design: Customer charged exactly once: violated. ...".

## Requests to other tasks

The scene depends on facts that only the trace can carry (K-1). These are requested, not assumed.

To P1-02 (idempotency model), with P1-01 where it owns the event:

1. **Distinct reply label.** `debit` and its reply `debited` both gave the packet label `DEB` under the old rule of NEP-24, which NEP-25 forbids in one lesson. Rename the reply to an `op` with another label, for example `ok` (label `OK`). This also affects A1 and A2, which use P1-01.
2. **The key table in every design.** Declare `keys` with kind `store` in every design, the naive ones included, so it is drawn at one size in every part.
3. **The row key is the key sent.** The key table's row key must equal the `key` the app sends (`k-1578`). Then the row's first cell is the same key tag, with the same pattern, as the packet's (MON-5). Keep the customer scope in another field.
4. **Field order of the key row.** Insert the row with `status`, then `reply`, then `fingerprint`, and no money field. K-7 then shows KEY, STATUS and REPLY. With an amount field, the third column would be the amount, and the stored reply, the subject of step 8, would not show.
5. **Status words.** `in-progress` and `completed` select In-flight and Committed (R9). `IN_PROGRESS` with an underscore is in no list and would show no role.
6. **The resend is not a copy.** The model does not mark the resent `pay` with `duplicate_of`, and the Solution Architect's ruling 1a keeps it so (#158): to the service the resend is a new request. The scene draws it as an ordinary packet with stamp `2` and a "resend" cue, and the state diff reads "attempt 2", with no "a duplicate". The model emits no replaying state either, so no chip shows one.
7. **Row budget.** At most two rows in each table and two charges per B1 scenario (see [Actors](#actors)).
8. **Markers.** `key-inserted` on the key row insert, before the payment record and the `debit`. `replayed`, if kept, after `app-retry`.

To P1-11 (script):

- `[parts.stakes] scenario = "naive-happy"`, from [Rebinding requests](#rebinding-requests).
- Slice 2: a marker at the gateway's `PAID` send, to split `reply-lost`.

The scene block below is applied in `lessons/b1-idempotency-keys/lesson.toml`.

## Ready-to-paste scene block

The `[scene]` block of `lessons/b1-idempotency-keys/lesson.toml`, as applied. The edge order is part of the layout: the first edge of each pair is the one shifted up or left.

```toml
# Scene: docs/design/scenes/b1-idempotency-keys.md (P1-12 slice 1). Centres on the 8 px grid of the
# 1200 by 675 scene. The API gateway sits in the Services zone: five zones do not fit the break
# run's tables. Payment records and Idempotency keys are written in place by the payments service,
# so they have no edges. Only the node that shows Dr and Cr is named a ledger (#143).
[scene]
actors = [
  { id = "app", name = "Mobile app", icon = "mobile-app", zone = "customer", x = 168, y = 64 },
  { id = "gateway", name = "API gateway", icon = "api-gateway", zone = "services", x = 168, y = 184 },
  { id = "payments", name = "Payments service", icon = "payments-service", zone = "services", x = 648, y = 184 },
  { id = "ledger", name = "Payment records", icon = "database", zone = "data", x = 200, y = 336 },
  { id = "keys", name = "Idempotency keys", icon = "database", zone = "data", x = 1000, y = 336 },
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

## Verification

The layout was drawn by the renderer on `main`: `buildTimeline`, `renderFrameSvg` and the staging tree. The input was three synthetic traces shaped like P1-01 with the requested key table: `naive-happy`, `naive-reply-lost` and `keyed-reply-lost`, with the P1-01 default latencies. The frames were captured in Chromium with the token and player stylesheets and the P0-07 sprite. The captures and the mock script are in the project files, folder `batch8/E`:

- Every step's end frame at 1200 px, Sheet.
- Vault: `charged-twice`, `reply-stored`, `replayed`.
- Reduced motion: `reply-lost`, `reply-stored` (Vault), `replayed`.
- Scale 0.72 at 864 px: `reply-stored` (Sheet), `charged-twice` (Vault).
- Packets at rest at each route midpoint, to check the tag rows and stacks: `PAY` on both hops, `DEBIT`, and the resend.
- Crop windows A, C and D at 375 px.

The synthetic traces are not goldens. When P1-02 lands, lane F checks the real traces against the counts and the per-step table above.
