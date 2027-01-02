# R1 actor positions

Owner: P1-17 (Motion and Visual Designer). Status: slice 1, with B2. It covers A1, A2 and B1, and B2 under [Lessons on the ledger model](#lessons-on-the-ledger-model). Each later R1 scene adds its own actors to this page in the pull request that adds its scene.

The ten R1 lessons tell one story about one payment path. A learner who has found the payments service in A1 must find it in the same place in every later lesson (P1-17, implementation notes). This page fixes where each shared actor sits. A scene specification copies its positions from here and never moves a listed actor.

The rules here add to the [scene template](scene-template.md) and never change it. They are numbered **RP-1** and on, so a review can cite them.

Sources: the B1 scene ([`scenes/b1-idempotency-keys.md`](scenes/b1-idempotency-keys.md)), which fixed these positions first, and the payment path model (P1-01), which names the actors and the edges.

## The shared scene

```text
x:   0     168   200        376       504    680    856      1200
y 64   [ Mobile app ]
         |  ^                                          rule y = 116
y184   [ Payments service ]
y208       :                           [ Notifications ]
           :...............................^  |        rule y = 328
y400                                   [ Message broker ]
y432 [ Wallet ledger ]                     |  ^
y576 [ Outbox ] =====================> [ Relay ]
```

## Actors

Centres are in scene px on the 1200 by 675 grid. A node is 272 by 64. A table is 352 wide and 96 + 24 n high for n rows, centred on its point (ST-5).

| Actor id       | Name on the node    | Icon               | Zone     | Kind             | Centre x, y | Box at its tallest so far           | Used by    |
| -------------- | ------------------- | ------------------ | -------- | ---------------- | ----------- | ----------------------------------- | ---------- |
| `app`          | Mobile app          | `mobile-app`       | customer | node             | 168, 64     | x 32 to 304, y 32 to 96             | A1, A2, B1 |
| `gateway`      | API gateway         | `api-gateway`      | services | node             | 168, 184    | x 32 to 304, y 152 to 216           | A1, A2, B1 |
| `payments`     | Payments service    | `payments-service` | services | node             | 648, 184    | x 512 to 784, y 152 to 216          | A1, A2, B1 |
| `ledger`       | Payment records     | `database`         | data     | store            | 200, 336    | x 24 to 376, y 264 to 408 (2 rows)  | A1, A2, B1 |
| `keys`         | Idempotency keys    | `database`         | data     | store            | 1000, 336   | x 824 to 1176, y 276 to 396 (1 row) | B1         |
| `core-banking` | Core banking ledger | `core-banking`     | external | ledger (T-shape) | 648, 552    | x 472 to 824, y 456 to 648 (4 legs) | A1, A2, B1 |

- **RP-1** A scene that uses a listed actor gives it the id, name, icon, zone and centre of this table. It changes none of them.
- **RP-2** A scene that does not use a listed actor leaves that actor's box empty. A1 and A2 draw nothing at 1000, 336, where B1 draws Idempotency keys. A new actor never takes a listed actor's place.
- **RP-3** The names follow ST-12 and ST-13 in every lesson. "Core banking ledger" is the only node named a ledger, because it is the only one that shows `Dr` and `Cr`. The model's `ledger` actor is "Payment records" everywhere.

## Zones

Four zones are drawn: Customer, Services, Data and External parties. The Edge zone is not drawn, and the API gateway sits in Services. B1 made that choice because five zones do not fit beside a ledger and a second table (ST-10). Every R1 scene keeps it.

- **RP-4** No R1 scene draws the Edge zone or moves the API gateway out of Services. A lesson that must teach the edge boundary asks for a change to this page first, with the label `needs:lead`.
- **RP-5** Core banking stays in External parties, and Payment records stays in Data. A payment design review asks about those two zones first (ST-10).

## Edges

Each pair joins two nodes whose centres line up, so every route is straight (ST-15). The first edge of a pair is the one shifted up or left (ST-16), so the order below is part of the layout.

| Order | Edge id               | From, to                                | Ports                      | Route (scene px)              | Latency in P1-01 | Travel time (MOT-2) |
| ----- | --------------------- | --------------------------------------- | -------------------------- | ----------------------------- | ---------------- | ------------------- |
| 1     | `app-to-gateway`      | Mobile app to API gateway               | bottom, top; shifted left  | x 160, y 96 to 152            | 20 ms            | 360 ms              |
| 2     | `gateway-to-app`      | API gateway to Mobile app               | top, bottom; shifted right | x 176, y 152 to 96            | 20 ms            | 360 ms              |
| 3     | `gateway-to-payments` | API gateway to Payments service         | right, left; shifted up    | y 176, x 304 to 512           | 5 ms             | 330 ms              |
| 4     | `payments-to-gateway` | Payments service to API gateway         | left, right; shifted down  | y 192, x 512 to 304           | 5 ms             | 330 ms              |
| 5     | `payments-to-core`    | Payments service to Core banking ledger | bottom, top; shifted left  | x 640, y 216 to the ledger    | 30 ms            | 380 ms              |
| 6     | `core-to-payments`    | Core banking ledger to Payments service | top, bottom; shifted right | x 656, from the ledger to 216 | 30 ms            | 380 ms              |

- **RP-6** A scene declares these six edges first, in this order, with these ids and style `sync`. Its own edges follow.
- **RP-7** Both tables are written in place by the payments service, so neither has an edge (ST-17). The corridor between them, x 376 to 824 from y 216 to the ledger, holds the path to core banking and its tag rows. No scene puts a box in it.

## Rules and rows

A table's height follows the rows of the run being played, and each zone rule sits 32 scene px above the zone's highest box (ST-5). So the two lower rules move between runs, and the centres never do.

| Run shape                                       | Data rule at y | External rule at y | Where                                              |
| ----------------------------------------------- | -------------- | ------------------ | -------------------------------------------------- |
| Payment records 1 row, ledger 2 legs            | 244            | 448                | A1, every run. A2 and B1, the runs with one charge |
| Payment records 1 row, ledger 4 legs            | 244            | 424                | A2, the two runs that charge twice                 |
| Payment records 2 rows, ledger 4 legs (tallest) | 232            | 424                | B1, the break run                                  |

- **RP-8** Row budget for a shared table: at most 2 rows in Payment records and in Idempotency keys, and at most 4 legs (two charges) in Core banking ledger. That is the tallest shape of the table above, and it spends the vertical budget: the zones are exactly 48 scene px apart twice (ST-8, ID-10). A scenario that needs a third row or a third charge needs a change to this page.
- **RP-9** The Services rule is at y 120 in every run of every R1 lesson.

## Free regions

These regions hold no box, route or tag in any run of A1, A2 or B1. A later scene places its new actors here.

| Region                     | x range     | y range    | Fits                                   |
| -------------------------- | ----------- | ---------- | -------------------------------------- |
| Customer, right of the app | 328 to 1176 | 32 to 96   | Nodes                                  |
| Services, right            | 808 to 1176 | 152 to 216 | One node                               |
| External, left             | 24 to 448   | 456 to 648 | One node, or one table of up to 4 rows |
| External, right            | 848 to 1176 | 456 to 648 | One node, or one table of up to 4 rows |

- **RP-10** A free region is not a checked position. The scene that first uses one measures its tag room at scale 0.72 (ST-18), records the new actor in the Actors table, and shrinks the region.
- **RP-11** The gap between Payments service and a node in "Services, right" is at most 120 scene px. A side-port pair there cannot carry a packet with an amount tag (ST-18). Use that region for an actor whose messages carry no tags, or connect it by top and bottom ports.
- **RP-12** A scene that cannot follow this page states the difference in its own Layout section, with the reason, and asks for a change here in the same pull request.

## Lessons on the ledger model

B2 plays the ledger model (P1-03), not the payment path model. The ledger model has three actors: the app, the Transfers service and one store. It has no API gateway, no payments service and no core banking. So a scene on this model draws none of the listed actors except Mobile app.

```text
x:   0     168   200         376                                 1200
y 64   [ Mobile app ]
         |  ^                                          rule y = 120
y184   [ Transfers service ]
                                           rule y = 232, 244 or 256
y360 [ Wallet accounts ]
```

| Actor id    | Name on the node  | Icon               | Zone     | Kind                                                | Centre x, y | Box at its tallest                  | Used by |
| ----------- | ----------------- | ------------------ | -------- | --------------------------------------------------- | ----------- | ----------------------------------- | ------- |
| `app`       | Mobile app        | `mobile-app`       | customer | node                                                | 168, 64     | x 32 to 304, y 32 to 96             | B2      |
| `transfers` | Transfers service | `payments-service` | services | node                                                | 168, 184    | x 32 to 304, y 152 to 216           | B2      |
| `ledger`    | Wallet accounts   | `database`         | data     | T-account, or a table in a run with no journal line | 200, 360    | x 24 to 376, y 264 to 456 (4 lines) | B2      |

| Order | Edge id            | From, to                        | Ports                      | Route (scene px)   | Latency in P1-03 | Travel time (MOT-2) |
| ----- | ------------------ | ------------------------------- | -------------------------- | ------------------ | ---------------- | ------------------- |
| 1     | `app-to-transfers` | Mobile app to Transfers service | bottom, top; shifted left  | x 160, y 96 to 152 | 20 ms            | 360 ms              |
| 2     | `transfers-to-app` | Transfers service to Mobile app | top, bottom; shifted right | x 176, y 152 to 96 | 20 ms            | 360 ms              |

- **RP-13** A scene on the ledger model puts the Transfers service at 168, 184, which is the API gateway's place. This is the one exception to RP-2. Mobile app stays at 168, 64 (RP-1). The two rails between the app and the service are a pair, so the service must have the app's x (ST-15). The Services rule stays at y 120 (RP-9), so the service must have y 184. No other position follows RP-1, ST-15 and RP-9 together. The exception applies only to a scene that draws no API gateway.
- **RP-14** The store of the ledger model is "Wallet accounts", at 200, 360. It has the column of Payment records, because it has the same role: the service's own table, in the Data zone, written in place, with no edge (ST-17). Its centre is 24 px lower than that of Payment records, so that a T-account of four lines keeps 48 px from the service (ID-10). It is not named a ledger, because one of its runs has no journal line (ST-12).
- **RP-15** RP-3 names the `ledger` actor of the payment path model. The `ledger` actor of the ledger model is a different actor with the same id, and RP-14 names it.
- **RP-16** Row budget: at most 4 lines in Wallet accounts. The Data rule is at y 232 for 4 lines, 244 for 3 lines or rows, and 256 for 2 lines. The External parties zone is not drawn.
- **RP-17** A later lesson on the ledger model keeps these three actors in these places. A new actor goes right of x 400, which is free in every run of B2, and the scene that adds it records it here (RP-10).

The source is the B2 scene ([`scenes/b2-money-types-double-entry-ledger.md`](scenes/b2-money-types-double-entry-ledger.md)), which gives the reasons in full.

## Phone windows

Narrower than 864 px, the camera shows a window on the scene (RSP-5 to RSP-7, CAM-14). At 375 px the window is 520 by 442 scene px. The camera computes each window from the nodes and moves by the smallest distance, so a scene places nothing for it. These are the windows that the shared actors give at 375 px. A scene names the window each step ends on.

| Window | Top-left (scene px) | Shows                                                                   | First used by |
| ------ | ------------------- | ----------------------------------------------------------------------- | ------------- |
| A      | 0, 0                | Mobile app, API gateway, the top of Payment records                     | B1            |
| B      | 321, 0              | Payments service, and the end of the rail from the API gateway          | B1            |
| C      | 388, 232            | Core banking ledger, whole, and the end of the path to it               | B1            |
| D      | 679, 115            | Idempotency keys                                                        | B1            |
| E      | 0, 115              | Payment records, whole                                                  | A1            |
| F      | 388, 0              | Payments service, and the path to the bank as far as y 442              | A2            |
| G      | 0, 0                | Ledger model: Mobile app, Transfers service, the top of Wallet accounts | B2            |
| H      | 0, 136              | Ledger model: Transfers service and all of Wallet accounts              | B2            |

Windows B and F show the same node. The camera stops at B when it comes from the left, and at F when it comes from the bank. At 320 px the window is 444 by 442 scene px, and its left edge moves right by at most 80 px.

## Does B1 satisfy this table?

Yes. B1 is the source of every position, name, zone and edge above, and its `[scene]` block in `lessons/b1-idempotency-keys/lesson.toml` matches the Actors and Edges tables line for line. There is no difference to state.

Two things differ between the lessons, and neither is a position:

- B1 declares a sixth actor, `keys`. A1 and A2 declare five and leave its place empty (RP-2).
- B1's break run is the only run so far with 2 rows in Payment records, so only B1 shows the Data rule at y 232.

A1 and A2 take their five actors and six edges from this page unchanged: see [`scenes/a1-anatomy-of-a-payment-request.md`](scenes/a1-anatomy-of-a-payment-request.md) and [`scenes/a2-timeouts-retries-unknown-outcome.md`](scenes/a2-timeouts-retries-unknown-outcome.md).

## Lessons on the outbox model

D1 plays the outbox model (P1-05), not the payment path model. That model has seven actors: the app, the payments service with its two tables, the relay, the broker and one consumer. Each row and each rule here is new; no row or rule above changes.

```text
x:   0     168   200        376          616    792    968      1200
y 64   [ Mobile app ]
         |  ^                                          rule y = 120
y184   [ Payments service ]
y216       :                              [ Notifications ]
           :..................................^  |     rule y = 316
y408                                      [ Message broker ]
y440 [ Wallet ledger ]                        ^  |
y584 [ Outbox ] ===========.                  |  v
y600                       '============> [ Relay ]
```

| Actor id        | Name on the node | Icon               | Zone     | Kind                        | Centre x, y | Box                        | Used by |
| --------------- | ---------------- | ------------------ | -------- | --------------------------- | ----------- | -------------------------- | ------- |
| `app`           | Mobile app       | `mobile-app`       | customer | node                        | 168, 64     | x 32 to 304, y 32 to 96    | D1      |
| `payments`      | Payments service | `payments-service` | services | node                        | 168, 184    | x 32 to 304, y 152 to 216  | D1      |
| `notifications` | Notifications    | `worker`           | services | table, 1 row; a node with 0 | 680, 208    | x 504 to 856, y 148 to 268 | D1      |
| `broker`        | Message broker   | `message-broker`   | data     | queue: a node               | 680, 400    | x 544 to 816, y 368 to 432 | D1      |
| `relay`         | Relay            | `worker`           | data     | node                        | 680, 576    | x 544 to 816, y 544 to 608 | D1      |
| `ledger`        | Wallet ledger    | `ledger`           | data     | T-account, 2 lines          | 200, 432    | x 24 to 376, y 360 to 504  | D1      |
| `outbox`        | Outbox           | `database`         | data     | store, 1 row                | 200, 576    | x 24 to 376, y 516 to 636  | D1      |

| Order | Edge id                   | From, to                           | Route (scene px)                                        | Latency in P1-05 | Travel time (MOT-2) |
| ----- | ------------------------- | ---------------------------------- | ------------------------------------------------------- | ---------------- | ------------------- |
| 1     | `app-to-payments`         | Mobile app to Payments service     | x 160, y 96 to 152                                      | 20 ms            | 360 ms              |
| 2     | `payments-to-app`         | Payments service to Mobile app     | x 176, y 152 to 96                                      | 20 ms            | 360 ms              |
| 3     | `payments-to-broker`      | Payments service to Message broker | x 168 from y 216 to 352; y 352 to x 680; x 680 to y 368 | 20 ms            | 360 ms              |
| 4     | `outbox-to-relay`         | Outbox to Relay                    | y 576 from x 376 to 544                                 | 40 ms            | 400 ms              |
| 5     | `relay-to-broker`         | Relay to Message broker            | x 688, y 544 to 432                                     | 20 ms            | 360 ms              |
| 6     | `broker-to-relay`         | Message broker to Relay            | x 672, y 432 to 544                                     | 20 ms            | 360 ms              |
| 7     | `broker-to-notifications` | Message broker to Notifications    | x 672, y 368 to 268                                     | 20 ms            | 360 ms              |
| 8     | `notifications-to-broker` | Notifications to Message broker    | x 688, y 268 to 368                                     | 20 ms            | 360 ms              |

The rule numbers start at RP-30. The E2 scene (pull request #299) uses RP-18 to RP-22, and RP-23 to RP-29 are free for the E1 scene of the same batch.

- **RP-30** A scene on the outbox model puts Payments service at 168, 184, which is the API gateway's place. This is an exception to RP-2. Mobile app stays at 168, 64 (RP-1), and its pair of rails needs one x (ST-15). The Services rule is at y 116, and at y 120 when Notifications has no row. The exception applies only to a scene that draws no API gateway.
- **RP-31** The two tables of the payments service are "Wallet ledger" at 200, 432 and "Outbox" at 200, 576, in the column of Payment records. They are 12 px apart: two tables of one database. The service writes them in place, so they have no edge from it (ST-17). RP-15 applies: this `ledger` is the outbox model's actor.
- **RP-32** The event column is at x 680: Notifications at y 208, Message broker at y 400 and Relay at y 576. Each of its two pairs is vertical, so a phone window holds a pair with its tags. The broker and the relay are in Data. RP-7 keeps boxes out of x 376 to 824 for the path to core banking; a scene on the outbox model has no such path.
- **RP-33** Row budget: 2 lines in Wallet ledger, 1 row in the Outbox and 1 row in Notifications. So each run has one payment. The Data rule is at y 328, and at y 336 in a run where Wallet ledger has no line. The External parties zone is not drawn.
- **RP-34** A later lesson on the outbox model keeps these seven actors in these places. A second consumer goes right of x 904, which is free in each run of D1. The scene that adds it records it here (RP-10).

Phone windows of the outbox model at 375 px, each 474 by 403 scene px (RSP-5), as the built page ends a step:

| Window | Top-left (scene px) | Shows whole                                          | First used by |
| ------ | ------------------- | ---------------------------------------------------- | ------------- |
| P      | 0, 0                | Mobile app, Payments service                         | D1            |
| Q      | 0, 136              | Payments service, Wallet ledger                      | D1            |
| S      | 483, 89             | Notifications, the broker, the pair between them     | D1            |
| T      | 376, 272            | The broker, the Relay, the pair between them         | D1            |
| Z      | 528, 272            | As T, with the tags of a lost `PUBLISH` at the right | D1            |

The source is the D1 scene ([`scenes/d1-dual-writes-outbox-cdc.md`](scenes/d1-dual-writes-outbox-cdc.md)), which gives the reasons in full.

## Lessons on the limiter model

E2 plays the rate limiter model (P1-08), not the payment path model. That model has four actors: two clients, the API and its table. Each row and each rule here is new; no row or rule above changes.

```text
x:   0     168                    480        656       832    1200
y 64   [ Mobile app ]
         |  ^                                          rule y = 120
y184   [ Open banking API ]
         ^  |                                          rule y = 232
y336     |  |                     [ Client limits ]
         |  v                                          rule y = 424
y488   [ Third-party provider ]
```

| Actor id      | Name on the node     | Icon                   | Zone     | Kind          | Centre x, y | Box                        | Used by |
| ------------- | -------------------- | ---------------------- | -------- | ------------- | ----------- | -------------------------- | ------- |
| `bank-app`    | Mobile app           | `mobile-app`           | customer | node          | 168, 64     | x 32 to 304, y 32 to 96    | E2      |
| `api`         | Open banking API     | `api-gateway`          | services | node          | 168, 184    | x 32 to 304, y 152 to 216  | E2      |
| `limits`      | Client limits        | `database`             | data     | store, 2 rows | 656, 336    | x 480 to 832, y 264 to 408 | E2      |
| `third-party` | Third-party provider | `third-party-provider` | external | node          | 168, 488    | x 32 to 304, y 456 to 520  | E2      |

| Order | Edge id              | From, to                                 | Ports                      | Route (scene px)    | Latency in P1-08 | Travel time (MOT-2) |
| ----- | -------------------- | ---------------------------------------- | -------------------------- | ------------------- | ---------------- | ------------------- |
| 1     | `bank-app-to-api`    | Mobile app to Open banking API           | bottom, top; shifted left  | x 160, y 96 to 152  | 20 ms            | 360 ms              |
| 2     | `api-to-bank-app`    | Open banking API to Mobile app           | top, bottom; shifted right | x 176, y 152 to 96  | 20 ms            | 360 ms              |
| 3     | `third-party-to-api` | Third-party provider to Open banking API | top, bottom; shifted left  | x 160, y 456 to 216 | 20 ms            | 360 ms              |
| 4     | `api-to-third-party` | Open banking API to Third-party provider | bottom, top; shifted right | x 176, y 216 to 456 | 20 ms            | 360 ms              |

The rule numbers start at RP-18, because the B2 scene (pull request #289) uses RP-13 to RP-17.

- **RP-18** A scene on the limiter model puts the API at 168, 184, which is the API gateway's place, with the gateway's icon. This is an exception to RP-2. The API has the gateway's role: it is the first hop from the app. Mobile app stays at 168, 64 (RP-1), and its pair of rails needs one x (ST-15). The Services rule stays at y 120 (RP-9). The model's id of the app is `bank-app`; the name, the icon, the zone and the centre are those of `app`. The exception applies only to a scene that draws no API gateway.
- **RP-19** The table of the limiter model is "Client limits", at 656, 336. It has the y of the R1 tables. Its x is new: the two rails to the third party run at x 160 and x 176, so the table cannot be at x 200. At x 656 a phone window holds the whole table or none of it. The API writes it in place, so it has no edge (ST-17). RP-7 keeps boxes out of x 376 to 824 for the path to core banking; a scene on the limiter model has no such path.
- **RP-20** The third party is "Third-party provider", at 168, 488, in External parties. A pair of rails joins it to the API, so it has the API's x (ST-15), and it is below the API because the app is above. Its box starts at y 456, as the External parties boxes of the shared scene do. It uses a part of the free region "External, left".
- **RP-21** Row budget: 2 rows in Client limits, one for each client, or 1 row for a shared limit. The Data rule is at y 232, or at y 244 with 1 row. The External parties rule is at y 424 in each run.
- **RP-22** A later lesson on the limiter model keeps these four actors in these places. A new actor goes right of x 880, which is free in each run of E2, and the scene that adds it records it here (RP-10).

Phone windows of the limiter model at 375 px, each 474 by 403 scene px (RSP-5), as the built page ends a step:

| Window | Top-left (scene px) | Shows whole                                | First used by |
| ------ | ------------------- | ------------------------------------------ | ------------- |
| I      | 0, 0                | Mobile app, the API                        | E2            |
| J      | 0, 135              | The API, the third party, both lower rails | E2            |
| K      | 419, 135            | Client limits                              | E2            |

The source is the E2 scene ([`scenes/e2-rate-limiting-open-banking.md`](scenes/e2-rate-limiting-open-banking.md)), which gives the reasons in full.

## Lessons on the breaker model

E1 plays the circuit breaker model (P1-07), not the payment path model. That model has no API gateway. It has two systems that the payments service calls, and four actors with no edge: three pools and the breaker. Each row and each rule here is new; no row or rule above changes.

```text
x:   0        200                     720           1040     1200
y 64                               [ Mobile app ]
                                        |  ^            rule y = 120
y224 [ Wallet ledger ] <=========> [ Payments service ]
y264                                    |  ^             [ Shared pool ] or [ Core banking pool ]
y352 [ Wallet pool ]                    |  ^             [ Circuit breaker ]
                                        v  |            rule y = 408
y536                          [ Core banking ledger ]
```

| Actor id       | Name on the node    | Icon               | Zone     | Kind               | Centre x, y | Box at its tallest          | Used by |
| -------------- | ------------------- | ------------------ | -------- | ------------------ | ----------- | --------------------------- | ------- |
| `app`          | Mobile app          | `mobile-app`       | customer | node               | 720, 64     | x 584 to 856, y 32 to 96    | E1      |
| `wallet`       | Wallet ledger       | `ledger`           | services | T-account, 2 lines | 200, 224    | x 24 to 376, y 152 to 296   | E1      |
| `payments`     | Payments service    | `payments-service` | services | node               | 720, 224    | x 584 to 856, y 192 to 256  | E1      |
| `shared-pool`  | Shared pool         | `worker`           | services | node               | 1040, 264   | x 904 to 1176, y 232 to 296 | E1      |
| `wallet-pool`  | Wallet pool         | `worker`           | services | node               | 200, 352    | x 64 to 336, y 320 to 384   | E1      |
| `core-pool`    | Core banking pool   | `worker`           | services | node               | 1040, 264   | x 904 to 1176, y 232 to 296 | E1      |
| `breaker`      | Circuit breaker     | `worker`           | services | node               | 1040, 352   | x 904 to 1176, y 320 to 384 | E1      |
| `core-banking` | Core banking ledger | `core-banking`     | external | T-account, 4 lines | 720, 536    | x 544 to 896, y 440 to 632  | E1      |

| Order | Edge id              | From, to                                | Ports                      | Route (scene px)    | Latency in P1-07 | Travel time (MOT-2) |
| ----- | -------------------- | --------------------------------------- | -------------------------- | ------------------- | ---------------- | ------------------- |
| 1     | `app-to-payments`    | Mobile app to Payments service          | bottom, top; shifted left  | x 712, y 96 to 192  | 10 ms            | 340 ms              |
| 2     | `payments-to-app`    | Payments service to Mobile app          | top, bottom; shifted right | x 728, y 192 to 96  | 10 ms            | 340 ms              |
| 3     | `payments-to-wallet` | Payments service to Wallet ledger       | left, right; shifted up    | y 216, x 584 to 376 | 20 ms            | 360 ms              |
| 4     | `wallet-to-payments` | Wallet ledger to Payments service       | right, left; shifted down  | y 232, x 376 to 584 | 20 ms            | 360 ms              |
| 5     | `payments-to-core`   | Payments service to Core banking ledger | bottom, top; shifted left  | x 712, y 256 to 440 | 20 ms            | 360 ms              |
| 6     | `core-to-payments`   | Core banking ledger to Payments service | top, bottom; shifted right | x 728, y 440 to 256 | 20 ms            | 360 ms              |

The rule numbers start at RP-23, because the E2 scene (pull request #299) uses RP-18 to RP-22.

- **RP-23** A scene on the breaker model puts Mobile app, Payments service and Core banking ledger in one column at x 720, and Payments service at y 224. This is an exception to RP-1 for these three actors; their names, icons and zones do not change. The payments service has three pairs of rails, so one partner is above it, one is below it, and one is on its row (ST-15). The partner on the row is a T-account, so the row is at y 224 to keep the Services rule at y 120 (RP-9). The row needs 208 px for the packets at rest, so the column is at x 720 and not at x 648.
- **RP-24** The wallet is "Wallet ledger", at 200, 224, in Services: it is the firm's own system, and it shows `Dr` and `Cr` (ST-12). Core banking stays in External parties (RP-5).
- **RP-25** An actor that shows only a state word is a node with no rail. Core banking pool and Circuit breaker are right of the rails to core banking, one above the other. Shared pool has the place of Core banking pool, because no run draws both. Wallet pool is under Wallet ledger.
- **RP-26** Row budget: 2 lines in Wallet ledger and 4 lines in Core banking ledger. The External parties rule is at y 408, and at y 432 in a run that posts one account payment.
- **RP-27** A later lesson on the breaker model (E5) keeps these eight actors in these places. No region of the Services zone is free; a new actor needs a change to this section (RP-10).

Phone windows of the breaker model at 375 px, each 474 by 403 scene px (RSP-5), as the built page ends a step:

| Window | Top-left (scene px) | Shows whole                                   | First used by |
| ------ | ------------------- | --------------------------------------------- | ------------- |
| L      | 483, 0              | Mobile app, Payments service, the upper rails | E1            |
| N      | 483, 272            | Core banking ledger                           | E1            |

The source is the E1 scene ([`scenes/e1-circuit-breaker-bulkhead.md`](scenes/e1-circuit-breaker-bulkhead.md)), which gives the reasons in full.

## Lessons on the reconciliation model

G1 plays the reconciliation model (P1-09), not the payment path model. That model has no app, no API gateway and no core banking. It has the payments service with its ledger, an external processor, the reconciler and the table of breaks. The scene adds no actor to those of the model. Each row and each rule here is new; no row or rule above changes.

```text
x:   0     200       520            832                    1200
y 64            [ Payments service ]   [ Reconciler ]
                  |    |                     ^        rule y = 112
y240 [ Ledger ] <-'    |                     :
y440 [ Breaks ]        |                     :        rule y = 552
y616                   '-------------> [ Payment processor ]
```

| Actor id     | Name on the node  | Icon               | Zone     | Kind               | Centre x, y | Box at its tallest         | Used by |
| ------------ | ----------------- | ------------------ | -------- | ------------------ | ----------- | -------------------------- | ------- |
| `payments`   | Payments service  | `payments-service` | services | node               | 520, 64     | x 384 to 656, y 32 to 96   | G1      |
| `reconciler` | Reconciler        | `worker`           | services | node               | 832, 64     | x 696 to 968, y 32 to 96   | G1      |
| `ledger`     | Ledger            | `ledger`           | data     | T-account, 4 lines | 200, 240    | x 24 to 376, y 144 to 336  | G1      |
| `breaks`     | Breaks            | `database`         | data     | store, 3 rows      | 200, 440    | x 24 to 376, y 356 to 524  | G1      |
| `processor`  | Payment processor | `acquirer`         | external | node               | 832, 616    | x 696 to 968, y 584 to 648 | G1      |

| Order | Edge id                   | From, to                              | Route (scene px)                                       | Latency in P1-09 | Travel time (MOT-2) |
| ----- | ------------------------- | ------------------------------------- | ------------------------------------------------------ | ---------------- | ------------------- |
| 1     | `payments-to-processor`   | Payments service to Payment processor | x 520 from y 96 to 568; y 568 to x 832; x 832 to y 584 | 20 ms            | 360 ms              |
| 2     | `payments-to-ledger`      | Payments service to Ledger            | x 520 from y 96 to 128; y 128 to x 200; x 200 to y 144 | 20 ms            | 360 ms              |
| 3     | `processor-to-reconciler` | Payment processor to Reconciler       | x 832, y 584 to 96                                     | 20 ms            | 360 ms              |

The rule numbers start at RP-35. RP-28 and RP-29 stay free.

- **RP-35** A scene on the reconciliation model puts Payments service at 520, 64. This is an exception to RP-1. The model has two rails that cross the Data zone, and each needs an x clear of both tables. Ledger and Breaks are one above the other at x 200, so that one phone window can hold a posting and its row. The two tables need the full height, so Services is the first row. The row of Mobile app stays empty (RP-2).
- **RP-36** The table of the payments service is "Ledger", at 200, 240, in the column of Payment records. It shows `Dr` and `Cr` in each run, so it has the word "ledger" (ST-12). RP-15 applies: this `ledger` is the reconciliation model's actor.
- **RP-37** The statement column is at x 832: Reconciler at y 64 and Payment processor at y 616, with one straight rail. The processor is in External parties.
- **RP-38** The table of the reconciler is "Breaks", at 200, 440, under Ledger. The reconciler writes Breaks and Ledger in place, so neither has an edge from it (ST-17). RP-7 keeps boxes out of x 376 to 824 for the path to core banking; a scene on the reconciliation model has no such path.
- **RP-39** A scene on the reconciliation model has no node for the auditor. The model has no auditor and no message to one, so no step can light such a node. The EVIDENCE card names the auditor. The space left of x 648 in External parties stays free.
- **RP-40** Row budget: 4 lines in Ledger, then a `+n` count, and 3 rows in Breaks. The Data rule is at y 112 and the External parties rule at y 552 in each run. The Services rule is not drawn, because Services is the first zone with a box.
- **RP-41** A later lesson on the reconciliation model (F10, K4) keeps these five actors in these places. A new actor goes in the row of Mobile app, which is free in each run of G1, or left of x 384 in External parties. The scene that adds it records it here (RP-10).

Phone windows of the reconciliation model at 375 px, each 474 by 403 scene px (RSP-5), as the built page ends a step:

| Window | Top-left (scene px) | Shows whole                | First used by |
| ------ | ------------------- | -------------------------- | ------------- |
| U      | 0, 39               | Ledger                     | G1            |
| V      | 672, 0              | Reconciler                 | G1            |
| W      | 0, 239              | Breaks with 3 rows         | G1            |
| X      | 0, 114              | Ledger, Breaks with no row | G1            |
| Y      | 0, 125              | Ledger, Breaks with 2 rows | G1            |

The source is the G1 scene ([`scenes/g1-reconciliation.md`](scenes/g1-reconciliation.md)), which gives the reasons in full.

## Lessons on the isolation model

B3 plays the isolation model (P1-04), not the payment path model. That model has five actors: two channels, the payments service and two stores. It has no API gateway. Each rule here is for this model only; no row or rule above changes. The places are measured on the built page of B3.

```text
x:   0  24   64      336 376           608 704      960 976   1200
y 64         [ Mobile app ]                [ Online banking ]
                 |  ^                            |  ^
                 v  |                            |  |  rule y = 156
y296    [ Payments service ] <-------------------+  |
                             -----------------------+
                                                       rule y = 424
y528    [ Wallet database ]
y552                                 [ Wallet ledger ]
```

| Actor id         | Name on the node | Icon               | Zone     | Kind                | Centre x, y | Box at its tallest     | Used by |
| ---------------- | ---------------- | ------------------ | -------- | ------------------- | ----------- | ---------------------- | ------- |
| `app`            | Mobile app       | `mobile-app`       | customer | node                | 200, 64     | 64 to 336, 32 to 96    | B3      |
| `online-banking` | Online banking   | `browser`          | customer | node                | 840, 64     | 704 to 976, 32 to 96   | B3      |
| `payments`       | Payments service | `payments-service` | services | table, 4 rows       | 200, 296    | 24 to 376, 188 to 404  | B3      |
| `accounts`       | Wallet database  | `database`         | data     | store, up to 2 rows | 200, 528    | 24 to 376, 456 to 600  | B3      |
| `ledger`         | Wallet ledger    | `ledger`           | data     | T-account, 4 lines  | 784, 552    | 608 to 960, 456 to 648 | B3      |

| Order | Edge id                      | From, to                           | Route (scene px)                                | Latency in P1-04 |
| ----- | ---------------------------- | ---------------------------------- | ----------------------------------------------- | ---------------- |
| 1     | `app-to-payments`            | Mobile app to Payments service     | x 192, y 96 to 188                              | 20 ms            |
| 2     | `payments-to-app`            | Payments service to Mobile app     | x 208, y 188 to 96                              | 20 ms            |
| 3     | `online-banking-to-payments` | Online banking to Payments service | x 832 from y 96 to 288; y 288 from x 832 to 376 | 20 ms            |
| 4     | `payments-to-online-banking` | Payments service to Online banking | y 304 from x 376 to 848; x 848 from y 304 to 96 | 20 ms            |

- **RP-42** A scene on the isolation model puts Mobile app at 200, 64, above Payments service at 200, 296. Their rails are then straight, and one phone window holds both. This is an exception to RP-1 and RP-13.
- **RP-43** Online banking is at 840, 64, the height of Mobile app: it is a second channel of the same customer. Its pair of rails has one bend and enters the side of the service (NEP-18 rule 3c). Further left, a phone window on it cuts the amount of a request at rest.
- **RP-44** "Wallet database" is at 200, 528 and "Wallet ledger" is at 784, 552, so a window of 768 px holds it. The service writes both in place, so they have no edge (ST-17).
- **RP-45** Row budget: 4 rows in 2 tables in Payments service, 2 rows in Wallet database and 4 lines in Wallet ledger. The service holds what each transaction read and wrote, because a database has no table with those rows. The vertical budget is full (ST-8): Wallet ledger ends at y 648 of 651.
- **RP-46** A later lesson on the isolation model keeps these five actors in these places. The free space is between x 400 and x 640, below y 300.

At 375 px the window is 474 by 403 scene px (RSP-5). No window holds both channels.

The source is the B3 scene ([`scenes/b3-isolation-levels-and-balances.md`](scenes/b3-isolation-levels-and-balances.md)), which gives the reasons and the measured results in full.

## Lessons on the saga model

D3 plays the saga model (P1-06), not the payment path model. That model has six actors: the app, the transfers service, two wallet services and two tables. Each row and each rule here is new; no row or rule above changes. The places are measured on a local build of the D3 page, with the model of P1-06 slice 2.

```text
x:   0  24      376         648    784    920          1200
y 64                          [ Mobile app ]
                                  |  ^                 rule y = 116
y208 [ Sender wallet ] <====== [ Transfers service ]
                    ======>       |  ^
y344                          [ Receiver wallet ]
                                                       rule y = 424
y552 [ Wallet ledger ]
y560                          [ Saga log ]
```

| Actor id    | Name on the node  | Icon               | Zone     | Kind                        | Centre x, y | Box at its tallest         | Used by |
| ----------- | ----------------- | ------------------ | -------- | --------------------------- | ----------- | -------------------------- | ------- |
| `app`       | Mobile app        | `mobile-app`       | customer | node                        | 784, 64     | x 648 to 920, y 32 to 96   | D3      |
| `transfers` | Transfers service | `payments-service` | services | node                        | 784, 208    | x 648 to 920, y 176 to 240 | D3      |
| `sender`    | Sender wallet     | `payments-service` | services | table, 1 row                | 200, 208    | x 24 to 376, y 148 to 268  | D3      |
| `receiver`  | Receiver wallet   | `payments-service` | services | table, 1 row; a node with 0 | 784, 344    | x 608 to 960, y 284 to 404 | D3      |
| `saga-log`  | Saga log          | `database`         | data     | store, 1 row                | 784, 560    | x 608 to 960, y 500 to 620 | D3      |
| `ledger`    | Wallet ledger     | `ledger`           | data     | T-account, 4 lines          | 200, 552    | x 24 to 376, y 456 to 648  | D3      |

| Order | Edge id                 | From, to                             | Route (scene px)    | Latency in P1-06 | Travel time (MOT-2) |
| ----- | ----------------------- | ------------------------------------ | ------------------- | ---------------- | ------------------- |
| 1     | `app-to-transfers`      | Mobile app to Transfers service      | x 776, y 96 to 176  | 20 ms            | 360 ms              |
| 2     | `transfers-to-app`      | Transfers service to Mobile app      | x 792, y 176 to 96  | 20 ms            | 360 ms              |
| 3     | `transfers-to-sender`   | Transfers service to Sender wallet   | y 200, x 648 to 376 | 20 ms            | 360 ms              |
| 4     | `sender-to-transfers`   | Sender wallet to Transfers service   | y 216, x 376 to 648 | 20 ms            | 360 ms              |
| 5     | `transfers-to-receiver` | Transfers service to Receiver wallet | x 776, y 240 to 284 | 20 ms            | 360 ms              |
| 6     | `receiver-to-transfers` | Receiver wallet to Transfers service | x 792, y 284 to 240 | 20 ms            | 360 ms              |

The rule numbers start at RP-50. The B3 scene uses RP-42 to RP-46.

- **RP-50** A scene on the saga model puts Mobile app at 784, 64 and Transfers service at 784, 208. This is an exception to RP-1 and RP-13. The transfers service has three pairs of rails, and each pair needs one x or one y (ST-15). So one wallet is beside the service and one is below it. The rail to the wallet below is 44 px long (RP-52). Its two packets at rest are side by side, and they need the free space right of the column. With the column at x 200, the renderer put a packet on a table and on the `CRASHED` chip. With the column at x 760, the phone window cut a latency label (RSP-10).
- **RP-51** Sender wallet is at 200, 208, left of Transfers service, with a rail of 272 px. Its `CRASHED` chip is far from each packet at rest. Receiver wallet is at 784, 344, below Transfers service: it has no chip in D3.
- **RP-52** The vertical budget is full (ST-8): 32 + 64 + 48 + 256 + 48 + 192 = 640 of 651. Sender wallet is a table, so its top is 28 px above the top of Transfers service. Thus Transfers service is at y 208, not at 184, and the rail to Receiver wallet has 44 px. On the 8 px grid, no longer rail fits above a ledger of four lines.
- **RP-53** "Wallet ledger" is at 200, 552, below Sender wallet, and "Saga log" is at 784, 560, below Receiver wallet. The services write both in place, so neither has an edge (ST-17). At 768 px the window ends at y 561: the saga log at y 560 shows its name whole there.
- **RP-54** Row budget: 1 row in each of Sender wallet, Receiver wallet and Saga log, and 4 lines in Wallet ledger. So each run has one transfer. The rules follow ID-11 and are not measured: the Services rule is at y 116 when Sender wallet has its row, and the Data rule is at y 424 when the ledger has four lines. The External parties zone is not drawn.
- **RP-55** A later scene on the saga model keeps these six actors in these places. The packets at rest of the two rails of the column go as far as x 1178, between y 114 and y 304 (measured). So the free regions are: right of x 984 below y 320, and x 400 to 584 from y 292 to y 404. A new actor goes there, and this page records it (RP-10). The broker of the choreographed form (P1-06 slice 2) has no place in this scene. The [D3 scene](scenes/d3-saga-for-transfers.md#the-choreographed-run) says why.

Phone windows of the saga model at 375 px, each 474 by 403 scene px (RSP-5), as the built page ends a step:

| Window | Top-left (scene px) | Shows whole                                          | First used by |
| ------ | ------------------- | ---------------------------------------------------- | ------------- |
| SA     | 563, 0              | Mobile app, Transfers service, Receiver wallet       | D3            |
| SB     | 547, 89             | Transfers service, Receiver wallet, the pair between | D3            |
| SC     | 547, 268            | Receiver wallet, Saga log                            | D3            |
| SD     | 0, 0                | Sender wallet. Each still step ends here             | D3            |
| SE     | 481, 7              | Mobile app, Transfers service                        | D3            |

The source is the D3 scene ([`scenes/d3-saga-for-transfers.md`](scenes/d3-saga-for-transfers.md)), which gives the reasons in full.

## Lessons on the decimals model

B7 plays the decimals model (P1-73). That model has four actors: the calculator, the payments service, the ledger and the control. Each row here is new; no row or rule above changes. The places are measured on a local build of the B7 page.

| Actor id     | Name on the node | Icon               | Zone | Kind               | Centre x, y | Box at its tallest         | Used by |
| ------------ | ---------------- | ------------------ | ---- | ------------------ | ----------- | -------------------------- | ------- |
| `control`    | Reconciler       | `worker`           | data | node               | 744, 472    | x 608 to 880, y 440 to 504 | B7      |
| `payments`   | Payments service | `payments-service` | data | node               | 216, 80     | x 80 to 352, y 48 to 112   | B7      |
| `calculator` | Fee service      | `database`         | data | table, 4 rows      | 216, 272    | x 40 to 392, y 176 to 368  | B7      |
| `ledger`     | Fee ledger       | `ledger`           | data | T-account, 4 lines | 744, 272    | x 568 to 920, y 176 to 368 | B7      |

- **RP-56** The four boxes are 880 by 456 scene px. So they fit, with their messages at rest, in the window at 768 px (997 by 561).
- **RP-57** The control is straight below the ledger, and the payments service is straight above the fee service. So each rail is one straight line. At 375 px one window holds the ledger and the control, and one window holds the other two.
- **RP-58** All four actors are in the zone Data, because the lesson does not teach a zone boundary (ST-10). With the services in their own zone, a box of Services is beside a box of Data, and ID-10 refuses that.

The [B7 scene](scenes/b7-decimals-and-rounding-in-ledgers.md) has the edges and the reason for each place.

## Lessons on two databases

C1 and C2 play the replication and the consistency models (P1-36). The two models have the same four actors. Each row here is new; no row or rule above changes. The places are measured on a local build of the two pages.

| Actor id   | Name on the node | Icon               | Zone     | Kind               | Centre x, y | Box at its tallest         | Used by |
| ---------- | ---------------- | ------------------ | -------- | ------------------ | ----------- | -------------------------- | ------- |
| `app`      | Mobile app       | `mobile-app`       | customer | node               | 200, 64     | x 64 to 336, y 32 to 96    | C1, C2  |
| `payments` | Payments service | `payments-service` | services | node               | 200, 232    | x 64 to 336, y 200 to 264  | C1      |
| `payments` | Payments service | `payments-service` | services | node               | 200, 208    | x 64 to 336, y 176 to 240  | C2      |
| `primary`  | Primary, zone A  | `database`         | data     | table, 1 to 2 rows | 200, 496    | x 24 to 376, y 424 to 568  | C1      |
| `primary`  | Primary, zone A  | `database`         | data     | table, 1 row       | 200, 480    | x 24 to 376, y 420 to 540  | C2      |
| `replica`  | Replica, zone B  | `database`         | data     | table, 0 to 2 rows | 784, 496    | x 608 to 960, y 424 to 568 | C1      |
| `replica`  | Replica, zone B  | `database`         | data     | table, 1 row       | 784, 480    | x 608 to 960, y 420 to 540 | C2      |

- **RP-59** Payments service and the two databases have an edge pair between each two of them. The pair to Replica, zone B has one bend (NEP-18 rule 3a). The other pairs are straight.
- **RP-60** In C1 the y places are 64, 232 and 496, and each one is at a limit. At 375 px one window holds Payments service and a database, and the top window holds no part of a database. In C2 they are 64, 208 and 480, so that the window at 375 px shows the badge "lost" of a message to Primary database.

The [C1 scene](scenes/c1-replication-and-rpo.md) has the edges and the reason for each place.

## Lessons on the event format model

D7 plays the event format model (P1-270). It has seven actors, and no run has all of them. Each row here is new; no row or rule above changes. The places are measured on a local build of the page. The rule numbers start at RP-70: the scenes of the same batch (G3, G4) take the numbers from RP-61.

| Actor id      | Name on the node | Icon               | Zone     | Kind               | Centre x, y | Box at its tallest         | Used by |
| ------------- | ---------------- | ------------------ | -------- | ------------------ | ----------- | -------------------------- | ------- |
| `registry`    | Schema registry  | `database`         | services | table, 2 rows      | 200, 128    | x 24 to 376, y 56 to 200   | D7      |
| `fees`        | Fee service      | `worker`           | services | table, 3 or 4 rows | 752, 128    | x 576 to 928, y 32 to 224  | D7      |
| `payments`    | Payments service | `payments-service` | services | node               | 200, 336    | x 64 to 336, y 304 to 368  | D7      |
| `broker`      | Message broker   | `message-broker`   | services | table, 1 or 2 rows | 752, 336    | x 576 to 928, y 264 to 408 | D7      |
| `fee-records` | Fee records      | `database`         | data     | table, 1 row       | 752, 520    | x 576 to 928, y 460 to 580 | D7      |

- **RP-70** The layout is that of D1 (RP-30 to RP-32): Payments service is at the left, and the event path is one column at the right, with the reader above the broker. The column is at x 752. Fee service and the broker are tables. At 375 px the window on a lost `GET` is 474 px wide: it then has the chip of Payments service and the key of the log row whole.
- **RP-71** Schema registry is above Payments service and left of Fee service. So each of the 3 pairs of rails is straight, and the rail from Payments service to the broker is one straight line.
- **RP-72** The rail between Fee service and the broker is 52 px long when the broker has 1 row. With more, the window at 375 px does not hold the two tables whole. So each run has 1 payment, and a step has 2 packets at most at rest on that rail.

The [D7 scene](scenes/d7-data-formats.md) has the edges and the reason for each place.

## Lessons on the queue and log model

D2 plays the queue and log model (P1-100). It has six actors. Each row here is new; no row or rule above changes. The places are measured on a local build of the page.

| Actor id       | Name on the node | Icon               | Zone | Kind               | Centre x, y | Box at its tallest         | Used by |
| -------------- | ---------------- | ------------------ | ---- | ------------------ | ----------- | -------------------------- | ------- |
| `payments`     | Payments service | `payments-service` | data | node               | 200, 64     | x 64 to 336, y 32 to 96    | D2      |
| `worker-1`     | Worker 1         | `worker`           | data | node               | 848, 280    | x 712 to 984, y 248 to 312 | D2      |
| `broker`       | Message broker   | `message-broker`   | data | table, 1 to 3 rows | 200, 280    | x 24 to 376, y 196 to 364  | D2      |
| `worker-2`     | Worker 2         | `worker`           | data | node               | 200, 544    | x 64 to 336, y 512 to 576  | D2      |
| `ledger`       | Wallet ledger    | `ledger`           | data | T-account, 4 lines | 808, 128    | x 632 to 984, y 32 to 224  | D2      |
| `dead-letters` | Dead letters     | `database`         | data | table, 1 row       | 712, 496    | x 536 to 888, y 436 to 556 | D2      |

- **RP-73** The event path is one column at x 200: Payments service, the broker, worker 2. Worker 1 is in the row of the broker, at its right. So each of the 3 pairs of rails is straight. This place of Payments service is an exception to RP-1, as in RP-30.
- **RP-74** Each box ends at x 984 or before. The window at 768 px is 997 px wide, so it has each box. At 375 px the home window is 474 by 403 px: it has Payments service and the full broker table.
- **RP-75** Dead letters is below the row of the broker. The bend of its rail is at y 420, between the broker with 3 rows (y 364) and worker 2. At x 712 the tags of a packet on this rail end before x 997.
- **RP-76** The broker has 3 rows at most, and the ledger has 4 lines at most. So a run has 3 payments with no reversal, or 1 payment and its reversal.

The [D2 scene](scenes/d2-queues-and-logs.md) has the edges and the reason for each place.

## Lessons on the holds model

B5 plays the holds model (P1-39). It has six actors. Each row here is new; no row or rule above changes. The places are measured on a local build of the page.

| Actor id        | Name on the node | Icon               | Zone     | Kind               | Centre x, y | Box at its tallest         | Used by |
| --------------- | ---------------- | ------------------ | -------- | ------------------ | ----------- | -------------------------- | ------- |
| `ledger`        | Account ledger   | `ledger`           | data     | table, 3 or 4 rows | 200, 376    | x 24 to 376, y 280 to 472  | B5      |
| `merchant`      | Merchant         | `merchant-device`  | external | node               | 200, 592    | x 64 to 336, y 560 to 624  | B5      |
| `app`           | Mobile app       | `mobile-app`       | customer | node               | 784, 64     | x 648 to 920, y 32 to 96   | B5      |
| `processor`     | Card processor   | `card-network`     | external | node               | 784, 592    | x 648 to 920, y 560 to 624 | B5      |
| `authorisation` | Authorisation    | `payments-service` | data     | node               | 784, 376    | x 648 to 920, y 344 to 408 | B5      |
| `sweeper`       | Hold sweeper     | `scheduler`        | data     | node               | 200, 176    | x 64 to 336, y 144 to 208  | B5      |

- **RP-77** The scene has 2 columns: the sweeper, the ledger and the merchant at x 200, and the app, the authorisation service and the card processor at x 784. The ledger and the authorisation service are one row, and the merchant and the card processor are one row. So each of the 4 pairs of rails is straight.
- **RP-78** The rail between the ledger and the authorisation service is 272 px long. So the 2 packets and their tags are apart.
- **RP-79** The capture enters the bottom of the ledger, and the release of the sweeper enters its top. So their amount tags are in the window of a phone. The bend of the capture rail is between the ledger and the merchant.
- **RP-80** The merchant is 216 px below the ledger. So at 375 px the window that has the full ledger has the full chip of the merchant (RSP-10).
- **RP-81** The ledger has 4 rows at most: `ledger`, `held`, `available` and the hold `auth-1`. So a run has one authorisation.

The [B5 scene](scenes/b5-holds-and-available-balance.md) has the edges and the reason for each place.

## Lessons on the stand-in model

E5 plays the stand-in model (P1-101). It has six actors. Each row here is new. RP-5 has one exception (RP-83). The places are measured on a local build of the page.

| Actor id       | Name on the node    | Icon               | Zone     | Kind               | Centre x, y | Box at its tallest         | Used by |
| -------------- | ------------------- | ------------------ | -------- | ------------------ | ----------- | -------------------------- | ------- |
| `terminal`     | Card terminal       | `merchant-device`  | customer | node               | 200, 64     | x 64 to 336, y 32 to 96    | E5      |
| `payments`     | Payments service    | `payments-service` | services | node               | 200, 200    | x 64 to 336, y 168 to 232  | E5      |
| `core-banking` | Core banking ledger | `core-banking`     | data     | table, 1 row       | 200, 432    | x 24 to 376, y 372 to 492  | E5      |
| `stand-in`     | Stand-in service    | `worker`           | data     | node               | 808, 432    | x 672 to 944, y 400 to 464 | E5      |
| `log`          | Stand-in log        | `database`         | data     | table, 0 to 2 rows | 200, 576    | x 24 to 376, y 504 to 648  | E5      |
| `limits`       | Stand-in limits     | `database`         | data     | table, 2 rows      | 784, 568    | x 608 to 960, y 496 to 640 | E5      |

- **RP-82** The scene has 2 columns, from x 24 to x 960. So the window at 768 px has each box whole. The terminal, the payments service and core banking are one column at x 200, and the stand-in service is in the row of core banking, at x 808. So at 375 px the window that follows it has the 2 rows of the limits whole. The pair of the payments service and the stand-in service has one bend (NEP-18 rule 3a), and each other pair is straight.
- **RP-83** Core banking is in Data, not in External parties. This is an exception to RP-5. In E5 the bank operates each system but the terminal, and the stand-in service and its 2 stores are beside core banking. In External parties, core banking must be below the 2 stores. Then at 375 px, no window has the payments service and the balance.
- **RP-84** The payments service is 72 px below the terminal, and core banking is 140 px below the payments service. So 2 packets on the first rail and 4 packets on the second rail cover no state chip.
- **RP-85** The limits store names its columns: `limit` and `used`. The log has 2 rows at most. So a run has 2 stand-in approvals at most.

The [E5 scene](scenes/e5-stand-in-processing.md) has the edges and the reason for each place.

## Lessons on the caching model

C4 plays the caching model (P1-38). It has five actors. Each row here is new; no row or rule above changes. The places are measured on a local build of the page.

| Actor id          | Name on the node | Icon               | Zone     | Kind               | Centre x, y | Box at its tallest         | Used by |
| ----------------- | ---------------- | ------------------ | -------- | ------------------ | ----------- | -------------------------- | ------- |
| `app`             | Mobile app       | `mobile-app`       | customer | node               | 200, 64     | x 64 to 336, y 32 to 96    | C4      |
| `payments`        | Payments service | `payments-service` | services | node               | 200, 240    | x 64 to 336, y 208 to 272  | C4      |
| `cache`           | Balance cache    | `cache`            | services | table, 1 or 4 rows | 784, 240    | x 608 to 960, y 144 to 336 | C4      |
| `ledger`          | Wallet ledger    | `ledger`           | data     | table, 1 or 4 rows | 200, 480    | x 24 to 376, y 384 to 576  | C4      |
| `standing-orders` | Standing orders  | `scheduler`        | data     | node               | 784, 480    | x 648 to 920, y 448 to 512 | C4      |
| `gateway`         | API gateway      | `api-gateway`      | services | node               | 680, 240    | x 544 to 816, y 208 to 272 | C4      |
| `keys`            | Key cache        | `cache`            | data     | table, 1 row       | 680, 480    | x 504 to 856, y 420 to 540 | C4      |

- **RP-86** The scene has 2 columns, from x 24 to x 960. So the window at 768 px has each box whole. The app, the payments service and the ledger are one column at x 200. The cache is in the row of the payments service, and the job is in the row of the ledger. So each rail is straight: 3 pairs, and the one rail of the job.
- **RP-87** The cache is in Services, not in Data. It is a part of the payments service and not a book of record. The cache with 4 rows starts 48 px below the app, and the ledger with 4 rows starts 48 px below the cache (ID-10).
- **RP-88** Each level rail is 272 px long, so a packet with an amount tag and a key tag has room (ST-18). The job has a rail to the ledger and no rail to the cache.
- **RP-89** At 375 px, one window of 384 by 400 px holds the payments service and the ledger with 4 rows. A second one holds the cache with 4 rows and the job. So the table that changes is whole in its window.
- **RP-95** The gateway and the key cache cover the places of the balance cache and the job. This is permitted because no run has both (CMP-4). At x 680, the tags of a packet at the gateway are whole in the window at 768 px.

The [C4 scene](scenes/c4-caching-what-must-never-be-cached.md) has the edges and the reason for each place.

## Lessons on the inbox model

D4 plays the inbox model (P1-100). It has six actors. Each row here is new; no row or rule above changes. The places are those of the built page.

| Actor id        | Name on the node | Icon               | Zone     | Kind              | Centre x, y | Box at its tallest         | Used by |
| --------------- | ---------------- | ------------------ | -------- | ----------------- | ----------- | -------------------------- | ------- |
| `app`           | Mobile app       | `mobile-app`       | customer | node              | 168, 64     | x 32 to 304, y 32 to 96    | D4      |
| `wallet`        | Wallet service   | `payments-service` | data     | node              | 168, 208    | x 32 to 304, y 176 to 240  | D4      |
| `broker`        | Message broker   | `message-broker`   | data     | table, 1 row      | 808, 208    | x 632 to 984, y 148 to 268 | D4      |
| `notifications` | Notifications    | `worker`           | data     | table, 0 or 1 row | 808, 416    | x 632 to 984, y 356 to 476 | D4      |
| `ledger`        | Wallet ledger    | `database`         | data     | table, 1 row      | 200, 448    | x 24 to 376, y 388 to 508  | D4      |
| `inbox`         | Inbox            | `database`         | data     | table, 1 row      | 200, 584    | x 24 to 376, y 524 to 644  | D4      |

- **RP-90** The scene has 2 columns, from x 24 to x 984. So the window at 768 px, which is 997 px wide, has each box. The app and the wallet service are at x 168, the place of the app in the shared scene (RP-1). The ledger and the inbox are below them, at x 200. The broker is in the row of the service. So the 2 pairs of rails are straight.
- **RP-91** The app is in Customer, and each other box is in Data (ST-10). The broker must be in the row of the service, and the 2 tables are below the service. The top of the broker is 52 px below the app (ID-10).
- **RP-92** The rail to Notifications has 2 bends, 16 px above that box: at y 340 with its row, and at y 368 with no row. The broker ends at y 268, and the ledger starts at y 388. So the rail is 72 px or more from the broker and 20 px or more from the ledger. The 2 tags below an `EVENT` have room above the rail.
- **RP-93** The service and the ledger are 332 px high together, and the ledger and the inbox are 256 px. At 375 px the window is 442 px high, so it holds each of the 2 groups with 16 px around them. It does not hold the 3 boxes together: they are 468 px high.
- **RP-94** Each table has one row. The ledger names its columns, `credits` and `balance`, and the broker names `amount` and `sent`. The last column is at the right edge, so a new balance has the place of the old one. A run has one deposit.

The [D4 scene](scenes/d4-inbox-idempotent-consumer.md) has the edges and the reason for each place.

## Lessons on the partitioning model

C3 plays the partitioning model (P1-38). It has seven actors, and a run has four or five of them. Each row here is new; no row or rule above changes. The places are those of the built page.

| Actor id            | Name on the node  | Icon               | Zone     | Kind               | Centre x, y | Box at its tallest          | Used by |
| ------------------- | ----------------- | ------------------ | -------- | ------------------ | ----------- | --------------------------- | ------- |
| `app`               | Mobile app        | `mobile-app`       | customer | node               | 520, 64     | x 384 to 656, y 32 to 96    | C3      |
| `payments`          | Payments service  | `payments-service` | data     | node               | 520, 336    | x 384 to 656, y 304 to 368  | C3      |
| `partition-1`       | Partition 1       | `database`         | data     | table, 1 or 2 rows | 200, 216    | x 24 to 376, y 144 to 288   | C3      |
| `partition-2`       | Partition 2       | `database`         | data     | table, 3 or 4 rows | 1000, 336   | x 824 to 1176, y 240 to 432 | C3      |
| `partition-3`       | Partition 3       | `database`         | data     | table, 2 or 3 rows | 520, 560    | x 344 to 696, y 476 to 644  | C3      |
| `partitions-1-to-3` | Partitions 1 to 3 | `database`         | data     | table, 4 rows      | 520, 552    | x 344 to 696, y 456 to 648  | C3      |
| `partitions-4-to-6` | Partitions 4 to 6 | `database`         | data     | table, 4 rows      | 1000, 336   | x 824 to 1176, y 240 to 432 | C3      |

- **RP-95** The payments service has 4 sides, and each pair of rails needs one. The app is above it, the hot partition is below it, and Partition 2 is at its right. These 3 pairs are straight. Partition 1 is higher, at the left, and its pair has one bend.
- **RP-96** The run with 6 partitions has 2 boxes, each with 3 partitions. They have the places of Partition 3 and Partition 2. So in Compare mode the hot row and the row of our customer have one place.
- **RP-97** The gap between the service and the hot partition is 108 px. It holds 3 `POST` packets with their key tags, one below the other, and the chip `IN LINE 8`.
- **RP-98** The centre of the app is 320 px to the right of the centre of Partition 1. At 375 px the window on the app then has the full chip of Partition 1. A larger distance cuts that chip.

The [C3 scene](scenes/c3-partitioning-accounts-and-hot-keys.md) has the edges and the reason for each place.
