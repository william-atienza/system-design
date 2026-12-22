# E2 Rate limiting for open banking APIs: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: slice E2, single view and compare view.

This page fixes where each actor of the E2 lesson sits, and what each step lights and moves. It also says how the scene reads in reduced motion and on a phone. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/e2-rate-limiting-open-banking/`](../../../lessons/e2-rate-limiting-open-banking/), in the same pull request: 19 steps and six golden traces.
- The rate limiter model (P1-08, `crates/sim-models/src/limiter.rs` on `main`, `limiter::MARKERS`).
- The design language: [`design-language.md`](../../design-language.md), [`kind-to-visual.md`](../../design-language/kind-to-visual.md) and [`tokens.md`](../../design-language/tokens.md).

The positions, the zone rules, the texts, the accessible names and the measured element counts on this page are the renderer's. The renderer of `main` at 59794a5 drew each step from the six golden traces. See [Verification](#verification) for what was captured and what was not.

## The scene at a glance

```text
x:   0     168          312        488        664               1200
                                                             CUSTOMER
y 64   [ Mobile app ]
         |  ^                                          rule y = 120
                                                             SERVICES
y184   [ Open banking API ]
         ^  |                                          rule y = 232
         |  |                                                    DATA
y336     |  |           [ Client limits ]
         |  |             KEY          STATUS    LIMIT
         |  |             third-party  rejected  2 requests
         |  |             bank-app     allowed   2 requests
         |  v                                          rule y = 424
                                                     EXTERNAL PARTIES
y488   [ Third-party provider ]
```

Four nodes, four rails, four trust zones. The two clients are in one column with the API between them: the app above it and the third party below it. So the two clients look equal, and the API is the one place where both meet the limit.

The lesson needs three pictures that a viewer understands without the card:

| Picture                | Where                             | What the viewer sees                                                                                                                                                  |
| ---------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One client takes all   | `burst`, `app-rejected`           | Four `REQ` come up from the third party and four `ALL` go back. Then two `REQ` come down from the app and two `REJ` go back. Mobile app takes the chip `REJECTED`     |
| Each client has a row  | `own-bucket`, `app-allowed`       | The same four `REQ`: two `ALL` and two `REJ` go back, and the row `third-party` shows `rejected`. Then the app's two `REQ` get two `ALL`, and Mobile app takes `DONE` |
| One rule for each side | `same-rule`, against `own-bucket` | The picture of `own-bucket`, turned over: the burst comes down from the app, and the row `bank-app` shows `rejected`. The third party's two `REQ` then get two `ALL`  |

## Names

| Actor id      | Name on the node     | What it shows                                    | Why this name                                                                                   |
| ------------- | -------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `bank-app`    | Mobile app           | The bank's own channel                           | The R1 name of the customer's app (RP-1). The cards say "the bank's app" and "the app"          |
| `api`         | Open banking API     | The API and its limiter                          | The cards say "the API". 16 characters (NEP-4)                                                  |
| `limits`      | Client limits        | The limiter's table: one row for each client     | A table is named for its rows (ST-13). It shows no `Dr` and `Cr`, so it is not a ledger (ST-12) |
| `third-party` | Third-party provider | A company that sends requests for bank customers | The name of the icon in the design language. 20 characters, the most that a node holds (NEP-4)  |

- Actor ids are the model's (ST-14). The row keys are also the model's ids: the table shows `third-party` and `bank-app`.
- The cards use the words that the scene shows: the API "allows" and "rejects" a request, because the STATUS cell and the chips say `allowed` and `rejected`.

## Layout on the 1200 by 675 grid

### One column, and why

The limiter model has two clients and one API, and each client has a pair of edges with the API. A pair must join two nodes with one x or one y (ST-15, SDC092). A client cannot share the y of the API, because its zone is not Services (ID-10). So each client shares the x of the API: one client is above it and one is below it.

- Mobile app stays at 168, 64 (RP-1). So the column has x 168.
- The API is at 168, 184. That is the API gateway's place in the R1 table, and the API has the gateway's role: the first hop from the app. It keeps the gateway's icon. The Services rule stays at y 120 (RP-9). The R1 page records this as RP-18.
- The third party is below the API, so its zone is after Services (ID-9). It is in External parties: a different company controls it. The design language gives Customer as the default zone of its icon; a default is not a rule, and Customer has no place below the API. Its box starts at y 456, where the External parties boxes of R1 start.
- Client limits is in Data, at the y of the R1 tables (336). Its x is 488: right of the column and clear of both rails, their packets and their latency badges (ST-17). The R1 page records this as RP-19.

### Zones

| Zone             | Actors               | Band (ID-11)      | Zone rule at y | Label (ID-12)                         |
| ---------------- | -------------------- | ----------------- | -------------- | ------------------------------------- |
| Customer         | Mobile app           | first: no fill    | none           | `CUSTOMER`, right edge at x 1188      |
| Services         | Open banking API     | second: band fill | 120 (RP-9)     | `SERVICES`, baseline 18 px under rule |
| Data             | Client limits        | third: no fill    | 232            | `DATA`, baseline 18 px under rule     |
| External parties | Third-party provider | fourth: band fill | 424            | `EXTERNAL PARTIES`, as above          |

- Vertical budget (ST-8): 32 + 64 + 64 + 144 + 64 + 48 × 3 = 512, under 651.
- No rule moves between runs. The table has two rows in each of the six runs, so its height is 144 in each (NEP-11, ST-5).
- The Edge zone is not drawn (RP-4).
- The labels are right-aligned at the scene's right edge (ID-12). No box is right of x 664, so no node, chip or rail can touch a label (NEP-19). The renderer of `main` still draws the labels at the left edge; there the label `EXTERNAL PARTIES` ends at about x 131, and the rails are at x 160 and x 176.

### Actors

| Actor id      | Name                 | Icon                   | Zone     | Kind (from the trace) | Centre x, y | Box: x range, y range  |
| ------------- | -------------------- | ---------------------- | -------- | --------------------- | ----------- | ---------------------- |
| `bank-app`    | Mobile app           | `mobile-app`           | customer | `client`: node        | 168, 64     | 32 to 304, 32 to 96    |
| `api`         | Open banking API     | `api-gateway`          | services | `service`: node       | 168, 184    | 32 to 304, 152 to 216  |
| `limits`      | Client limits        | `database`             | data     | `store`: 2 rows       | 488, 336    | 312 to 664, 264 to 408 |
| `third-party` | Third-party provider | `third-party-provider` | external | `client`: node        | 168, 488    | 32 to 304, 456 to 520  |

Checks:

- Every centre is on the 8 px grid, and every box keeps 24 px from the scene's edges (ST-4). The first box starts at y 32 (ST-9).
- Zone spacing (ID-10): 56 px between the app and the API, and exactly 48 px between the API and the table, and between the table and the third party.
- The table is not under another actor's box, and it is not in the corridor of a rail (ST-17). Its left edge is 136 px right of the reply rail.
- `sdc check` accepts the block: SDC090 to SDC095 report nothing in any of the six runs.

### Edges

| Order | Edge id              | Route (scene px)    | Length | Carries               | Latency | Travel time (MOT-2) |
| ----- | -------------------- | ------------------- | ------ | --------------------- | ------- | ------------------- |
| 1     | `bank-app-to-api`    | x 160, y 96 to 152  | 56     | `request`             | 20 ms   | 360 ms              |
| 2     | `api-to-bank-app`    | x 176, y 152 to 96  | 56     | `allowed`, `rejected` | 20 ms   | 360 ms              |
| 3     | `third-party-to-api` | x 160, y 456 to 216 | 240    | `request`             | 20 ms   | 360 ms              |
| 4     | `api-to-third-party` | x 176, y 216 to 456 | 240    | `allowed`, `rejected` | 20 ms   | 360 ms              |

- All four rails are `sync`: a bed and a solid line (NEP-16). The first of each pair is shifted left (ST-16). So each request line is at x 160 and each reply line is at x 176, above and below the API.
- The upper pair has the geometry of the app and gateway pair of A1.
- A lit rail takes the rail fill and the flow dashes of NEP-22a while its packet travels.
- **Latency badge.** The lower rails are 240 px long, so each shows "20 ms" after a `receive` (NEP-34): left of the request line and right of the reply line. The upper rails are 56 px long and draw no badge; the hop list shows "20 ms" for those hops (LSN-8).
- No message carries an amount or a key, so no packet has a tag row (ST-18).

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element         | Where in E2                                                                                                                                                                 | Rule                  |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Packet labels   | `REQ` (`request`), `ALL` (`allowed`), `REJ` (`rejected`). Three ops, three labels: no clash                                                                                 | NEP-24, NEP-25        |
| Packet shapes   | `ALL` and `REJ` are notched pills. A client's first `REQ` and the `REQ` of a burst are pills. Each later `REQ` of a client is a notched pill ([Known gaps](#known-gaps), 2) | NEP-26, K-15          |
| Table           | KEY, STATUS, LIMIT. Two rows: `third-party` and `bank-app`                                                                                                                  | K-7                   |
| Touched rows    | A row that the step changed takes the mark fill and a glyph in its gutter, for that step                                                                                    | NEP-15, NEP-15a       |
| Chips           | Both clients: `WAITING`, then `DONE` or `REJECTED`. All three words are in the state vocabulary                                                                             | NEP-6, NEP-7a, K-10   |
| Row status      | `ready` and `allowed` select no role: ink text and a tick. `rejected` selects Failed: a cross in the gutter                                                                 | K-10                  |
| Invariant strip | Two rows. Each expects 0 requests, so no row has a gauge                                                                                                                    | INV-3, INV-11, INV-12 |
| Latency badge   | On the lower rails only (see Edges)                                                                                                                                         | NEP-34                |
| Amount tag, key | None                                                                                                                                                                        | MON-1, MON-4          |

The table shows the field `limit` in its third column, because K-7 takes the first field of the row after `status`. The fields `remaining`, `reset` and `retry-after` are in the row's accessible name and in the state diff, and not in the scene. See [Requests](#requests-to-other-tasks), item 1.

## Designs and runs

| Scenario                 | Played by                                       | Variant, burst from         | LIMIT cell | Requests: third party, app | Markers, in trace order                                                                                 |
| ------------------------ | ----------------------------------------------- | --------------------------- | ---------- | -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `shared-limit-quiet`     | stakes, naive                                   | shared limit, no burst      | 4 requests | 2, 2                       | `burst`, `normal-start`                                                                                 |
| `shared-limit-burst`     | break                                           | shared limit, third party   | 4 requests | 6, 2                       | `burst`, `normal-start`, `first-rejected`, `normal-rejected`, `follow-up-rejected`, `follow-up-allowed` |
| `token-bucket-burst`     | fix, alternatives, trade-offs, when-not, decide | token bucket, third party   | 2 requests | 6, 2                       | `burst`, `first-rejected`, `normal-start`, `follow-up-allowed`                                          |
| `sliding-window-burst`   | compare mode only (the first alternative)       | sliding window, third party | 2 requests | 6, 2                       | `burst`, `first-rejected`, `normal-start`, `follow-up-rejected`, `follow-up-allowed`                    |
| `fixed-quota-burst`      | compare mode only (the second alternative)      | fixed quota, third party    | 2 requests | 6, 2                       | `burst`, `first-rejected`, `normal-start`, `follow-up-allowed`                                          |
| `token-bucket-app-burst` | compliance                                      | token bucket, the app       | 2 requests | 2, 4                       | `burst`, `first-rejected`, `normal-start`                                                               |

Each actor and each row is in each run, at the same place (CMP-4). The table has two rows in each run.

## Complexity counts

| Budget                      | Limit | E2, single view                                         | How measured                                                                                                                                                                 |
| --------------------------- | ----- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nodes                       | 9     | 4                                                       | Count                                                                                                                                                                        |
| Edges                       | 12    | 4                                                       | Count                                                                                                                                                                        |
| SVG elements, still frame   | 400   | 58 (first frame) to 130 (reduced motion, at scale 0.72) | The renderer of `main`: the end frame of each step, both motion modes, scale 1 and 0.72. Full motion: 84 at most                                                             |
| SVG elements, Live Rails    | 400   | 225 at most, by the allowances of PERF-2                | An estimate: 3 nodes at 12, a table of 2 rows at 28, 2 lit rails at 12 and 2 at 6, 4 packets at 12, 4 zones at 3, 4 latency badges at 3, 8 order badges at 3, 28 definitions |
| Elements animating at once  | 12    | 9 at most, on each arrival                              | An estimate: the slip, the rail fill, one flow-dash group, the ring, the node bump, the camera, the card, the band and one row fill (MOT-16 to MOT-19)                       |
| Packets visible, travelling | 4, 2  | 4 and 1 in full motion; 4 at rest in reduced motion     | The traces: at most 4 messages are between `send` and `receive` at one time, in the three steps that play a burst                                                            |
| State colours lit at once   | 3     | 3 at most                                               | The [per-step table](#per-step-table)                                                                                                                                        |
| Distinct keys               | 4     | 0                                                       | Count                                                                                                                                                                        |

- Compare mode draws two scenes. Twice the count is 260 today and 450 with the Live Rails allowances; the limit of 400 applies to each scene (CMP-10), and each scene is under it.
- The limit of MOT-13 applies to the page in compare mode: two arrivals in one frame are 18. The clock of compare mode starts side B two frames after side A, and the wiring task must measure this.
- On a phone the counts are those of the single view: the camera crops the scene and adds one animated element, which is in the 9.
- The wiring task must measure the Live Rails counts on the renderer after P1-151 and P1-148 (ST-39).

## Per-step table

How to read it:

- **Events.** A step holds the events from its marker up to the next step's marker in the same run (the `partition` rule of `packages/player/src/scheduler/timeline.ts`). The first step of each run opens at the run's first event (ST-27). A step whose marker is already used holds no events: it is a still (ST-29).
- **Focal element.** The change that the card names. Everything that the step did not change is dimmed (PAL-11).
- **State colours.** The state colours on lit elements at the most crowded moment, in full motion.
- **Invariant strip.** The value lines of INV-11 at the end of the step, for "No client exceeds its quota" (W) and "One client's burst never reduces another client's quota" (Q). "Both hold" means "Holds · 0 requests, expected 0 requests" in each row.

| #   | Step                       | Part, scenario                       | Marker, events                 | Shows                                                                                                                                                                                                                                                   | Focal element                                     | Motion token                                                        | State colours                 | Invariant strip                                                              |
| --- | -------------------------- | ------------------------------------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------- |
| 1   | `stakes`                   | stakes, `shared-limit-quiet`         | `burst`, 0 to 16               | Two rows come into Client limits: `ready`, `4 requests`. The third party takes `WAITING` and sends two `REQ` up. The row `third-party` changes to `allowed`. Two `ALL` go back. The third party takes `DONE`. Mobile app takes `WAITING`                | The two `REQ` and the two `ALL`                   | Rows: `--ls-motion-quick`. 360 ms travel, `--ls-ease-travel`        | In-flight, Waiting, Committed | Both hold                                                                    |
| 2   | `good-day`                 | naive, `shared-limit-quiet`          | `normal-start`, 17 to 27       | The app sends a `REQ` down, the row `bank-app` changes to `allowed`, and an `ALL` goes back. The same again 200 ms later. Mobile app takes `DONE`                                                                                                       | The row `bank-app`, then the `DONE` chip          | 360 ms travel; cell `--ls-motion-quick`; chip `--ls-motion-instant` | In-flight, Waiting, Committed | (Both hold)                                                                  |
| 3   | `burst`                    | break, `shared-limit-burst`          | `burst`, 0 to 27               | The run starts again. The two rows, then four `REQ` from the third party. The API takes them one at a time: each time the row stays `allowed` and an `ALL` goes back. All four `ALL` arrive. Mobile app takes `WAITING`                                 | The four `ALL`                                    | 360 ms travel for each packet                                       | In-flight, Waiting            | W: "Violated · 2 requests, expected 0 requests (+2 requests)". Q: holds      |
| 4   | `app-rejected`             | break, `shared-limit-burst`          | `normal-start`, 28 to 43       | The app sends a `REQ`. The row `bank-app` changes to `rejected`, with a cross. A `REJ` goes back. The same again 200 ms later, and Mobile app takes `REJECTED`. Then the third party sends a `REQ`, and the row `third-party` changes to `rejected`     | The two `REJ` and the app's `REJECTED` chip       | 360 ms travel; chip `--ls-motion-instant`                           | In-flight, Waiting, Failed    | (W as step 3.) Q: "Violated · 2 requests, expected 0 requests (+2 requests)" |
| 5   | `payments-stopped`         | break, `shared-limit-burst`          | `follow-up-rejected`, 44 to 51 | A `REJ` goes down to the third party. Later it sends a `REQ`; the row `third-party` changes to `allowed`, and an `ALL` goes back. The third party takes `REJECTED`. The row `bank-app` still shows `rejected`                                           | The row `bank-app`, and row Q of the strip        | 360 ms travel; chip `--ls-motion-instant`                           | In-flight, Failed             | (W and Q as step 4)                                                          |
| 6   | `own-bucket`               | fix, `token-bucket-burst`            | `burst`, 0 to 24               | The run starts again. The two rows: `ready`, `2 requests`. Four `REQ` from the third party. Two times the row stays `allowed` and an `ALL` goes back. Then the row changes to `rejected`, and two `REJ` go back. All four replies arrive. App `WAITING` | The row `third-party`: `allowed`, then `rejected` | 360 ms travel; cell `--ls-motion-quick`, `--ls-ease-fade`           | In-flight, Waiting, Failed    | Both hold                                                                    |
| 7   | `four-values`              | fix, `token-bucket-burst`            | `burst`, none                  | Still: the last frame of step 6. The row `third-party` shows `rejected`                                                                                                                                                                                 | The row `third-party`                             | none                                                                | Waiting, Failed               | (Both hold)                                                                  |
| 8   | `app-allowed`              | fix, `token-bucket-burst`            | `normal-start`, 25 to 38       | The app sends a `REQ`, the row `bank-app` changes to `allowed`, and an `ALL` goes back. The same again 200 ms later. Mobile app takes `DONE`. Then the third party sends a `REQ`, and the row `third-party` changes to `allowed`                        | The two `ALL` to the app and its `DONE` chip      | 360 ms travel; chip `--ls-motion-instant`                           | In-flight, Waiting, Committed | (Both hold)                                                                  |
| 9   | `refill`                   | fix, `token-bucket-burst`            | `follow-up-allowed`, 39 to 45  | An `ALL` goes down to the third party. Later it sends a `REQ`, and an `ALL` goes back. The row does not change. The third party takes `REJECTED`                                                                                                        | The two `ALL` to the third party                  | 360 ms travel; chip `--ls-motion-instant`                           | In-flight, Waiting, Failed    | (Both hold)                                                                  |
| 10  | `alt-sliding-window`       | alternatives, `token-bucket-burst`   | `follow-up-allowed`, none      | Still: the last frame of step 9. Both rows `allowed`; Mobile app `DONE`; the third party `REJECTED`                                                                                                                                                     | The card                                          | none                                                                | Failed                        | Both hold                                                                    |
| 11  | `alt-fixed-quota`          | alternatives, `token-bucket-burst`   | `follow-up-allowed`, none      | Still, as step 10                                                                                                                                                                                                                                       | The card                                          | none                                                                | Failed                        | As step 10                                                                   |
| 12  | `costs`                    | trade-offs, `token-bucket-burst`     | `follow-up-allowed`, none      | Still, as step 10                                                                                                                                                                                                                                       | The card                                          | none                                                                | Failed                        | As step 10                                                                   |
| 13  | `when-not`                 | when-not, `token-bucket-burst`       | `follow-up-allowed`, none      | Still, as step 10                                                                                                                                                                                                                                       | The card                                          | none                                                                | Failed                        | As step 10                                                                   |
| 14  | `same-rule`                | compliance, `token-bucket-app-burst` | `burst`, 0 to 25               | A new run. The two rows, then four `REQ` down from the app. Two `ALL` go back; the row `bank-app` changes to `rejected`; two `REJ` go back. Mobile app takes `REJECTED`. The third party takes `WAITING`                                                | The row `bank-app`, and the app's chip            | 360 ms travel; chip `--ls-motion-instant`                           | In-flight, Waiting, Failed    | Both hold                                                                    |
| 15  | `audit`                    | compliance, `token-bucket-app-burst` | `normal-start`, 26 to 36       | The third party sends a `REQ`, the row `third-party` changes to `allowed`, and an `ALL` goes back. The same again 200 ms later. The third party takes `DONE`                                                                                            | The row `third-party` and the `DONE` chip         | 360 ms travel; chip `--ls-motion-instant`                           | In-flight, Waiting, Committed | (Both hold)                                                                  |
| 16  | `decide-third-party-limit` | decide, `token-bucket-burst`         | `follow-up-allowed`, none      | Still: the last frame of the fix run, as step 10                                                                                                                                                                                                        | The card                                          | none                                                                | Failed                        | As step 10                                                                   |
| 17  | `decide-daily-limit`       | decide, `token-bucket-burst`         | `follow-up-allowed`, none      | Still, as step 10                                                                                                                                                                                                                                       | The card                                          | none                                                                | Failed                        | As step 10                                                                   |
| 18  | `decide-reply-values`      | decide, `token-bucket-burst`         | `follow-up-allowed`, none      | Still, as step 10                                                                                                                                                                                                                                       | The card                                          | none                                                                | Failed                        | As step 10                                                                   |
| 19  | `decide-strict-cap`        | decide, `token-bucket-burst`         | `follow-up-allowed`, none      | Still, as step 10                                                                                                                                                                                                                                       | The card                                          | none                                                                | Failed                        | As step 10                                                                   |

Notes on the table:

- **Each playing step ends with no packet on a rail.** Each step boundary is after the last `receive` of the step. So no packet rests at a midpoint at the end of a step (MOT-15), and no two packets rest on the two lines of a pair.
- **A burst is four packets, one at a time.** The model sends the four requests at one time, and it does not mark them as concurrent (MOT-5). So each `REQ` travels alone to the API end and rests there until its `receive`. Up to four `REQ` rest there at one time. At most four packets are visible (NEP-32). See [Requests](#requests-to-other-tasks), item 2.
- **The predict questions.** Step 3 and step 7 carry the same question: what does the API do with the app's two requests? At the end of each, Mobile app shows `WAITING` and the row `bank-app` shows `ready`. The answers are in steps 4 and 8.
- **The strip in step 3.** Row W changes to a cross before the question. It shows that the third party has more than its quota. It does not show what the API does with the app.
- **The later request of the third party.** The model puts `follow-up-rejected` and `follow-up-allowed` on the reply, and it has no marker on the `send` of that request. So the request and its row change are in steps 4 and 8, and the cards of those steps name them.
- **The `REJECTED` chip of the third party at the end of each burst run.** The model gives a client `rejected` when the API rejected one or more of its requests. So the last frame of the fix shows `REJECTED` on the third party, and both rows `allowed`. The card of step 9 says that the API allowed 4 of the 6 requests. See [Requests](#requests-to-other-tasks), item 3.
- **Steps 3, 6 and 14 play a run from its first event.** Each has more than six state-diff lines (ST-31). The wiring task must check that the focal lines are among the lines shown: the last `allowed` in step 3, and the change to `rejected` in steps 6 and 14.
- **Colour.** `ALL` and `REJ` are both In-flight while they travel (K-12). They differ by their label, by the STATUS cell and by the chip, never by colour alone.

### Rebinding requests

The script's bindings are kept. No step needs a new marker to be wired.

| Step                            | Marker today      | Asked for                                            | Why                                                                                                          |
| ------------------------------- | ----------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `app-rejected`, `app-allowed`   | `normal-start`    | A marker on the `send` of the first later request    | The steps `payments-stopped` and `refill` then hold the whole exchange, and not only its reply               |
| `stakes`, `burst`, `own-bucket` | `burst`           | The app's `waiting` state on or after `normal-start` | Mobile app shows `WAITING` one step before it sends. The model records the state one event before the `send` |
| `four-values`                   | `burst` (a still) | No change                                            | A step on `first-rejected` ends with three packets at rest at one midpoint, on two lines 16 px apart         |

## Reduced motion

In reduced motion nothing changes position, and no animation is longer than 120 ms (A11Y-2). Each step ends on the same frame as in full motion, with order badges, lit rails and the step's packets at rest. The camera does not move by itself at 864 px and wider (CAM-10).

| Step               | Order badges (A11Y-3)                                                  | Still frame                                                                                                                              |
| ------------------ | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `stakes`           | 1, 2 `third-party-to-api`; 3, 4 `api-to-third-party`                   | Both lower rails lit. Two `REQ` at rest at the API end and two `ALL` at the third-party end. `DONE`                                      |
| `good-day`         | 1, 3 `bank-app-to-api`; 2, 4 `api-to-bank-app`                         | Both upper rails lit, with two `REQ` and two `ALL` at rest. The row `bank-app` `allowed`. `DONE` on the app                              |
| `burst`            | 1 to 4 `third-party-to-api`; 5 to 8 `api-to-third-party`               | Both lower rails lit. Four `ALL` at rest at the third-party end. The four `REQ` are not kept (NEP-32)                                    |
| `app-rejected`     | 1, 3 `bank-app-to-api`; 2, 4 `api-to-bank-app`; 5 `third-party-to-api` | Upper rails lit, with a `REQ` and two `REJ` at rest; `REJECTED` on the app. One `REQ` at rest at the API end of the lower request rail   |
| `payments-stopped` | 1, 3 `api-to-third-party`; 2 `third-party-to-api`                      | `REJ` and `ALL` at rest at the third-party end, `REQ` at the API end. `REJECTED` on the third party                                      |
| `own-bucket`       | 1 to 4 `third-party-to-api`; 5 to 8 `api-to-third-party`               | Two `ALL` and two `REJ` at rest at the third-party end. The row `third-party` `rejected`, with its cross                                 |
| `app-allowed`      | 1, 3 `bank-app-to-api`; 2, 4 `api-to-bank-app`; 5 `third-party-to-api` | Upper rails lit, with a `REQ` and two `ALL` at rest; `DONE` on the app. One `REQ` at rest on the lower request rail                      |
| `refill`           | 1, 3 `api-to-third-party`; 2 `third-party-to-api`                      | Two `ALL` at rest at the third-party end, `REQ` at the API end. `REJECTED` on the third party                                            |
| `same-rule`        | 1 to 4 `bank-app-to-api`; 5 to 8 `api-to-bank-app`                     | Upper rails lit. Two `ALL` and two `REJ` at one point at the app end (a known gap). The row `bank-app` `rejected`; `REJECTED` on the app |
| `audit`            | 1, 3 `third-party-to-api`; 2, 4 `api-to-third-party`                   | Lower rails lit, with two `REQ` and two `ALL` at rest. The row `third-party` `allowed`; `DONE` on the third party                        |
| The stills         | none                                                                   | The run's last frame                                                                                                                     |

- The order badges keep the order of each exchange: a request has the number before its reply.
- **More than four messages.** `burst`, `own-bucket` and `same-rule` have eight messages, and `app-rejected` and `app-allowed` have five. The four latest packets stay at rest, which are the replies (NEP-32). Each of the eight messages keeps its order badge.
- **The upper rails are 56 px long.** In `good-day`, `app-rejected` and `app-allowed`, three or four packets rest on that pair, 16 px apart along the line; their shapes touch and their labels stay readable. In `same-rule` the renderer of `main` puts the four replies at one point, at the app end, so only the last `REJ` shows. See [Known gaps](#known-gaps).
- Nothing that the lesson teaches needs motion (A11Y-5): each result is a STATUS cell and a chip.

### Known gaps

1. **Four replies at one point in `same-rule`, reduced motion.** A 56 px rail has no room for four packets at rest that do not share a place (A11Y-33), so the renderer of `main` draws them on top of each other. The frame still shows the eight order badges, the row `bank-app` `rejected` and the chip `REJECTED`, and the card gives the count: "allows 2 and rejects 2". This is a defect of the renderer and not a design choice (ST-34). The issue is #300. The transcript is the stopgap. The 56 px length comes from the R1 positions of the app and the gateway, so each later lesson with a burst from the app has the same gap.
2. **A client's later `REQ` is a notched pill.** The reducer counts each delivery on a sync edge as an open request of the receiver (K-15, K-17). A reply that a client receives is such a delivery. So the next `REQ` of that client takes the shape of a response. On the goldens these are `m7` in `shared-limit-quiet`, `m11` in each other run, and `m13` and `m15` in the four runs with later requests. The label `REQ`, the direction and the order badge still show a request. This is a defect of the rule or the reducer and not a design choice (ST-34). The issue is #301.

### Reading order and accessible names

The scene group holds the nodes in this order (A11Y-11): Mobile app; Open banking API; Client limits; Third-party provider. That is the order of the `[scene]` block.

| Element               | State taught              | Accessible name, as the renderer builds it today                                                                            |
| --------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Mobile app            | rejected (`app-rejected`) | Mobile app, Customer zone, state: rejected                                                                                  |
| Mobile app            | done (`app-allowed`)      | Mobile app, Customer zone, state: done                                                                                      |
| Open banking API      | none                      | Open banking API, api gateway, Services zone                                                                                |
| Client limits         | the table                 | Client limits, database, Data zone                                                                                          |
| Third-party provider  | waiting                   | Third-party provider, third party provider, External parties zone, state: waiting                                           |
| The row `bank-app`    | `app-rejected`            | bank-app, limit 4 requests, remaining 0 requests, reset 700 milliseconds, retry-after 700 milliseconds, status rejected     |
| The row `third-party` | `four-values`             | third-party, limit 2 requests, remaining 0 requests, reset 1000 milliseconds, retry-after 500 milliseconds, status rejected |
| The row `third-party` | `refill`                  | third-party, limit 2 requests, remaining 0 requests, reset 1000 milliseconds, retry-after 0 milliseconds, status allowed    |

The row name is where a reader of the page finds the four values that the card of `four-values` gives.

## Phone and narrow screens

### Camera focus for each step

Narrower than 864 px the camera shows a window of 520 by 442 scene px at 375 px (RSP-5). E2 needs three windows:

| Window | Top-left | Shows                                                                                       |
| ------ | -------- | ------------------------------------------------------------------------------------------- |
| I      | 0, 0     | Mobile app, the API, and the columns KEY and STATUS of Client limits                        |
| J      | 0, 136   | The API, the third party, both lower rails, and the columns KEY and STATUS of Client limits |
| K      | 160, 136 | All of Client limits, and the two lower rails at the window's left edge                     |

| Step                          | Focal region (RSP-5)                        | Window at the end | Move in the step (CAM-14)                                 | At 864 px and wider (CAM-5)                      |
| ----------------------------- | ------------------------------------------- | ----------------- | --------------------------------------------------------- | ------------------------------------------------ |
| `stakes`                      | The third party to the API                  | J                 | K for the two rows, then K to J with the first `REQ`      | The API, the table and the third party: zoom 1.3 |
| `good-day`                    | Mobile app to the API                       | I                 | J to I before the first `REQ`                             | The app, the API and the table: zoom 1.3         |
| `burst`, `own-bucket`         | The third party to the API                  | J                 | K for the two rows, then K to J with the first `REQ`      | All four nodes: the whole scene                  |
| `four-values`                 | Client limits                               | K                 | J to K                                                    | Nothing new is lit: the whole scene              |
| `app-rejected`, `app-allowed` | Mobile app to the API, then the third party | J                 | I for the app's requests, then I to J with the last `REQ` | All four nodes: the whole scene                  |
| `payments-stopped`, `refill`  | The API to the third party                  | J                 | none                                                      | The API, the table and the third party: zoom 1.3 |
| `same-rule`                   | Mobile app to the API                       | I                 | K for the two rows, then K to I with the first `REQ`      | All four nodes: the whole scene                  |
| `audit`                       | The third party to the API                  | J                 | I to J before the first `REQ`                             | The API, the table and the third party: zoom 1.3 |
| The other stills              | none (RSP-7)                                | J                 | none                                                      | The whole scene                                  |

- No step needs the pan of RSP-6: each rail pair fits one window with its two nodes and 16 px around them.
- Windows I and J cut the table after STATUS, at x 520. The LIMIT column is out of the window; KEY and STATUS, which carry the lesson, are in it. CAM-14 moves the camera to the table on a row event. In a burst that is one move for each request. The wiring task must check that windows I and J count as "the store table" for the rows that they show, so that the camera stays still in a burst.
- The camera computes its own level (CAM-5). The levels in the last column are what the rule gives for these boxes.
- The invariant strip is above the viewport, in the stage card (LSN-3). The camera does not move it.
- The predict question and the app pane are outside the viewport (CAM-13).

### Today

Until P1-147 merges, the renderer does not go below scale 0.72, and a narrow host scrolls the scene sideways. At 375 px the learner sees x 0 to 520: the column of three nodes, and the table as far as STATUS.

### 768 to 1199 px

The camera crops the scene below a viewport of 864 px (RSP-2). The window is larger than at 375 px and starts at the same top-left corner. From a window width of 680 scene px, windows I and J hold all of the table.

## Compare mode

| Pair                         | Where                            | What the two sides show at the end of the run                                                                                                                                          |
| ---------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Naive design, fixed design   | The default pair, outside part 5 | Left: LIMIT `4 requests`, the row `bank-app` `rejected`, Mobile app `REJECTED`, two crosses in the strip. Right: LIMIT `2 requests`, both rows `allowed`, Mobile app `DONE`, two ticks |
| Fixed design, sliding window | `alt-sliding-window`             | The same last frame on both sides. The difference is in the run: the right side sends `REJ` for the request at 500 ms, and the left side sends `ALL`                                   |
| Fixed design, fixed quota    | `alt-fixed-quota`                | The same last frame and the same packets. The difference is in the row values: `retry-after` is 80 ms on the right and 500 ms on the left                                              |

- Both alternative steps bind `follow-up-allowed`. The fix run, the sliding window run and the fixed quota run each record that marker, so no side has an empty binding.
- Each actor is at the same position on both sides, and each zone rule is at the same y (CMP-4). The two scenes share one crop (CMP-5): window J holds the focal region of each side.
- In compare mode each side plays its one run on all 19 steps, so a run is played by the first steps that bind its markers. The right side of the second pair plays its `REJ` at `payments-stopped`, the first step that binds `follow-up-rejected`. At the alternative steps both sides are at the end of their runs. So the learner sees the difference when they play compare mode from the first step, and the compare strip gives the counts at each step. The wiring task must check this reading; see [Requests](#requests-to-other-tasks), item 5.
- The strip of CMP-6 at the end, fix against sliding window: the same messages (16) and the same invariant status. Fix against naive: the invariant status differs.

## Requests to other tasks

None of these blocks the wiring. Each is a new issue for its owner, and the scene invents nothing (ST-26).

1. **Show `remaining` in the table** (design owner and player, K-7). The third column shows `limit`, which changes in no step. `remaining` is the value that a token bucket teaches: 2, 1, 0, and back to 1. A rule that lets a lesson name the third column, or that prefers a field that changes, would show it. Until then the STATUS cell carries the scene.
2. **Mark the burst as concurrent** (model, P1-08). The four `send` events of a burst have one time and no `concurrent` group. With the group, the four packets start together under a bracket (MOT-5, TL-7), which is the picture of "at once".
3. **A client state for "some requests rejected"** (model, P1-08, and K-13 for the word). The third party ends each burst run as `rejected`, also in the fix. There the API allows 4 of its 6 requests.
4. **A marker on the `send` of the first later request** (model, P1-08): see [Rebinding requests](#rebinding-requests).
5. **Compare mode and part scenarios** (wiring, P1-18.E2, with the player owner). Check what each side shows at each step, as the Compare mode section describes. Check also the name of the two runs that are neither the break, the fix nor an alternative: `shared-limit-quiet` is a naive run, but `token-bucket-app-burst` is a run of the fix, and the player names it "the naive design" (`designName`). B2 has the same request for a second run of the fix.
6. **`allowed` in the state vocabulary** (design owner, K-13). The row status `allowed` selects no role today. Committed would give it the tick of that role. The scene is correct without it.
7. **The packet label `ALL`** (model, P1-08). NEP-24 gives `ALL` for `allowed`, which a reader can take for the word "all". An `op` such as `allow` gives `ALLO`; an `op` of two parts gives two letters. The scene keeps `ALL`.

## Ready-to-paste scene block

The `[scene]` block of `lessons/e2-rate-limiting-open-banking/lesson.toml`. The script in this pull request already has it, so the wiring task pastes nothing. The edge order is part of the layout.

```toml
[scene]
actors = [
  { id = "bank-app", name = "Mobile app", icon = "mobile-app", zone = "customer", x = 168, y = 64 },
  { id = "api", name = "Open banking API", icon = "api-gateway", zone = "services", x = 168, y = 184 },
  { id = "limits", name = "Client limits", icon = "database", zone = "data", x = 488, y = 336 },
  { id = "third-party", name = "Third-party provider", icon = "third-party-provider", zone = "external", x = 168, y = 488 },
]
edges = [
  { id = "bank-app-to-api", from = "bank-app", to = "api", style = "sync" },
  { id = "api-to-bank-app", from = "api", to = "bank-app", style = "sync" },
  { id = "third-party-to-api", from = "third-party", to = "api", style = "sync" },
  { id = "api-to-third-party", from = "api", to = "third-party", style = "sync" },
]
```

## Verification

Done in this lane:

- `sdc check` and `sdc build` on the lesson with the block above: no problems (ST-41).
- The renderer of `main` (`buildTimeline` and `renderFrameSvg`) drew the end frame of all 19 steps from the six golden traces, with the steps and scenarios that `sdc build` resolves. Runs: full and reduced motion, scale 1 and 0.72. The zone rules, the boxes, the chips, the packet labels, the table texts, the order badges, the accessible names and the element counts on this page come from those frames. They are not synthetic traces (ST-42).
- Chromium drew the end frames of the ten playing steps in reduced motion at 1200 px in Sheet, `app-rejected` at 864 px, and `refill` in Vault, with the token and player stylesheets and the icon sprite. No node name, chip, table text or zone label is cut or covered in them, and no rail passes through a box or a label. The one overlap is the known gap of `same-rule`.

Not done in this lane, and left to the wiring task (P1-18.E2) with its captures (ST-40):

- The Live Rails forms. The renderer of `main` at this commit draws the earlier forms of the node, the rail and the packet. The bands, the plates, the lit rails, the rings, the latency badges and the strip on this page follow the rules, and no frame of them exists yet.
- Frames inside a step: the four packets at rest at the API end in a burst.
- The still frames with packets on the 56 px rails, at 0.72 in both themes (ST-37).
- The camera windows I, J and K, and the Live Rails element and animation counts.
- Compare mode on the built page.
