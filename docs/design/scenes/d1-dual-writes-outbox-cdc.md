# D1 Dual writes, the transactional outbox and CDC: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: slice D1, single view and compare view.

This page fixes where each actor of the D1 lesson sits, and what each step lights and moves. It also says how the scene reads in reduced motion and on a phone. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/d1-dual-writes-outbox-cdc/`](../../../lessons/d1-dual-writes-outbox-cdc/), in the same pull request: 21 steps and seven golden traces.
- The outbox model (P1-05, `crates/sim-models/src/outbox.rs` on `main`, `outbox::MARKERS`; [`docs/models/outbox.md`](../../models/outbox.md)).
- The design language: [`design-language.md`](../../design-language.md), [`kind-to-visual.md`](../../design-language/kind-to-visual.md) and [`tokens.md`](../../design-language/tokens.md).

The positions, the routes, the zone rules, the texts, the accessible names and the element counts on this page are the renderer's. The renderer of `main` at 4f97ea7, with the scene skin of P1-151, drew each step from the seven golden traces. See [Verification](#verification) for what was captured and what was not.

## The scene at a glance

```text
x:   0     168   200        376          616    792    968      1200
                                                             CUSTOMER
y 64   [ Mobile app ]
         |  ^                                          rule y = 120
                                                             SERVICES
y184   [ Payments service ]
y216       :                              [ Notifications ]
           :                                  ^  |
           :..................................:  |     rule y = 316
                                              v  v               DATA
y408                                      [ Message broker ]
y440 [ Wallet ledger ]                        ^  |
y584 [ Outbox ] ===========.                  |  v
y600                       '============> [ Relay ]
```

Seven nodes, eight rails, three trust zones, three columns:

- **The write path**, at x 168 and x 200: the app, the payments service, and its two tables in one database.
- **The event path**, at x 792: the relay, the broker above it and the consumer above the broker. Each hop of the fix goes up this column.
- **The shortcut**, a dashed rail from the payments service to the broker. Only the dual write uses it.

The lesson needs four pictures that a viewer understands without the card. Three are in single view. The third is in compare mode only: no step of single view plays its run.

| Picture                  | Where                                    | What the viewer sees                                                                                                                                   |
| ------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A posting with no event  | `commit-crash`, `event-lost`             | Two lines in Wallet ledger, the chip `CRASHED` on Payments service, and no packet on the dashed rail. The first row of the invariant strip has a cross |
| One commit, two rows     | `one-transaction`                        | The two ledger lines and one Outbox row come in together: `pending`, `SEQ` 1. The same `CRASHED` chip. Then a `ROW` leaves the Outbox                  |
| An event with no posting | Compare mode, the design `publish-first` | A `PUB` on the dashed rail, the `CRASHED` chip, an empty Wallet ledger, and a row in Notifications. The second row of the strip has a cross            |
| At least once            | `relay-crash`, `published-again`         | The Outbox row stays `pending` under a relay with the chip `CRASHED`. Then a `ROW` and a `PUB` with the stamp 2. Notifications changes to `2 messages` |

## Names

| Actor id        | Name on the node | What it shows                                   | Why this name                                                                                                                                                |
| --------------- | ---------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `app`           | Mobile app       | The customer's channel                          | The R1 name (RP-1)                                                                                                                                           |
| `payments`      | Payments service | The service that posts and publishes            | The R1 name (RP-1). The cards say "the service" and "the payments service"                                                                                   |
| `ledger`        | Wallet ledger    | The journal: `Dr` and `Cr` for each payment     | It shows `Dr` and `Cr` in each run that writes it, so it is a ledger (ST-12). See the note below                                                             |
| `outbox`        | Outbox           | The outbox table: one row for each event        | The name that the lesson teaches. The cards say "the outbox" and "an outbox row"                                                                             |
| `relay`         | Relay            | The process that reads the outbox and publishes | The cards say "the relay". In the fix it reads the database log (CDC). In `polling-relay-crash` it is a polling relay: the same node, with a lag of 1,000 ms |
| `broker`        | Message broker   | The broker that keeps and delivers events       | The name of its icon. The cards say "the broker"                                                                                                             |
| `notifications` | Notifications    | The consumer, and the messages that it sent     | The cards say "the notifications service". 13 characters (NEP-4)                                                                                             |

- Actor ids are the model's (ST-14). The row key is the model's event id, `evt-1`. The key tag shows its last four characters: `k:vt-1` (MON-4). No card writes the id.
- **Wallet ledger is empty in one run.** In `publish-first-crash` the posting rolls back, so the T-account has its header and no line. The empty ledger is the picture of that run. B2 does not name its store a ledger, because one of its designs writes no journal line (RP-14). Here each design writes journal lines, and one fault stops them.
- The cards use the words that the scene shows: the row status is `pending`, then `published`, and the cards say "pending" and "published". The table header is `SEQ`, and the cards say "sequence stamp 1" and then "stamp order".

## Layout on the 1200 by 675 grid

### Three columns, and why

The model has three pairs of edges and two single edges. A pair must join two nodes with one x or one y (ST-15, SDC092). A phone shows a window 520 px wide (RSP-5), and two boxes side by side are wider than that. So each pair is vertical.

- Mobile app stays at 168, 64 (RP-1). Payments service is under it, at 168, 184: the pair needs one x, and the Services rule stays at y 120 (RP-9). That is the API gateway's place. The R1 page records this as RP-30.
- The broker has two pairs: one with the relay and one with the consumer. Notifications is in Services, so it is above the broker. The relay is below the broker. So the broker and the relay are in Data: a broker keeps events, and the relay reads the database. Data is also the default zone of the kind `queue` in the player.
- The two tables of the payments service are one above the other, under their writer (ST-17). One phone window shows both. That is the picture of the fix: two writes, one commit.
- The event column is at x 792. A packet on a vertical rail has its tags in a row at its right. At scale 0.72 that row ends 287 scene px right of the rail. At x 792 the row ends at x 1087: inside the scene, and left of the zone labels at the right edge (NEP-19).
- The rail from the payments service to the broker goes down, then right, then down (NEP-18 rule 3). Its horizontal part is at y 332. Wallet ledger starts at y 368, under that part.

### Zones

| Zone     | Actors                                       | Band (ID-11)      | Zone rule at y | Label (ID-12)                         |
| -------- | -------------------------------------------- | ----------------- | -------------- | ------------------------------------- |
| Customer | Mobile app                                   | first: no fill    | none           | `CUSTOMER`, right edge at x 1188      |
| Services | Payments service, Notifications              | second: band fill | 120 (RP-9)     | `SERVICES`, baseline 18 px under rule |
| Data     | Message broker, Relay, Wallet ledger, Outbox | third: no fill    | 316            | `DATA`, as above                      |

- No rule moves between runs. The Services rule is 32 px above Payments service. The Data rule is 32 px above the broker, which has the same box in each run.
- The lowest box is the Outbox, which ends at y 644, under 651 (ST-8).
- The Edge zone and the External parties zone are not drawn (RP-4, ID-9).

### Actors

| Actor id        | Name             | Icon               | Zone     | Kind (from the trace)        | Centre x, y | Box: x range, y range  |
| --------------- | ---------------- | ------------------ | -------- | ---------------------------- | ----------- | ---------------------- |
| `app`           | Mobile app       | `mobile-app`       | customer | `client`: node               | 168, 64     | 32 to 304, 32 to 96    |
| `payments`      | Payments service | `payments-service` | services | `service`: node              | 168, 184    | 32 to 304, 152 to 216  |
| `notifications` | Notifications    | `worker`           | services | `service` with rows: 1 row   | 792, 216    | 616 to 968, 156 to 276 |
| `broker`        | Message broker   | `message-broker`   | data     | `queue`: a table, no row     | 792, 408    | 616 to 968, 348 to 468 |
| `relay`         | Relay            | `worker`           | data     | `service`: node              | 792, 600    | 656 to 928, 568 to 632 |
| `ledger`        | Wallet ledger    | `ledger`           | data     | `ledger`: T-account, 2 lines | 200, 440    | 24 to 376, 368 to 512  |
| `outbox`        | Outbox           | `database`         | data     | `store`: 1 row               | 200, 584    | 24 to 376, 524 to 644  |

Boxes that differ between runs:

| Run                   | Difference                                                                           |
| --------------------- | ------------------------------------------------------------------------------------ |
| `dual-write-crash`    | Notifications gets no row, so it is a node: x 656 to 928, y 184 to 248               |
| `publish-first-crash` | Wallet ledger has no line: its box is 120 px high, y 380 to 500                      |
| Each dual-write run   | The Outbox has no row: it shows its header only, in the same box                     |
| Each run              | The broker has no row: it shows the header `KEY` only ([Known gaps](#known-gaps), 1) |

Checks:

- Each centre is on the 8 px grid, and each box keeps 24 px from the scene's edges (ST-4). The first box starts at y 32 (ST-9).
- Zone spacing (ID-10): 56 px between the app and the payments service. 72 px between Notifications and the broker.
- Wallet ledger and the Outbox are 12 px apart: two tables of one database.
- `sdc check` accepts the block: SDC090 to SDC095 report nothing in any of the seven runs. The lint reads the broker as a node of 272 by 64 px, and the player draws a table of 352 by 120 px ([Requests](#requests-to-other-tasks), item 2). The layout is clear of both forms: the lint bends the dashed rail at y 360, which is 8 px above Wallet ledger.

### Edges

| Order | Edge id                   | Style         | Route (scene px)                                        | Length | Carries   | Latency                                  | Travel time (MOT-2)        |
| ----- | ------------------------- | ------------- | ------------------------------------------------------- | ------ | --------- | ---------------------------------------- | -------------------------- |
| 1     | `app-to-payments`         | `sync`        | x 160, y 96 to 152                                      | 56     | `pay`     | 20 ms                                    | 360 ms                     |
| 2     | `payments-to-app`         | `sync`        | x 176, y 152 to 96                                      | 56     | `paid`    | 20 ms                                    | 360 ms                     |
| 3     | `payments-to-broker`      | `async`       | x 168 from y 216 to 332; y 332 to x 792; x 792 to y 348 | 756    | `publish` | 20 ms                                    | 360 ms                     |
| 4     | `outbox-to-relay`         | `replication` | y 584 from x 376 to 512; x 512 to y 600; y 600 to x 656 | 296    | `row`     | 40 ms; 1,000 ms in `polling-relay-crash` | 400 ms; 900 ms in that run |
| 5     | `relay-to-broker`         | `sync`        | x 784, y 568 to 468                                     | 100    | `publish` | 20 ms                                    | 360 ms                     |
| 6     | `broker-to-relay`         | `sync`        | x 800, y 468 to 568                                     | 100    | `acked`   | 20 ms                                    | 360 ms                     |
| 7     | `broker-to-notifications` | `async`       | x 784, y 348 to 276                                     | 72     | `event`   | 20 ms                                    | 360 ms                     |
| 8     | `notifications-to-broker` | `async`       | x 800, y 276 to 348                                     | 72     | `acked`   | 20 ms                                    | 360 ms                     |

- **Styles.** A solid line for a request and its reply: the app with the service, and the relay with the broker. A dashed line for an event that nobody waits for. A double line for the relay's read of the outbox: it follows committed rows, as replication does (NEP-16).
- **Pairs.** The first edge of each pair is shifted left (ST-16). In each pair of the event column the edge that goes up is first. So each packet with two tags is on the left line, and its tag row has the most room.
- **The dashed rail crosses one line.** Its last part meets the broker's top port between the two lines of the pair above. It crosses the line at x 784, 16 px above the broker. Both lines are drawn straight through (NEP-21). Step 2 lights both: the `PUB` on the dashed rail, then the `EVE` on the line that it crosses. The run `publish-first-crash` does the same in compare mode.
- **The rail to the relay has one step of 16 px.** The Outbox cannot be lower than y 584, and the relay is at y 600, so that the pair above it is 100 px long. A pair of 84 px puts a tag on the relay's chip at scale 0.72 ([Verification](#verification)).
- **Latency badge.** P1-148 has not merged, so no frame has a badge. Rails 5 to 8 are 100 px and 72 px long; the wiring task must check that a badge fits beside a packet with tags (NEP-34).
- The path of the fix is edges 4, 5 and 7: right along the bottom, then up the event column.

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element         | Where in D1                                                                                                                                        | Rule                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Packet labels   | `PAY`, `PAID`, `PUB` (`publish`), `ROW`, `ACK` (`acked`), `EVE` (`event`). Six ops, six labels: no clash (SDC095)                                  | NEP-24, NEP-25        |
| Packet shapes   | `PAID` and the relay's `ACK` are notched pills: they answer a request on a `sync` rail. The second `PUB` of the relay is also notched: a known gap | NEP-26, K-15          |
| Amount tag      | `120.00 EUR` on `PAY`, `PAID`, `PUB`, `ROW` and `EVE`                                                                                              | MON-1                 |
| Key tag         | `k:vt-1` on `PUB`, `ROW`, `EVE` and `ACK`, and in the KEY cell of the Outbox and of Notifications. One key, one pattern                            | MON-4, K-7            |
| Attempt stamp   | The number 2 beside the second `ROW` and the second `PUB`. The second `EVE` has no stamp: the broker sends each copy as attempt 1                  | MON-9                 |
| Sequence stamp  | The text `1` in the column `SEQ` of the Outbox. See the section after this table                                                                   | K-7, MON-9            |
| Tables          | Outbox: KEY, STATUS, SEQ. Notifications: KEY, SENT. Broker: KEY, no row                                                                            | K-7                   |
| T-account       | Wallet ledger: `wallet a` in `Dr`, `wallet b` in `Cr`, 120.00 EUR each                                                                             | K-9, MON-15           |
| Touched rows    | A row or a line that the step changed takes the mark fill and a glyph in its gutter, for that step                                                 | NEP-15, NEP-15a       |
| Chips           | Mobile app: `WAITING`, `DONE`. Payments service and Relay: `CRASHED`, with the fault form. Relay after the restart: `UP`, ink with no role         | NEP-6, NEP-7a, K-10   |
| Row status      | `pending` selects Waiting. `published` selects no role: ink text                                                                                   | K-10                  |
| Dropped packet  | In `publish-lost` the `PUB` stops at the midpoint of its rail in the failed form                                                                   | K-3, MOT-17           |
| Invariant strip | Two rows. Each expects 0, so no row has a gauge                                                                                                    | INV-3, INV-11, INV-12 |

### How the sequence stamp and the checkpoint show today

- **The sequence stamp is plain text.** The model writes `seq` on each outbox row as a text field. The table shows it in the third column, under `SEQ`, in the data type role: `1`. No player code draws a row field as the pill of MON-9. The number is also in the row's accessible name. The plan asks for a stamp on outbox rows (P1-17), so the pill is a request: issue #305. The scene is correct with the text.
- **The checkpoint is the row status.** The model has no checkpoint object. The STATUS cell changes from `pending` to `published` when the relay writes its checkpoint. A `pending` row is a row after the checkpoint.
- **Each run has one row.** So the column shows one number, and no step shows two rows in stamp order. A run with two payments needs a ledger of four lines and an outbox of two rows; the two tables then do not fit one above the other ([Requests](#requests-to-other-tasks), item 6).

## Designs and runs

| Scenario              | Played by                  | Design, fault                                                                         | Markers, in trace order                                                                                                              |
| --------------------- | -------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `dual-write-good`     | stakes, naive              | dual write, ledger first, no fault                                                    | `start`, `posted`, `published`, `done`, `notified`                                                                                   |
| `dual-write-crash`    | break                      | dual write, ledger first; the service crashes after its commit                        | `start`, `posted`, `service-crashed`                                                                                                 |
| `outbox-crash`        | fix, when-not, decide      | outbox, a relay that reads the log; the same crash                                    | `start`, `posted`, `service-crashed`, `row-read`, `published`, `checkpointed`, `notified`                                            |
| `polling-relay-crash` | alternatives               | outbox, a polling relay: `relay-lag` 1,000 ms, `retry-after` 5,000 ms; the same crash | As `outbox-crash`                                                                                                                    |
| `publish-first-crash` | no step: compare mode only | dual write, event first; the service crashes before its commit                        | `start`, `published`, `service-crashed`, `phantom-notified`                                                                          |
| `outbox-relay-crash`  | trade-offs                 | outbox; the relay crashes before its checkpoint and restarts                          | `start`, `posted`, `row-read`, `done`, `published`, `relay-crashed`, `notified`, `republished`, `checkpointed`, `duplicate-notified` |
| `outbox-publish-lost` | compliance                 | outbox; the broker does not get the first publish                                     | `start`, `posted`, `row-read`, `done`, `published`, `publish-lost`, `republished`, `checkpointed`, `notified`                        |

- Each run has one payment of 120.00 EUR and the seed 42. Each actor is in each run, at the same centre (CMP-4).
- The two breaks need two faults. A crash after the commit loses the event of the ledger-first order. A crash before the commit makes the phantom of the event-first order. So `publish-first-crash` does not have the fault of the story. The card `publish-first` says its result over a still of the break.
- **The polling run has the events of the fix.** Only the times differ: the relay gets the row at 1,020 ms, not at 60 ms, and Notifications gets its row at 1,060 ms, not at 100 ms. So the `ROW` travels for 900 ms, the most that MOT-2 gives, and not for 400 ms. No end frame differs from the fix. The card gives the two times. A latency badge (P1-148) can show 1,000 ms on the rail ([Requests](#requests-to-other-tasks), item 8).
- A relay that stays down has no run here. The model shows it with two payments (`docs/models/outbox.md`): the second row stays `pending` to the end, and the event is late, not lost. The card `costs` says so in words. No card says that an event of a pending row was delivered.

## Complexity counts

| Budget                      | Limit | D1, single view                                  | How measured                                                                                                                                                                                     |
| --------------------------- | ----- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nodes                       | 9     | 7                                                | Count                                                                                                                                                                                            |
| Edges                       | 12    | 8                                                | Count                                                                                                                                                                                            |
| SVG elements, still frame   | 400   | 117 to 166 in full motion; 118 to 234 in reduced | The renderer of `main`: the end frame of each step, both motion modes, scale 1 and 0.72. The two scales give the same counts                                                                     |
| SVG elements, by allowance  | 400   | 314 at most                                      | An estimate by PERF-2: 3 nodes at 12, 4 tables at 91 in all, 4 lit rails at 12 and 4 at 6, 4 packets at 12, 3 zones at 3, 4 latency badges at 3, 6 order badges at 3, 28 definitions             |
| Elements animating at once  | 12    | 9 at most, on each arrival                       | An estimate: the slip, the rail fill, one flow-dash group, the ring, the node bump, the camera, the card, the band and one row fill (MOT-16 to MOT-19)                                           |
| Packets visible, travelling | 4, 2  | 4 at rest in reduced motion; 1 travelling        | The traces: `alt-polling`, `relay-crash` and `published-again` have six messages each, and `publish-lost` has five; the four latest stay (NEP-32). No two messages are in one `concurrent` group |
| State colours lit at once   | 3     | 3 at most                                        | The [per-step table](#per-step-table), and the role classes of each end frame                                                                                                                    |
| Distinct keys               | 4     | 1                                                | Count: `evt-1`                                                                                                                                                                                   |

- Compare mode draws two scenes. The limit of 400 applies to each scene (CMP-10), and each scene is under it.
- The limit of MOT-13 applies to the page in compare mode: two arrivals in one frame are 18. The wiring task must measure this.
- The wiring task must measure the counts again after P1-148 and P1-147 (ST-39).

## Per-step table

How to read it:

- **Events.** A step holds the events from its marker up to the next step's marker in the same run (the `partition` rule of `packages/player/src/scheduler/timeline.ts`). The first step of each run opens at the run's first event (ST-27). A step whose marker is already used holds no events: it is a still (ST-29). The event numbers are the `seq` values of the golden traces.
- **Focal element.** The change that the card names. Everything that the step did not change is dimmed (PAL-11).
- **State colours.** The state colours on lit elements at the end of the step, from the frames.
- **Invariant strip.** The rows "Every committed posting has an event" (P) and "No event without a committed posting" (E). "Both hold" means that each row has a tick and the value 0.

| #   | Step                   | Part, scenario                      | Marker, events            | Shows                                                                                                                                                                                                                                                                                                                                              | Focal element                                                       | Motion token                                                                    | State colours                | Invariant strip                   |
| --- | ---------------------- | ----------------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------- | --------------------------------- |
| 1   | `stakes`               | stakes, `dual-write-good`           | `start`, 0 to 4           | Mobile app takes `WAITING`. A `PAY` with 120.00 EUR goes down to Payments service                                                                                                                                                                                                                                                                  | The `PAY`                                                           | 360 ms travel, `--ls-ease-travel`                                               | In-flight, Waiting           | Both hold                         |
| 2   | `dual-write`           | naive, `dual-write-good`            | `posted`, 5 to 16         | Two lines come into Wallet ledger, `Dr` then `Cr`. A `PUB` goes along the dashed rail to the broker. A `PAID` goes up, and Mobile app takes `DONE`. An `EVE` goes up to Notifications. A row comes into Notifications: `1 messages`. An `ACK` goes down to the broker                                                                              | The two ledger lines, then the `PUB`, then the row of Notifications | Lines and row: `--ls-motion-quick`, one at a time (MON-15). 360 ms travel       | In-flight, Committed         | Both hold                         |
| 3   | `commit-crash`         | break, `dual-write-crash`           | `start`, 0 to 7           | The run starts again. The `PAY`, then the two ledger lines. Payments service takes `CRASHED`. No packet leaves on the dashed rail                                                                                                                                                                                                                  | The `CRASHED` chip                                                  | 360 ms travel; chip `--ls-motion-instant`                                       | In-flight, Waiting, Failed   | Both hold                         |
| 4   | `event-lost`           | break, `dual-write-crash`           | `service-crashed`, 8 to 9 | Nothing moves in the scene. Row P of the strip changes to a cross                                                                                                                                                                                                                                                                                  | Row P of the strip                                                  | `--ls-motion-instant`                                                           | none lit                     | P: violated, 1 against 0. E holds |
| 5   | `publish-first`        | break, `dual-write-crash`           | `service-crashed`, none   | Still: the last frame of step 4. The frame shows the first order of the two writes: a posting and no event. The card says the result of the other order                                                                                                                                                                                            | The card                                                            | none                                                                            | none lit                     | As step 4                         |
| 6   | `one-transaction`      | fix, `outbox-crash`                 | `start`, 0 to 9           | The run starts again. The `PAY`. Then the two ledger lines and one Outbox row, in one `concurrent` group: the key tag, `pending`, `1`. Payments service takes `CRASHED`                                                                                                                                                                            | The Outbox row                                                      | Lines and row: `--ls-motion-quick`; chip `--ls-motion-instant`                  | In-flight, Waiting, Failed   | Both hold                         |
| 7   | `relay-reads`          | fix, `outbox-crash`                 | `row-read`, 10 to 11      | A `ROW` with the amount and the key goes from the Outbox to the Relay                                                                                                                                                                                                                                                                              | The `ROW`                                                           | 400 ms travel                                                                   | In-flight                    | (Both hold)                       |
| 8   | `relay-publishes`      | fix, `outbox-crash`                 | `published`, 12 to 18     | A `PUB` goes up to the broker. An `ACK` comes down to the Relay, and an `EVE` goes up to Notifications. The STATUS cell changes to `published`                                                                                                                                                                                                     | The STATUS cell                                                     | 360 ms travel; cell `--ls-motion-quick`, `--ls-ease-fade`                       | In-flight                    | (Both hold)                       |
| 9   | `notified`             | fix, `outbox-crash`                 | `notified`, 19 to 21      | A row comes into Notifications: `1 messages`. An `ACK` goes down to the broker. Mobile app still shows `WAITING`                                                                                                                                                                                                                                   | The row of Notifications                                            | Row: `--ls-motion-quick`. 360 ms travel                                         | In-flight                    | Both hold                         |
| 10  | `alt-polling`          | alternatives, `polling-relay-crash` | `start`, 0 to 21          | A new run, with the events of steps 6 to 9. The `PAY`, the ledger lines and the Outbox row. Payments service takes `CRASHED`. A `ROW` goes to the Relay in 900 ms, not 400 ms. A `PUB` goes up, an `ACK` comes down and an `EVE` goes up. The STATUS cell changes to `published`. A row comes into Notifications: `1 messages`. An `ACK` goes down | The `ROW` on the rail to the Relay                                  | 900 ms travel for the `ROW`; 360 ms for each other packet                       | In-flight, Waiting, Failed   | Both hold                         |
| 11  | `relay-crash`          | trade-offs, `outbox-relay-crash`    | `start`, 0 to 20          | A new run. The `PAY`, the ledger lines and the Outbox row. A `ROW` goes to the Relay. A `PAID` goes up, and Mobile app takes `DONE`. A `PUB` goes up. An `ACK` comes down and an `EVE` goes up. The Relay takes `CRASHED`. The `EVE` arrives. The row shows `pending`                                                                              | The Relay's `CRASHED` chip and the row                              | 360 ms and 400 ms travel; chip `--ls-motion-instant`                            | In-flight, Committed, Failed | Both hold                         |
| 12  | `published-again`      | trade-offs, `outbox-relay-crash`    | `notified`, 21 to 36      | A row comes into Notifications: `1 messages`. An `ACK` goes down. The Relay takes `UP`. A `ROW` with the stamp 2 goes to the Relay. A `PUB` with the stamp 2 goes up. An `ACK` comes down and an `EVE` with no stamp goes up. The STATUS cell changes to `published`. The cell of Notifications changes to `2 messages`. An `ACK` goes down        | The `ROW` with the stamp 2, then the cell `2 messages`              | 400 ms and 360 ms travel; chip `--ls-motion-instant`; cells `--ls-motion-quick` | In-flight                    | Both hold                         |
| 13  | `costs`                | trade-offs, `outbox-relay-crash`    | `notified`, none          | Still: the last frame of step 12                                                                                                                                                                                                                                                                                                                   | The card                                                            | none                                                                            | none lit                     | As step 12                        |
| 14  | `when-not`             | when-not, `outbox-crash`            | `notified`, none          | Still: the last frame of step 9. Payments service `CRASHED`, the row `published`, Notifications `1 messages`                                                                                                                                                                                                                                       | The card                                                            | none                                                                            | none lit                     | Both hold                         |
| 15  | `publish-lost`         | compliance, `outbox-publish-lost`   | `start`, 0 to 17          | A new run. The `PAY`, the ledger lines and the Outbox row. A `ROW` goes to the Relay. A `PAID` goes up, and Mobile app takes `DONE`. A `PUB` leaves the Relay and stops at the midpoint, in the failed form. No `ACK` comes. Then a `ROW` with the stamp 2 goes over                                                                               | The stopped `PUB`, then the `pending` row                           | Stop: `--ls-ease-stop`. 400 ms travel                                           | In-flight, Committed, Failed | Both hold                         |
| 16  | `late-not-lost`        | compliance, `outbox-publish-lost`   | `republished`, 18 to 27   | A `PUB` with the stamp 2 goes up. An `ACK` comes down and an `EVE` goes up. The STATUS cell changes to `published`. A row comes into Notifications: `1 messages`. An `ACK` goes down                                                                                                                                                               | The STATUS cell                                                     | 360 ms travel; cell `--ls-motion-quick`                                         | In-flight                    | Both hold                         |
| 17  | `audit`                | compliance, `outbox-publish-lost`   | `republished`, none       | Still: the last frame of step 16                                                                                                                                                                                                                                                                                                                   | The card                                                            | none                                                                            | none lit                     | As step 16                        |
| 18  | `decide-lost-notices`  | decide, `outbox-crash`              | `notified`, none          | Still, as step 14                                                                                                                                                                                                                                                                                                                                  | The card                                                            | none                                                                            | none lit                     | As step 14                        |
| 19  | `decide-same-database` | decide, `outbox-crash`              | `notified`, none          | Still, as step 14                                                                                                                                                                                                                                                                                                                                  | The card                                                            | none                                                                            | none lit                     | As step 14                        |
| 20  | `decide-relay-down`    | decide, `outbox-crash`              | `notified`, none          | Still, as step 14                                                                                                                                                                                                                                                                                                                                  | The card                                                            | none                                                                            | none lit                     | As step 14                        |
| 21  | `decide-two-messages`  | decide, `outbox-crash`              | `notified`, none          | Still, as step 14                                                                                                                                                                                                                                                                                                                                  | The card                                                            | none                                                                            | none lit                     | As step 14                        |

Notes on the table:

- **The three predict questions.** Steps 3, 6 and 11 each end before the trace shows the answer. Step 3 ends with the crash and a strip that holds; step 4 shows the cross. Step 6 ends with the crash and a `pending` row; steps 7 and 8 show the relay. Step 11 ends with the Relay `CRASHED` and a `pending` row; step 12 shows the second `ROW` and the second `PUB`.
- **The crash is in the first step of each crash run.** The model puts the `crashed` state one event before the marker `service-crashed`. So the chip `CRASHED` is in steps 3 and 6, and each of those cards ends with the crash.
- **Step 8 holds the checkpoint.** The marker `checkpointed` is event 17, in the middle of the delivery. A step on it ends with the `EVE` at a midpoint. So step 8 holds the publish, the acknowledgement and the checkpoint, and step 9 opens on `notified`.
- **Each playing step ends with no packet on a rail.** Each of the playing steps that send a message ends after the last `receive` of that message, so no packet rests at a midpoint at a step end (MOT-15). The one packet that stops at a midpoint is the lost `PUB` of step 15.
- **Steps 10, 11 and 15 play a run from its first event.** Each has more than six state-diff lines (ST-31). The wiring task must check that the focal lines are among the lines shown.
- **Colour.** `PUB`, `ROW`, `EVE` and `ACK` are all In-flight while they travel (K-12). They differ by their label, their rail and their tags, never by colour alone.
- **Step 5 is a still of a different order.** The card `publish-first` says what the event-first order breaks. Its frame is the end of the break: the ledger-first order, with a posting and no event. The card says "the other order" and "if", so it does not describe the frame. The run of that order is in compare mode.
- **Two steps hold two exchanges.** Step 2 holds the dual write and the message of the consumer. Step 12 holds the first message, the restart and the second publish. Each was two steps. No event left a step.
- **The stills of parts 7 and 9 show a crashed service.** The last frame of the fix has `CRASHED` on Payments service and `WAITING` on Mobile app. The card of step 9 says that the app still has no reply.

### Rebinding requests

The script's bindings are kept. No step needs a new marker to be wired.

| Step                              | Marker today | Asked for                                     | Why                                                                                         |
| --------------------------------- | ------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `commit-crash`, `one-transaction` | `start`      | A marker on the `crashed` state, not after it | The crash can then open its own step, and the commit and the crash are two steps            |
| `published-again`                 | `notified`   | A marker on the relay's change to `up`        | The step then opens with the restart. Today it opens with the first message of the consumer |
| `relay-publishes`                 | `published`  | No change                                     | A step on `checkpointed` ends with one packet at a midpoint                                 |

## Reduced motion

In reduced motion nothing changes position, and no animation is longer than 120 ms (A11Y-2). Each step ends on the same frame as in full motion, with order badges, lit rails and the step's packets at rest. The camera does not move by itself at 864 px and wider (CAM-10).

| Step                          | Order badges (A11Y-3)                                                                                                                            | Still frame                                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stakes`                      | 1 `app-to-payments`                                                                                                                              | The `PAY` at rest above Payments service. `WAITING`                                                                                                                                                             |
| `dual-write`                  | 1 `payments-to-broker`; 2 `payments-to-app`; 3 `broker-to-notifications`; 4 `notifications-to-broker`                                            | Four packets at rest: the `PUB` at the end of the dashed rail, left of the broker's top port; the `PAID` under the app; the `EVE` under Notifications; the `ACK` above the broker. `DONE`. The row `1 messages` |
| `commit-crash`                | 1 `app-to-payments`                                                                                                                              | The `PAY` at rest. Two ledger lines. `CRASHED`. The dashed rail is not lit                                                                                                                                      |
| `event-lost`, `publish-first` | none                                                                                                                                             | As `commit-crash`, with nothing lit. The cross in row P                                                                                                                                                         |
| `one-transaction`             | 1 `app-to-payments`                                                                                                                              | The `PAY` at rest. Two ledger lines and the row `pending`, `1`. `CRASHED`                                                                                                                                       |
| `relay-reads`                 | 1 `outbox-to-relay`                                                                                                                              | The `ROW` at rest left of the Relay, with its two tags under it                                                                                                                                                 |
| `relay-publishes`             | 1 `relay-to-broker`; 2 `broker-to-relay`; 3 `broker-to-notifications`                                                                            | The `PUB` under the broker, the `ACK` above the Relay, the `EVE` under Notifications. The row `published`                                                                                                       |
| `notified`                    | 1 `notifications-to-broker`                                                                                                                      | The `ACK` above the broker. The row `1 messages`                                                                                                                                                                |
| `alt-polling`                 | 1 to 6: `app-to-payments`, `outbox-to-relay`, `relay-to-broker`, `broker-to-relay`, `broker-to-notifications`, `notifications-to-broker`         | `PUB`, `ACK`, `EVE` and `ACK` at rest; the `PAY` and the `ROW` are not kept (NEP-32). `CRASHED` on Payments service. The row `published`. The row `1 messages`                                                  |
| `relay-crash`                 | 1 to 6: `app-to-payments`, `outbox-to-relay`, `payments-to-app`, `relay-to-broker`, `broker-to-relay`, `broker-to-notifications`                 | `PAID`, `PUB`, `ACK` and `EVE` at rest; the `PAY` and the `ROW` are not kept (NEP-32). `CRASHED` on the Relay. The row `pending`                                                                                |
| `published-again`             | 1 to 6: `notifications-to-broker`, `outbox-to-relay`, `relay-to-broker`, `broker-to-relay`, `broker-to-notifications`, `notifications-to-broker` | The `ROW` and the `PUB` with the stamp 2, the `EVE` and the last `ACK` at rest. The first `ACK` and the Relay's `ACK` are not kept. `UP` on the Relay. The row `published`. The cell `2 messages`               |
| `publish-lost`                | 1 to 5: `app-to-payments`, `outbox-to-relay`, `payments-to-app`, `relay-to-broker`, `outbox-to-relay`                                            | The `PUB` at the midpoint in the failed form. Two `ROW` at rest, the second with the stamp 2. The `PAID`. The row `pending`                                                                                     |
| `late-not-lost`               | 1 `relay-to-broker`; 2 `broker-to-relay`; 3 `broker-to-notifications`; 4 `notifications-to-broker`                                               | `PUB` with the stamp 2, `ACK`, `EVE`, `ACK`. The row `published`. The row `1 messages`                                                                                                                          |
| The stills                    | none                                                                                                                                             | The run's last frame, with nothing lit                                                                                                                                                                          |

- The order badges keep the order of each exchange: a publish has the number before its acknowledgement.
- An attempt stamp and an order badge are both a number in a ring. Beside the second `PUB` the frame shows the two numbers: the order badge at the Relay end of the rail, and the stamp 2 at the packet.
- Nothing that the lesson teaches needs motion (A11Y-5): each result is a table cell, a chip or a row of the strip.

### Known gaps

1. **The broker is an empty table.** The player draws an actor of the kind `queue` as a table, and the model gives the broker no row. So the broker shows the header `KEY` and no row in each run. The Outbox shows the same in the runs of the dual write. Notifications is a node in `dual-write-crash` and a table in the five other runs, so the two sides of the default compare pair differ in that box (CMP-4). This is the renderer's rule and not a design choice (ST-34). The issues are #306 and #303.
2. **The relay's second `PUB` is a notched pill.** The Relay has an acknowledgement from the broker when it publishes again, so the reducer reads its next message as a reply (K-15, K-17). The label `PUB`, the direction and the stamp 2 still show a publish. The issue is #301.
3. **The sequence stamp is text, and a count of 1 reads `1 messages`.** See [How the sequence stamp and the checkpoint show today](#how-the-sequence-stamp-and-the-checkpoint-show-today). The issue of the stamp is #305, and the issue of the text `1 messages` is #310.
4. **Two packets at rest on the 72 px pair, at scale 0.72.** In `dual-write`, `alt-polling` and `published-again` the `EVE` and the `ACK` rest between Notifications and the broker. At scale 0.72 the pair is 52 device px long, and the `EVE` covers about 6 px of the lower edge of Notifications. No text is covered. The cause is the one of #216 and #300: a short rail cannot hold two packets at rest (A11Y-33). The column has no room for a longer pair: see [Verification](#verification).
5. **The cell `1 messages` or `2 messages` is cut at scale 0.72.** The cell reads `1 messag…` or `2 messag…` (NEP-13). The number, which is what the step teaches, is not cut. The full value is in the row's accessible name.
6. **The key tag of a `ROW` at rest is cut at scale 0.72.** In reduced motion the `ROW` rests left of the Relay with its two tags under it. At scale 0.72 the lower tag, the key tag, passes the lower edge of the scene at y 675. The frames show this in `relay-reads`, `published-again` and `publish-lost`. The amount tag and the label are whole. The earlier revision of this page did not record it. The cause is the one of item 4: the renderer puts the tags of a packet on a horizontal rail under it, and the Relay is 43 px above the edge.

### Reading order and accessible names

The scene group holds the nodes in the order of the `[scene]` block (A11Y-11): Mobile app; Payments service; Notifications; Message broker; Relay; Wallet ledger; Outbox. That order follows the dual write: the service, then the consumer. The wiring task must check it against the order that the renderer writes, which puts tables before the broker.

| Element          | State taught             | Accessible name, as the renderer builds it today |
| ---------------- | ------------------------ | ------------------------------------------------ |
| Mobile app       | waiting (`commit-crash`) | Mobile app, Customer zone, state: waiting        |
| Payments service | crashed (`commit-crash`) | Payments service, Services zone, state: crashed  |
| Notifications    | none                     | Notifications, worker, Services zone             |
| Message broker   | none                     | Message broker, Data zone                        |
| Relay            | up (`published-again`)   | Relay, worker, Data zone, state: up              |
| Wallet ledger    | the journal              | Wallet ledger, ledger, Data zone                 |
| A ledger line    | `dual-write`             | debit 120.00 EUR to wallet-a, entry e1           |
| Outbox           | the table                | Outbox, database, Data zone                      |
| The Outbox row   | `one-transaction`        | evt-1, seq 1, status pending                     |
| The Outbox row   | `relay-publishes`        | evt-1, seq 1, status published                   |
| The message row  | `published-again`        | evt-1, sent 2 messages                           |

## Phone and narrow screens

### Camera focus for each step

Narrower than 864 px the camera shows a window of 520 by 442 scene px at 375 px (RSP-5). D1 needs five windows. The letters L to O are free for the E1 scene.

| Window | Top-left | Shows                                                                                                |
| ------ | -------- | ---------------------------------------------------------------------------------------------------- |
| P      | 0, 0     | Mobile app, Payments service, and the first part of the dashed rail                                  |
| Q      | 0, 136   | Payments service with its chip, all of Wallet ledger, and the header of the Outbox                   |
| R      | 0, 224   | All of Wallet ledger and all of the Outbox, and the first 144 px of the rail to the Relay            |
| S      | 584, 140 | Notifications, the broker, the pair between them with each tag row, and the end of the dashed rail   |
| T      | 584, 224 | The broker, the Relay, the pair between them with each tag row, and the end of the rail to the Relay |

| Step              | Focal region (RSP-5)                               | Window at the end | Move in the step (CAM-14)                                                            | At 864 px and wider (CAM-5) |
| ----------------- | -------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------ | --------------------------- |
| `stakes`          | Mobile app to Payments service                     | P                 | none                                                                                 | The whole scene             |
| `dual-write`      | Wallet ledger, the dashed rail, then Notifications | S                 | Q for the lines; then a pan from P to S with the `PUB` (RSP-6); P for `PAID`; then S | The whole scene             |
| `commit-crash`    | Payments service and Wallet ledger                 | Q                 | P for the `PAY`, then P to Q                                                         | The whole scene             |
| `event-lost`      | none: the strip changes                            | Q                 | none                                                                                 | The whole scene             |
| `one-transaction` | Wallet ledger and the Outbox                       | R                 | P for the `PAY`, then P to R                                                         | The whole scene             |
| `relay-reads`     | The Outbox to the Relay                            | T                 | A pan from R to T with the `ROW` (RSP-6): the two windows have one top               | The whole scene             |
| `relay-publishes` | The Relay to the broker, then Notifications        | S                 | T for the `PUB` and the `ACK`; R for the cell; then S for the `EVE`                  | The whole scene             |
| `notified`        | Notifications                                      | S                 | none                                                                                 | The whole scene             |
| `alt-polling`     | The Outbox to the Relay, then Notifications        | S                 | P, R, a pan from R to T with the `ROW` (RSP-6), T, R for the cell, then S            | The whole scene             |
| `relay-crash`     | The Relay                                          | T                 | P, R, a pan from R to T, then T                                                      | The whole scene             |
| `published-again` | The Outbox to the Relay, then Notifications        | S                 | S for the row; a pan from R to T with the `ROW`; T; then S                           | The whole scene             |
| `publish-lost`    | The Relay to the broker                            | T                 | P, R, a pan from R to T, then T                                                      | The whole scene             |
| `late-not-lost`   | The Relay to the broker, then Notifications        | S                 | T, R for the cell, then S                                                            | The whole scene             |
| The stills        | none (RSP-7)                                       | The window before | none                                                                                 | The whole scene             |

- **One column, one window.** Each hop of the fix after the read is inside window S or window T, with its packets and their tags. Windows S and T have the same x, so the camera moves only up and down in the event column.
- **Two pans.** The rail from the Outbox to the Relay and the dashed rail are longer than a window. Each has its source and its target in two windows, and the camera goes with the packet (RSP-6). In reduced motion the window shows the target, with the label "from Outbox" or "from Payments service".
- **Window R is the picture of the fix.** The two ledger lines and the Outbox row are in one window when they come in. The chip `CRASHED` of step 6 is above that window: the card says that the service crashes. The window has its top at y 224, so it ends at y 666, 22 px under the Outbox.
- **Many moves in a step.** Steps 2, 8, 10, 11, 12, 15 and 16 have hops in two columns, so the camera moves three to six times in one step. Step 10 has the most: six. The task of the camera (P1-147) must check that each move ends before the next hop starts ([Requests](#requests-to-other-tasks), item 5).
- At 864 px and wider the lit elements of most steps are in two columns, so the camera shows the whole scene (CAM-5). The camera computes its own level.
- The invariant strip is above the viewport, in the stage card (LSN-3). The predict question and the app pane are outside the viewport (CAM-13).

### Today

Until P1-147 merges, the renderer does not go below scale 0.72, and a narrow host scrolls the scene sideways. At 375 px the learner sees x 0 to 520: the write path. The event column is one scroll to the right.

### 768 to 1199 px

The camera crops the scene below a viewport of 864 px (RSP-2). The window is larger than at 375 px and starts at the same top-left corner. From a window width of 1104 scene px, one window holds both columns.

## Compare mode

| Pair                        | Where                                               | What the two sides show at the end of the run                                                                                                                                                                              |
| --------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Naive design, fixed design  | The default pair, outside part 5                    | Both: two ledger lines, `CRASHED` on Payments service, `WAITING` on the app. Left: no Outbox row, Notifications is a node with no row, a cross in row P. Right: the row `published`, Notifications `1 messages`, two ticks |
| Fixed design, polling relay | `alt-polling`                                       | Both sides: the same end frame as the right side above. The right side gets its `ROW` 960 ms later, so its row of Notifications comes at 1,060 ms, not at 100 ms                                                           |
| Fixed design, publish first | The learner chooses the design; no step opens on it | Left: as the right side of the default pair. Right: the ledger with no line, Notifications `1 messages`, a cross in row E                                                                                                  |

- The default pair is the outbox against the dual write, under one fault: the crash after the commit. Only `variant` differs.
- The second pair has one fault and one seed. Only `relay-lag` and `retry-after` differ, so the two sides differ in time only. The wiring task must check that the shared clock of compare mode shows the wait of 960 ms.
- The third pair does not have one fault: see [Designs and runs](#designs-and-runs). The compare strip of CMP-6 must not say that the inputs are the same for it.
- The part has one step, so no step pairs the fix with the design `publish-first`. The card of that design is step 5, a still in the break part.
- The list `designs` has no entry for the runs of parts 6 and 8, so the player names them "the naive design" (`designName`): see [Requests](#requests-to-other-tasks), item 4.
- Each actor is at the same centre on both sides, and each zone rule is at the same y (CMP-4). The boxes that differ are in [Actors](#actors).
- In compare mode each side plays its one run on all 21 steps, so a run is played by the first steps that bind its markers. On the left the crash plays at `event-lost`, the first step that binds `service-crashed`. On the right the read plays at `relay-reads`. The wiring task must check this reading ([Requests](#requests-to-other-tasks), item 4).

## Requests to other tasks

None of these blocks the wiring. The scene invents nothing (ST-26).

1. **Draw `seq` as the MON-9 stamp** (design owner and player): issue #305. The text `1 messages` is issue #310.
2. **One box rule for a queue and an empty store** (`sdc` and player): issue #306. It also asks if an empty table is the correct form of a broker.
3. **A publish stage** (product, STG-9): issue #307. The lesson has no stage until then.
4. **Compare mode and part scenarios** (wiring, P1-18.D1, with the player owner). Check what each side shows at each step. Check the names of the runs: `dual-write-good` is a naive run; `outbox-relay-crash` and `outbox-publish-lost` are runs of the fix, and the player names them "the naive design" (`designName`). E2 and B2 have the same request.
5. **Camera moves in a step with hops in two columns** (P1-147): see [Camera focus for each step](#camera-focus-for-each-step).
6. **A run with two outbox rows** (model, P1-05, with the design owner). Two rows show stamp order, and a relay that stays down shows as a second row that stays `pending`. The model has that run. This scene cannot hold it: a ledger of four lines and an outbox of two rows need 348 px, and the column has 276 px under the dashed rail. A model parameter that keeps one ledger entry in view, or a ledger that folds older lines, would make room.
7. **Markers on the crash and on the restart** (model, P1-05): see [Rebinding requests](#rebinding-requests).
8. **The wait of the polling relay** (P1-148, with the wiring task). In `alt-polling` the only difference from the fix is the time of the `ROW`. Its travel time is 900 ms against 400 ms (MOT-2), for a lag of 1,000 ms against 40 ms. The latency badge on `outbox-to-relay` must show `1,000 ms`, or the step looks like the fix.

## Ready-to-paste scene block

The `[scene]` block of `lessons/d1-dual-writes-outbox-cdc/lesson.toml`. The script in this pull request already has it, so the wiring task pastes nothing. The edge order is part of the layout.

```toml
[scene]
actors = [
  { id = "app", name = "Mobile app", icon = "mobile-app", zone = "customer", x = 168, y = 64 },
  { id = "payments", name = "Payments service", icon = "payments-service", zone = "services", x = 168, y = 184 },
  { id = "notifications", name = "Notifications", icon = "worker", zone = "services", x = 792, y = 216 },
  { id = "broker", name = "Message broker", icon = "message-broker", zone = "data", x = 792, y = 408 },
  { id = "relay", name = "Relay", icon = "worker", zone = "data", x = 792, y = 600 },
  { id = "ledger", name = "Wallet ledger", icon = "ledger", zone = "data", x = 200, y = 440 },
  { id = "outbox", name = "Outbox", icon = "database", zone = "data", x = 200, y = 584 },
]
edges = [
  { id = "app-to-payments", from = "app", to = "payments", style = "sync" },
  { id = "payments-to-app", from = "payments", to = "app", style = "sync" },
  { id = "payments-to-broker", from = "payments", to = "broker", style = "async" },
  { id = "outbox-to-relay", from = "outbox", to = "relay", style = "replication" },
  { id = "relay-to-broker", from = "relay", to = "broker", style = "sync" },
  { id = "broker-to-relay", from = "broker", to = "relay", style = "sync" },
  { id = "broker-to-notifications", from = "broker", to = "notifications", style = "async" },
  { id = "notifications-to-broker", from = "notifications", to = "broker", style = "async" },
]
```

## Verification

Done in this lane:

- `sdc check` and `sdc build` on the lesson with the block above: no problems (ST-41).
- The renderer of `main` (`buildTimeline` and `renderFrameSvg`) drew the end frame of all 21 steps from the seven golden traces, with the steps and scenarios that `sdc build` resolves. Runs: full and reduced motion, scale 1 and 0.72. The routes, the boxes, the zone rules, the chips, the packet labels, the table texts, the order badges, the accessible names and the element counts on this page come from those frames. They are not synthetic traces (ST-42).
- Chromium drew each of those frames at 1200 px with the token and player stylesheets and the icon sprite: 42 frames in Sheet at each of the two scales, and the 21 reduced frames at scale 1 in Vault. In them no node name, chip, table header or zone label is cut or covered, and no rail passes through a box. The overlaps and the cut tag are items 4 to 6 of [Known gaps](#known-gaps). The frames of the run `publish-first-crash` are those of the earlier revision: no step plays that run now, so this revision did not draw it again.
- **Layouts that the frames rejected.** A row of three boxes (payments service, broker, consumer) leaves 84 px for each rail, and the tags cover the boxes. An event column at x 976 puts the tag rows over the label `DATA` and, at scale 0.72, outside the scene. A relay at y 584, level with the Outbox, makes the pair above it 84 px long: at scale 0.72 the tag of the `ACK` covers the Relay's chip `CRASHED`, which is the focal element of `relay-crash`. At y 600 the chip is clear.

Not done in this lane, and left to the wiring task (P1-18.D1) with its captures (ST-40):

- The lesson page. The lesson is a draft, so the site does not build its page. No frame here has the card, the strip, the predict card or the app pane.
- Frames inside a step, and motion: the fill of a lit rail, the ring, the stop of the lost `PUB`, the one-at-a-time ledger lines.
- The latency badges and the "lost" badge of NEP-34 (P1-148), and the camera windows P to T (P1-147).
- Compare mode on the built page.
