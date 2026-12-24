# The payment router as its parts: design record (2026-12-24)

The owner asked on 2026-12-24: "In Active-passive disaster recovery and Active-active regions lesson, what is a payment router? Can it still be broken down to smaller parts? Do we have something in the plan where audience can see what inside those components and how to create those?" The owner then said: "payment router is nice on a birds eye view level but audience will appreciate it better if they see what's inside so that they will know how to do it." A separate page for the inside of the box was designed first, and the owner rejected it: "no need for inside the component. better to just break it down".

## In short

| Item | Value |
|---|---|
| What changes | In lessons G3 and G4, the box "Payment router" becomes its parts, each a box in the lesson scene |
| G3 scene | 6 boxes and 11 edges (limit: 9 and 12). 3 new rails for the control path |
| G4 scene | 4 boxes and 8 edges. The forwarder shows its route table |
| Renderer | One new route rule (NEP-18 rule 3b): 27 B more first-load script in the prototype |
| Models | The two models get the parts as actors. The 11 goldens change. A test proves that the app and the regions do not change |
| Lesson text | G3: 11 steps change, 2 are new and 1 is removed (25 steps, not 24). G4: 6 steps change. No schema change |
| Tasks | P1-289 to P1-293, P4-85 and P4-86: 50.1 agent-hours |

Mock-up, in the project files: `router-parts/g3-router-parts-1280.png`, `g3-router-parts-375.png`, `g4-router-parts-1280.png`. No build work starts until the owner says continue.

## Changes in the build (2026-12-24)

The build of P1-289 to P1-293 changed these points of the record. The scene pages have the final values.

| Point | In this record | In the build | Reason |
|---|---|---|---|
| y of the controller and the lease store | 388 | 384 | 388 is not on the grid (SDC013) |
| G3 length | 25 steps, `retried` removed | 27 steps: `retried` kept, `router-parts` added | The audience needs the job of each part in plain words. The stills and Compare mode need the marker `service-back` in the fix. Each step also has fewer messages |
| x of Region B in G4 | 944, as in G3 | 800, as before | At 944, the phone window cuts the chip of Region A |
| Step `test-result` of G3 | Starts at `region-crashed` | Starts at `router-timeout` | The phone window cut the lost `POST` |
| Columns of the forwarder in G4 | `region` | None named | The schema needs two fields. The table has only one |
| Place of the outside test | `sim-models` | `crates/sdc/tests/router_parts.rs` | It reads JSON, and `sim-models` has no JSON dependency |
| Message ids `c1`, `c2` | In the models | `Message::control` in `sim-core` | The engine context gives the ids |
| Lost `DENY`, region A down | `LEAD` goes out at once | `LEAD` goes out only after the lease of region A ended: 150 ms after region A went down. In the runs of G3 it ended before the timeout, so no time changes | The review found that `LEAD` right after a lost `DENY` contradicts the build table. The lab of P4-85 must do the same: with no fence, `LEAD` waits for the end of the lease, and a region with no lease refuses each write |
| Source S7 | Patroni, DCS failsafe mode | Patroni, FAQ | The failsafe mode is the exception, not the rule |
| Lost `DENY`, region A up | Not described | No `LEAD` goes out until region A has `DENY` | It is the rule of the build table |

## The parts

The payment router is a small service in front of the regions. For each payment it selects the one region that posts the payment: "routing requests to the right cell, and only that" [S3]. It is not a global load balancer, which does not know the account [S10] (lesson A4). It is not a router for acquirers [S11] (lesson H4).

| Part | In the scene | What it does | It must never |
|---|---|---|---|
| Forwarder | A box | Sends each payment to one region and waits for the reply. It stores nothing | Select a new region after a timeout |
| Route table | The table in the Forwarder box | Gives the region and the epoch of each account | Accept a route with a lower epoch |
| Failover controller | A box | Gets the failure reports and does the failover. Its state is in the lease store | Promote a region before the fence is in place |
| Lease store | A box. Its chip shows the epoch | Keeps the one record of the primary and its epoch | Accept 2 changes for one epoch |
| Fence | The chip `FENCED` on a region | Refuses each write from an old epoch | Go back to a lower epoch |

The epoch is a number that goes up by 1 at each failover. It is the fencing token of Kleppmann: the store refuses a write with a lower number [S1].

## Two paths

The request path has solid rails (`sync`), and each payment uses it. The control path has dashed rails (`async`): `FAIL`, `DENY` and `LEAD`. Only a failover uses it. If the control path is down, payments continue on the last route, and no failover starts: this is static stability [S2]. The forwarder calls no control part for a payment.

**The failover in G3 (`slow-fenced`), all at 470 ms:**

1. The forwarder gets no reply for `pay-2` in 200 ms (`TIMEOUT`). It sends `FAIL` to the controller.
2. The controller sets epoch 2 in the lease store. The chip shows `EPOCH 2`.
3. The controller sends `DENY` to region A. Region A is `FENCED`.
4. The controller sends `LEAD` to region B. Region B is `PRIMARY`.
5. The forwarder gets the new route. Its table shows region B, epoch 2.

At 590 ms the late `POST` of `pay-2` arrives, and region A replies `NO`. The naive run has no step 3.

## Many copies and failure

- **Forwarder.** Many copies, with no shared state. If a copy is down, the app retries (lessons A2 and B1).
- **Two copies with different routes.** For a short time, one copy can have the old route. Its `POST` has the old epoch, and the fence refuses it. This is the reason for the fence.
- **Failover controller.** 2 or more copies. The decision is one conditional write to the lease store: "set epoch 2 if the epoch is 1" [S8]. One copy gets `ok`. Each other copy gets `no` and stops. If the winner stops, the next copy reads the record and sends `DENY` and `LEAD` again.
- **Lease store.** 3 or 5 nodes, with a majority (verify with SME). With no majority, no failover starts.

## The fence

Three methods are in use. The lessons show the first, because a lab can build it and test it.

| Method | How | Limit |
|---|---|---|
| Epoch check | The write path of the region refuses a write with an old epoch [S1] | Each write path must do the check |
| The primary stops itself | It stops writes when it cannot renew its lease, as in Patroni [S7] | A pause or a slow clock can mislead it [S1] [S4] |
| A control outside the region | The network, storage or power of the old primary is cut (STONITH [S9]) | It needs an out-of-band path |

If `DENY` cannot reach region A, the controller must not promote region B, unless the second or third method is in place.

## Where the lessons simplify

| Lesson and model | Real system |
|---|---|
| One timeout of 200 ms starts the failover | A controller counts failures from more than one forwarder and from its own probes [S5] |
| The control path takes 0 ms | A failover takes seconds or more (verify with SME) |
| `DENY` and `LEAD` have no reply | `LEAD` goes out only after the reply to `DENY` |
| No rail for the lease write or for the new route | Each is a network call. A forwarder also reads the lease store at an interval |
| A packet does not show the epoch | Each `POST` has the epoch of its route |
| Region A is down: `DENY` is lost, and region B is promoted | The controller waits for the end of the old primary's lease (verify with SME) |

## Buy or build

- **Buy:** the lease store, such as etcd or ZooKeeper [S4]; the entry service (lesson A4); the switch for a failover that a person starts [S6].
- **Use the one of the database product, if it has one:** the failover controller and the fence, such as Patroni for PostgreSQL [S7] [S9].
- **Build:** the forwarder and the route table, because the rule "account to region" is yours; the epoch check, if the storage has no fence; the tests.

## The new scenes

### G3: 6 boxes, 11 edges

| Actor id | Name | Zone | Drawn as | Centre x, y |
|---|---|---|---|---|
| `app` | Mobile app | customer | node | 200, 64 |
| `forwarder` | Forwarder | services | store: `routes` (`region`, `epoch`), 1 row | 200, 264 |
| `controller` | Failover controller | services | node, icon `worker` | 496, 388 |
| `lease-store` | Lease store | services | node with a state chip, icon `database` | 784, 388 |
| `region-a` | Region A | data | store: `payments` (`balance`, `status`), 3 rows at most | 200, 552 |
| `region-b` | Region B | data | store, as region A | 944, 552 |

Rails on each side:

- **Forwarder.** Top: the pair with Mobile app. Bottom: the pair with Region A, and `FAIL` from the centre. Right: the bent pair with Region B.
- **Failover controller.** Top: `FAIL`. Bottom: `DENY` and `LEAD`, with one shared first segment.
- **Region A, Region B.** Top: the pair with Forwarder. Inner side: the copy pair at the centre, and `DENY` or `LEAD` 24 px below the top.

- **Edges.** The 8 edges of today, with `router` changed to `forwarder` in each id. Then `forwarder-to-controller`, `controller-to-region-a` and `controller-to-region-b`, all `async`.
- **Why 11 and not 12.** Four control rails (`FAIL`, `SET`, `DENY`, `LEAD`) pass the count, but not the geometry. The forwarder has a pair on three sides. A controller on its fourth side leaves 216 px for its rail and for the space between the regions. That space is 232 px today. So the new route has no rail: the forwarder's table changes in place. The write to the lease store is also in place (ST-17).
- **Lease store.** A table does not fit between the controller and the rail to region B. The box is a node, and its chip shows `EPOCH 1`, then `EPOCH 2`. It is in the services zone, beside its writer (ST-10).
- **Regions.** Region B moves from x 784 to x 944, and the two regions from y 496 to y 552.
- **Renderer change: NEP-18 rule 3b.** Today, a rail from the controller ends at the top of a region, between the two rails of the pair. It also goes through the chip of region A. Rule 3b is for an edge with no return edge, from a box to a lower store whose top port has a pair. The edge goes down from the bottom port. It enters the facing side of the store 24 scene px below its top, with one bend. A script found no such edge in the 17 published scenes, so no published scene changes.
- **`FAIL`.** It needs no new rule. It leaves the bottom of the forwarder between the two rails of the pair, and bends 16 px lower.

### G4: 4 boxes, 8 edges

Mobile app, Forwarder, Region A and Region B, at the G3 places. G4 has no failover controller and no lease store: its model moves no account. The forwarder's table has the column `region` only. The naive runs have one row (`all`, `nearest`). The fix has one row for each account (`acc-1` to `region-a`, `acc-2` to `region-b`).

### Measured on the mock-up

The mock-up is the real site build of `b7d360c`. The compiled data of G3 and G4 is changed, and rule 3b is a prototype in the player. Each trace is the golden with the new events added.

| Budget | Limit | G3 today | G3 mock-up | G4 today | G4 mock-up |
|---|---|---|---|---|---|
| Lesson data | 20,000 B | 7,045 | 7,901 | 5,266 | 5,390 |
| SVG elements | 400 | 209 | 261 | 179 | 190 |
| First-load script | 60,000 B | 58,591 | 58,618 | 58,591 | 58,618 |

A1, A2 and B1 have the largest first load: 59,701 B today and 59,727 B with rule 3b.

At 375 px, step 7 ends on region A, with `DENY` and `FENCED` in the window. In Compare mode at 1280 px, each side shows the full scene of 6 boxes. Known gap: step 8 has 5 messages, and the limit is 4 packets. So `LEAD` shows as a lit rail with its order badge, not as a packet at rest.

## Changed steps

**G3** has 25 steps. The duration stays 10 minutes. Each card has 60 words or fewer.

| # | Step | Change |
|---|---|---|
| 2 | `two-regions` | New text: names the 3 boxes and the epoch, and says that the reply comes before the copy (see below) |
| 4 | `failover` | The forwarder reports to the controller, which sets epoch 2 and sends `LEAD`. No `DENY` |
| 6 | `fence` | A fenced region refuses each write from an old epoch |
| 7 | `fence-first` | Title: "The controller fences region A first". It plays `TIMEOUT`, `FAIL`, `EPOCH 2`, `DENY`, `FENCED` |
| 8 | `promote` | New step, marker `lead-sent`: `LEAD`, `PRIMARY`, the new route, then `pay-3` |
| 9 | `refused` | Marker `write-refused`. It has the text of the old steps 8 and 9: `NO`, then the retry |
| 10 | `build` | New still: the build table below |
| | `retried` | Removed. The predict of step 7 reveals at `refused` |
| 11, 15, 20, 21, 23, 24 | `alt-long-wait`, `lost`, `failover-test`, `test-result`, `decide-fence`, `decide-wait` | "The router" becomes "the forwarder" (it waits) or "the controller" (it does the failover) |

**Reply or copy first.** The owner asked if region A replies at the same time as it sends the copy to region B. In the model, region A replies first: `ok` leaves at 40 ms, and the copy leaves at 340 ms (G3 `good`). The app does not wait for the copy. The card of step 2 says this in one sentence. Lesson C1 teaches the opposite choice, a synchronous copy.

Step 10, "Build it in this order": "Each part has one test. The fence is first."

| Part | Test |
|---|---|
| Fence | A late POST with epoch 1 gets "no" |
| Route table | A lower epoch does not replace the route |
| Forwarder | After a timeout, it sends nothing to region B |
| Lease store client | 2 controllers set epoch 2: one gets "ok" |
| Failover controller | If DENY fails, it sends no LEAD |

**G4** keeps 20 steps. `two-regions`, `home` and `sent-home` get new text about the route table. `home-down` and `no-reply` say "forwarder". `agree` gets one sentence: the build table is in lesson G3, step 10.

## How to build it

The order of the build table puts the part that prevents the money error first. Without the fence, each region shows 260.00 EUR, and the correct balance is 140.00 EUR (G3 `slow-unfenced`).

- **Lab.** `labs/router/<language>/` in the five lab languages, Java first (P4-85, with the expert review P4-86). The failing test of the fence comes first, then the fix, then the other parts. A sixth test compares the event log with G3 `good`, G3 `slow-fenced` and G4 `home-region` (parity, P4-04). The named patterns are Fencing token and Lease.
- **Code view.** The lab has a `lab.toml`, so the code viewer of G3 and G4 shows its lines (P4-11). The old task P4-87 is not necessary.

This sketch compiled, and one run gave the results of the tests of the fence and of the lease store client. It is not the lab.

```java
/** The fence of one region. Each write calls admit() with the epoch of its POST. */
final class Fence {
    private long epoch = 1;  // the highest epoch that this region saw
    private boolean primary;
    Fence(boolean primary) { this.primary = primary; }

    /** DENY: refuse each write below newEpoch. */
    synchronized void deny(long newEpoch) { if (newEpoch > epoch) { epoch = newEpoch; primary = false; } }
    /** LEAD: become the primary for newEpoch. */
    synchronized void lead(long newEpoch) { if (newEpoch > epoch) { epoch = newEpoch; primary = true; } }
    synchronized boolean admit(long postEpoch) { return primary && postEpoch == epoch; }
}

record Route(String primary, long epoch) {}

interface LeaseStore {
    boolean compareAndSet(long expected, Route next);  // atomic
}

final class FailoverController {
    private final LeaseStore store;
    private final Map<String, Fence> regions;
    FailoverController(LeaseStore store, Map<String, Fence> regions) { this.store = store; this.regions = regions; }

    Optional<Route> failover(Route seen, String standby) {
        Route next = new Route(standby, seen.epoch() + 1);
        if (!store.compareAndSet(seen.epoch(), next)) return Optional.empty();  // one winner
        regions.get(seen.primary()).deny(next.epoch());  // DENY first
        regions.get(standby).lead(next.epoch());  // then LEAD
        return Optional.of(next);  // the route of each forwarder
    }
}
```

In the lab, the region saves `epoch` and `primary` in the same database transaction as the ledger row.

## Models and goldens

- **`dr-active-passive`.** Actors: `app`, `forwarder`, `controller`, `lease-store`, `region-a`, `region-b`. At the timeout, in this order and at the time of the timeout: `fail`; the state `epoch-2` of the lease store; `deny` and `fenced` (not in `unfenced`); `lead` with the new marker `lead-sent`, and `primary`; the new row of `routes`. If region A is down, `deny` is lost, and the controller sends it again when region A is up.
- **`dr-active-active`.** Actors: `app`, `forwarder`, `region-a`, `region-b`. The rows of `routes` are there at 0 ms. No new message.
- **0 ms hop.** The engine accepts it. `Engine::transmit` has no lower limit for the latency. The queue orders by time and then by insertion. The recorder refuses only a time that goes back. The 11 mock-up traces pass the player's trace check. A 0 ms hop travels for 320 ms (MOT-2). No Rust test sends with 0 ms today: P1-291 adds one.
- **Goldens.** The 7 goldens of G3 and the 4 of G4 change. A test proves that the outside does not change: it keeps a copy of the 11 goldens of today. From each new trace it removes the events of `controller` and `lease-store`, the events on the controller's edges and the `routes` rows. It changes `forwarder` to `router`. The result must equal the old golden in each event: order, time, kind, actor, edge, marker and payload. The control messages have their own ids (`c1`, `c2`), so no message id of today changes.

## The breakdown test

A scene draws a box as its parts only when each answer is "yes". The test goes into the authoring guide (P1-289).

1. **Build.** Does the team write this box? If a provider operates it, the cloud code test of ADR-015 applies.
2. **Hidden decision.** Does the box make a decision that the lesson teaches, and that the scene shows only as a result?
3. **No owner.** Is the inside the topic of no other lesson, published or planned?
4. **Fit.** Does the scene with the parts have 9 boxes and 12 edges at most, with a free side for each rail?

| Box group in the 17 published lessons | Result | First "no" |
|---|---|---|
| Payment router (G3, G4) | Yes | |
| Mobile app; the 13 store boxes, such as Outbox; Circuit breaker and its 3 pools | No | 2 |
| API gateway, Open banking API, Message broker, Schema registry, Core banking ledger, Payment processor, Third-party provider | No | 1 |
| Payments, Transfers and Fee services, Payments API | No | 2: their stores are boxes already |
| Primary and Replica database, Region A, Region B | No | 3: C1, H6 |
| Reconciler, Relay, Notifications | No | 3: G1, K2, D4 |
| Withdrawal w-1, Withdrawal w-2 | No | A transaction, not a component |

So only G3 and G4 change. Planned lessons get no new task. The rail connector (H2, I2 to I5) and the payment scheduler (N3, D6) are probable "yes" boxes: their script and scene tasks get one line (P1-41, P1-64, P1-66, P1-104, P1-107, P1-131, P1-132).

## Tasks

| Task | Work | Estimate |
|---|---|---|
| P1-289 | Scene and motion design of the parts, rule 3b, the breakdown test | 4.7 h |
| P1-290 | Rule 3b in the player and in `sdc check` | 7.5 h |
| P1-291 | The parts as actors in the two models, with the outside test | 8.6 h |
| P1-292 | Script and wiring of G3 and G4 | 9.4 h |
| P1-293 | Tests of G3 and G4 with the parts | 3.8 h |
| P4-85 | Router lab in the five lab languages | 7.5 h |
| P4-86 | Expert review of the router lab | 8.6 h |

Lessons: 34.0 agent-hours. Lab: 16.1. Total: 50.1. P1-289 is first. G3 and G4 are published, so P1-292 changes two published lessons.

## Decisions

The Fable lead made these decisions. The owner can change each one.

| Decision | Selected | Reason |
|---|---|---|
| Control rails | `FAIL`, `DENY`, `LEAD`. No rail for the new route | The forwarder has no free side for a fourth pair |
| Renderer | One new rule, 3b | Without it: no control rail, or `DENY` through a chip |
| Fence | The epoch check | A lab can test it, and it gives the reply `NO` of the model |
| G3 length | 25 steps | One step replaced, one added for the build table |

## Findings in the existing lessons

P1-291 corrects the second. P1-292 corrects the others.

1. G3, steps `fence-first` and `refused`. The fence is "a control on its network or storage", but then region A "replies 'no'". A network fence gives no reply. The epoch check does.
2. The documentation in the source of the G3 model (`dr_active_passive.rs`). The fenced router "ignores a late `ok`". In `slow-fenced` the late reply is `no` (`m13`, 610 ms).
3. G3 and G4 scenes. The G3 file says that G4 has "the same four actors at the same places". Region B is at x 784 in G3 and at x 800 in G4.

## Sources

Read on 2026-12-24 through a fetch tool. Each other claim about real systems has the tag "(verify with SME)".

- [S1] Kleppmann, [How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html), 2016.
- [S2] Builders' Library, [Static stability](https://builder.aws.com/content/3K9SiqiJ369TGkkGzqPM95BuYWI/static-stability-using-availability-zones).
- [S3] AWS, [Cell-based architecture](https://docs.aws.amazon.com/wellarchitected/latest/reducing-scope-of-impact-with-cell-based-architecture/what-is-a-cell-based-architecture.html)
- [S4] Builders' Library, [Leader election](https://builder.aws.com/content/3Ev0vH0hfkcUizISUWYTvHibtcp/leader-election-in-distributed-systems).
- [S5] Builders' Library, [Health checks](https://builder.aws.com/content/3Ev53O39izHCtWLzp4XU6t8PC1O/implementing-health-checks).
- [S6] AWS, [Routing control in ARC](https://docs.aws.amazon.com/r53recovery/latest/dg/routing-control.html).
- [S7] Patroni, [FAQ](https://patroni.readthedocs.io/en/latest/faq.html) (if the store that holds the leader lock does not answer, Patroni can demote the primary).
- [S8] etcd, [API](https://etcd.io/docs/v3.5/learning/api/).
- [S9] PostgreSQL 17, [Failover](https://www.postgresql.org/docs/17/warm-standby-failover.html).
- [S10] Google SRE book, chapter 19, [Load balancing at the frontend](https://sre.google/sre-book/load-balancing-frontend/).
- [S11] Worldline, [Smart routing](https://docs.connect.worldline-solutions.com/accepting-payments/smart-routing).
