# C1 Replication and RPO: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: draft (batch 20 lane B). The replication model (P1-36 slice 1) is not on `main`. Nothing on this page is measured: the wiring task (P1-110.C1) measures the built page and corrects this page.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). C1 and [C2](c2-consistency-for-balances.md) have one actor layout.

Sources:

- The script: [`lessons/c1-replication-and-rpo/`](../../../lessons/c1-replication-and-rpo/), with 18 steps and four runs. The lesson file names the source of each sentence that the model does not show.
- The spec of the model: P1-36 in [`phase-1.md`](../../plan/tasks/phase-1.md). [Points that need the golden](#points-that-need-the-golden) lists what this page took from the spec and not from a run.

## The scene at a glance

```text
x:   0  24     200      376                824     1000     1176
                                                        CUSTOMER
y 64     [ Mobile app ]
              |  ^
                                                        SERVICES
y184     [ Payments service ]
              |  ^
                                                            DATA
y368 [ Primary database ] ==== COPY ====> [ Replica database ]
       KEY  STATUS  AMOUNT <=== ACK =====   KEY  STATUS  AMOUNT
```

Four nodes, three pairs of rails, three trust zones. The lesson needs three pictures that a viewer understands without the card:

| Picture              | Where                         | What the viewer sees                                                                                                      |
| -------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| The missing posting  | `crash`, `lost`               | Mobile app has `PAID`. Primary database has row `p-1` and `CRASHED`. Replica database has `PRIMARY` and no row            |
| The copy first       | `waits`, `kept`               | `COPY` and `ACK` go on the double rail before `OK` goes up. After the crash, Replica database has `PRIMARY` and row `p-1` |
| The write that waits | `replica-down`, `writes-stop` | `COPY` goes to a replica that is `DOWN`. No `ACK` and no `OK` follow. Mobile app has `UNKNOWN`                            |

## Names

| Actor id   | Name on the node | What it shows                      | Why this name                                                                                                       |
| ---------- | ---------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `app`      | Mobile app       | Sends the payment, gets one result | The R1 name (RP-1)                                                                                                  |
| `payments` | Payments service | Posts the payment on the primary   | The R1 name (RP-1)                                                                                                  |
| `primary`  | Primary database | The table of postings              | The word of the cards. 16 characters (NEP-4). Not a ledger: it has no `Dr` and `Cr` (ST-12)                         |
| `replica`  | Replica database | The copy of that table             | As above. After the failover it keeps its name and takes the chip `PRIMARY`: the viewer sees which box changed role |

## Layout on the 1200 by 675 grid

### The column is at x 200

This is a difference from RP-1 (RP-12): Mobile app is at 200, 64 and Payments service at 200, 184, not at 168, 64 and 648, 184.

- Payments service and Primary database have a pair of rails. A pair needs one x (ST-15, SDC092), and the centre of a table starts at x 200.
- The two databases have a pair of rails also (`COPY` and `ACK`). So they are in one row, at y 368. The gap between the boxes is 448 px: more than the 208 px that a packet with tags needs (ST-18).
- Three pairs between three actors cannot all be straight. So Payments service has no rail to Replica database. C1 needs none. C2 reads in place.
- At 375 px, one window holds the column: Mobile app, Payments service and Primary database (x 0 to 520, y 0 to 442).

### Zones

| Zone     | Actors                             | Label (ID-12) |
| -------- | ---------------------------------- | ------------- |
| Customer | Mobile app                         | `CUSTOMER`    |
| Services | Payments service                   | `SERVICES`    |
| Data     | Primary database, Replica database | `DATA`        |

- Vertical budget (ST-8): 32 + 64 + 48 + 64 + 48 + 144 = 400, under 651. A table has 2 rows at most (144 px).
- No actor moves to a different zone (ST-10). The Edge zone and the External parties zone are not drawn.

### Actors and edges

| Actor id   | Icon               | Zone     | Kind  | Centre x, y | Box at its tallest      |
| ---------- | ------------------ | -------- | ----- | ----------- | ----------------------- |
| `app`      | `mobile-app`       | customer | node  | 200, 64     | 64 to 336, 32 to 96     |
| `payments` | `payments-service` | services | node  | 200, 184    | 64 to 336, 152 to 216   |
| `primary`  | `database`         | data     | store | 200, 368    | 24 to 376, 296 to 440   |
| `replica`  | `database`         | data     | store | 1000, 368   | 824 to 1176, 296 to 440 |

| Order | Edge id               | From, to                             | Style         | Route (scene px)               |
| ----- | --------------------- | ------------------------------------ | ------------- | ------------------------------ |
| 1     | `app-to-payments`     | Mobile app to Payments service       | `sync`        | x 192, y 96 to 152             |
| 2     | `payments-to-app`     | Payments service to Mobile app       | `sync`        | x 208, y 152 to 96             |
| 3     | `payments-to-primary` | Payments service to Primary database | `sync`        | x 192, y 216 to the table      |
| 4     | `primary-to-payments` | Primary database to Payments service | `sync`        | x 208, from the table to y 216 |
| 5     | `primary-to-replica`  | Primary database to Replica database | `replication` | y 360, x 376 to 824            |
| 6     | `replica-to-primary`  | Replica database to Primary database | `replication` | y 376, x 824 to 376            |

- Each centre is on the 8 px grid, and each box keeps 24 px from the edges of the scene (ST-4).
- The rail from Payments service to the table is 80 px long with 2 rows, and 92 px with 1 row.
- No rail goes through a box (NEP-19). The replication rails are double lines (NEP-16).

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element       | Where in C1                                                                                             | Rule           |
| ------------- | ------------------------------------------------------------------------------------------------------- | -------------- |
| Packet labels | `PAY` (`pay`), `POST` (`post`), `COPY` (`copy`)                                                         | NEP-24         |
| Reply labels  | `PAID` (`paid`), `OK` (`ok`), `ACK` (`ack`). Each label has four letters or fewer, and no two are equal | NEP-25, SDC095 |
| Amount tag    | Each message carries 120.00 EUR                                                                         | MON-1          |
| Chips         | `WAITING`, `PAID`, `UNKNOWN` on the app. `CRASHED` on the primary. `PRIMARY`, `DOWN` on the replica     | K-10           |
| Tables        | KEY, STATUS, AMOUNT. One row: `p-1`, `posted`, 120.00 EUR                                               | K-7            |

`unknown` has the Unknown role, with the question mark (K-13). `primary` is in no list: it gives an ink chip with no glyph. So no step needs colour.

## Designs and runs

| Scenario            | Played by                                       | Set                                                | Markers, in trace order                                                    |
| ------------------- | ----------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------- |
| `async-good`        | stakes, naive                                   | `asynchronous`, no fault                           | `start`, `committed`, `copied`, `done`                                     |
| `async-crash`       | break                                           | `asynchronous`; crash of `primary` after its reply | `start`, `committed`, `primary-crashed`, `failover`, `posting-lost`        |
| `sync-crash`        | fix, alternatives, when-not, compliance, decide | `synchronous`; the same crash                      | `start`, `committed`, `copied`, `confirmed`, `primary-crashed`, `failover` |
| `sync-replica-down` | trade-offs                                      | `synchronous`; `replica` down                      | `start`, `committed`, `write-waits`, `timeout`                             |

Each actor is in each run, at the same place (CMP-4). Compare mode puts `async-crash` beside `sync-crash`.

## Complexity counts

| Budget                    | Limit | C1 (planned)                                                                             |
| ------------------------- | ----- | ---------------------------------------------------------------------------------------- |
| Nodes                     | 9     | 4                                                                                        |
| Edges                     | 12    | 6                                                                                        |
| Packets at rest           | 4     | 4 at most, in `waits`: `PAY`, `POST`, `COPY`, `ACK` and then `OK`, `PAID`. See request 6 |
| State colours lit at once | 3     | 3 at most: In-flight, Success, Failed                                                    |
| Distinct keys             | 4     | 0                                                                                        |

## Per-step table

A step holds the events from its marker up to the marker of the next step in the same run (ST-27). A step that binds a marker that is already used is a still (ST-29). Column P is the invariant "Each paid posting stays after a failover" at the end of the step: H is holds, V is violated, ? is unknown.

| #        | Step                                             | Scenario            | Marker        | Shows                                                                                                | Focal element                 | P   |
| -------- | ------------------------------------------------ | ------------------- | ------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------- | --- |
| 1        | `stakes`                                         | `async-good`        | `start`       | `PAY` to Payments service, `POST` to the primary                                                     | The `PAY` packet              | ?   |
| 2        | `two-databases`                                  | `async-good`        | `committed`   | Row `p-1` on the primary, `OK`, `PAID`; then `COPY`, and row `p-1` on the replica                    | The `COPY` on the double rail | H   |
| 3        | `crash`                                          | `async-crash`       | `start`       | `PAY`, `POST`, row `p-1`, `OK`, `PAID`; then `CRASHED` on the primary. No `COPY`                     | The chip `CRASHED`            | ?   |
| 4        | `lost`                                           | `async-crash`       | `failover`    | `PRIMARY` on the replica, which has no row. The invariant changes to violated                        | The empty table               | V   |
| 5        | `rpo`                                            | `async-crash`       | `failover`    | Still                                                                                                | The empty table               | V   |
| 6        | `waits`                                          | `sync-crash`        | `start`       | `PAY`, `POST`, row `p-1`; `COPY`, row `p-1` on the replica, `ACK`; then `OK`, `PAID`; then `CRASHED` | The `ACK` before the `OK`     | ?   |
| 7        | `kept`                                           | `sync-crash`        | `failover`    | `PRIMARY` on the replica, which has row `p-1`                                                        | Row `p-1` on the replica      | H   |
| 8        | `alt-one-of-two`                                 | `sync-crash`        | `failover`    | Still                                                                                                | None                          | H   |
| 9        | `alt-timeout`                                    | `sync-crash`        | `failover`    | Still                                                                                                | None                          | H   |
| 10       | `replica-down`                                   | `sync-replica-down` | `start`       | `DOWN` on the replica. `PAY`, `POST`, row `p-1`, then a `COPY` that the replica does not get         | The `COPY` with no `ACK`      | ?   |
| 11       | `writes-stop`                                    | `sync-replica-down` | `write-waits` | No `OK`. The timer of the service runs out: `UNKNOWN` on the app                                     | The chip `UNKNOWN`            | H   |
| 12       | `costs`                                          | `sync-replica-down` | `write-waits` | Still, with the table of the card                                                                    | None                          | H   |
| 13 to 18 | `when-not`, `audit`, `reference`, 3 decide steps | `sync-crash`        | `failover`    | Stills                                                                                               | None                          | H   |

Each predict answer is on the card of its reveal step: `crash` on `lost`, `waits` on `kept`, `replica-down` on `writes-stop`.

Motion: one packet travels at a time (MOT-4). The focal motion of the lesson is the `COPY` on the double rail. In `two-databases` it leaves after `PAID` arrives. In `waits` it leaves before `OK`. That order is the lesson, so the model must give it (request 3).

## Reduced motion

Each step shows its end state, with the packets at rest at their `to` end and the order badges (A11Y-3). In `two-databases` the badge of `COPY` is after the badge of `PAID`. In `waits` the badge of `COPY` and of `ACK` are before the badge of `OK`. The cards say the order in words. In `crash` no `COPY` is drawn, and the card says so.

Reading order (A11Y-11): Mobile app, Payments service, Primary database, Replica database.

## Phone and narrow screens

At 375 px the window is 520 by 442 scene px (RSP-5). Planned, not measured:

- The window at 0, 0 holds the column: Mobile app, Payments service and Primary database with 2 rows (to y 440).
- The camera follows `COPY` to Replica database (x 824 to 1176). The window at x 680 holds it whole.
- `lost`, `kept` and `writes-stop` must end on the box that the card names: the replica for `lost` and `kept`, the app for `writes-stop`.
- Each name has 16 characters, and each packet label has four letters or fewer. A row shows `p-1`, `posted`, `120.00 EUR` whole at scale 0.72 (as D3).

## Points that need the golden

The script follows the P1-36 spec. The wiring task checks each point against the model and its goldens, and changes the lesson to the model where they differ.

| #   | Point             | This draft                                                                                                                                                                                                      | Where                         |
| --- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 1   | Model, variants   | `replication`; `variant` = `asynchronous` or `synchronous`                                                                                                                                                      | `lesson.toml`                 |
| 2   | Actors            | `app`, `payments`, `primary`, `replica`. The two databases have kind `store` in each run (ST-6)                                                                                                                 | `lesson.toml`, this page      |
| 3   | Order of messages | Asynchronous: `OK` and `PAID` before `COPY`. Synchronous: `COPY` and `ACK` before `OK`                                                                                                                          | `two-databases`, `waits`      |
| 4   | Ops               | `pay`, `paid`, `post`, `ok`, `copy`, `ack`: four letters or fewer, a reply never has the name of its command                                                                                                    | The glyph table               |
| 5   | The crash         | The primary commits `p-1`, replies, and then crashes before it sends the copy. The app has `PAID`. If `crash-after-commit` stops the reply, the app has no result, and the cards `crash` and `lost` must change | `crash`, `lost`, the stakes   |
| 6   | Packets at rest   | `waits` has 6 messages. If more than 4 rest in one step, the step needs a marker `confirmed` to divide it                                                                                                       | `waits`                       |
| 7   | The failover      | A marker `failover`. The replica takes the state `primary`. The run does not show how (that is G3)                                                                                                              | `lost`, `kept`                |
| 8   | Invariant         | Id and label: "Each paid posting stays after a failover". Violated in `async-crash` only, with 120.00 EUR                                                                                                       | `lost`, `lesson.toml`         |
| 9   | The lag           | "The replica was 1 posting late"                                                                                                                                                                                | `rpo`                         |
| 10  | Replica down      | Fault kind (`dependency-down` here). The primary has `p-1` and sends no reply. The timer of the service runs out, and the app has `unknown`                                                                     | `replica-down`, `writes-stop` |
| 11  | Latency           | 150 ms for a synchronous payment, 70 ms for an asynchronous one                                                                                                                                                 | `costs`                       |
| 12  | Rows              | `p-1`, `posted`, 120.00 EUR. 2 rows at most in each table                                                                                                                                                       | The tables                    |
| 13  | Markers           | `start`, `committed`, `failover`, `write-waits`                                                                                                                                                                 | `lesson.toml`                 |

## Requests to other tasks

- P1-36 slice 1: points 2 to 8, 10 and 13.
- P1-110.C1: the `[scene]` block of `lesson.toml` is the block of this page. Measure the rail from Payments service to the table with 2 packets at rest, and the tags of `COPY` at 0.72.
- `r1-actor-positions.md` gets a section "Lessons on the replication model" with the wiring, when the places are measured (RP-10, RP-12).

## Verification

Not done: the model is not on `main`, so no page is built. `sdc check` reads the two files with no problem. `sdc build` fails until the model is there.
