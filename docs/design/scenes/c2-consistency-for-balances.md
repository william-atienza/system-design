# C2 Consistency for balances: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: draft (batch 20 lane B). The consistency model (P1-36 slice 2) is not on `main`. Nothing on this page is measured: the wiring task (P1-110.C2) measures the built page and corrects this page.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). The four actors have the places of [C1](c1-replication-and-rpo.md): that page gives the layout, the zones, the names and the reasons. This page gives only the differences.

Sources:

- The script: [`lessons/c2-consistency-for-balances/`](../../../lessons/c2-consistency-for-balances/), with 18 steps and three runs. The lesson file names the source of each sentence that the model does not show.
- The spec of the model: P1-36 in [`phase-1.md`](../../plan/tasks/phase-1.md), and MF-30 of the failure catalogue.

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
       wallet a  v2  380.00 EUR             wallet a  v1  500.00 EUR
```

Four nodes, two pairs of rails and one replication rail. The lesson needs three pictures that a viewer understands without the card:

| Picture             | Where                      | What the viewer sees                                                                                                |
| ------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Two balances        | `paid`, `old-balance`      | The primary has `v2`, 380.00 EUR. The replica has `LAGGING`, `v1`, 500.00 EUR. `BAL` to the app carries 500.00 EUR  |
| Two payments        | `pays-again`, `double`     | A second `PAY` of 120.00 EUR. The primary has `v3`, 260.00 EUR. The two invariants show "Violated"                  |
| The read that moves | `new-balance`, `own-write` | `PAID` carries 380.00 EUR. Then the touched row is on the primary, not on the replica, and `BAL` carries 380.00 EUR |

## Differences from the C1 scene

- **No `replica-to-primary` rail.** Replication is asynchronous in each run of C2, so the replica sends no `ACK`. The scene has five edges.
- **Reads are in place.** Payments service reads a database as B3 reads its table: the row is touched (Live Rails, the touched row), and no packet travels. Payments service cannot have a straight pair of rails to both databases (ST-15), and one form for both reads is clearer than a packet for one of them. The viewer sees the place of a read in three ways: the touched row, the version in the STATUS column, and the amount of the `BAL` reply.
- **The tables hold a balance, not postings.** One row: `wallet a`, the version, the balance. The version is in the STATUS column as `v1`, `v2`, `v3`. These words are in no state list, so they give no role and no colour (K-10). With the `columns` field of P1-255, the wiring can name the columns `version` and `balance`.
- **The replica has the chip `LAGGING`** while the `replica-lag` fault is open, and `IN-SYNC` after it. `lagging` has the Waiting role with the hourglass.

### Glyphs, tags and labels used

| Element       | Where in C2                                                                                   | Rule           |
| ------------- | --------------------------------------------------------------------------------------------- | -------------- |
| Packet labels | `PAY` (`pay`), `POST` (`post`), `COPY` (`copy`), `READ` (`read`, from the app)                | NEP-24         |
| Reply labels  | `PAID` (`paid`), `OK` (`ok`), `BAL` (`bal`). Each label has four letters or fewer             | NEP-25, SDC095 |
| Amount tag    | `PAY`, `POST`, `COPY`: 120.00 EUR. `BAL`: the balance. `OK` and `PAID` in the fix: 380.00 EUR | MON-1          |
| Chips         | `WAITING`, `PAID` on the app. `LAGGING`, `IN-SYNC` on the replica                             | K-10           |
| Tables        | KEY, STATUS, AMOUNT. One row: `wallet a`, `v2`, 380.00 EUR                                    | K-7            |

## Designs and runs

| Scenario         | Played by                                                   | Set                             | Markers, in trace order                                         |
| ---------------- | ----------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------- |
| `replica-good`   | stakes, naive                                               | `replica-reads`, no fault       | `start`, `posted`, `copied`, `balance-read`, `done`             |
| `replica-late`   | break                                                       | `replica-reads`; `replica` lags | `start`, `posted`, `stale-read`, `second-payment`, `paid-twice` |
| `own-write-late` | fix, alternatives, trade-offs, when-not, compliance, decide | `own-writes`; the same lag      | `start`, `posted`, `balance-read`, `done`                       |

Compare mode puts `replica-late` beside `own-write-late`. The alternative `fixed-replica` names the break run: it keeps the naive design.

## Complexity counts

| Budget          | Limit | C2 (planned)                                      |
| --------------- | ----- | ------------------------------------------------- |
| Nodes           | 9     | 4                                                 |
| Edges           | 12    | 5                                                 |
| Packets at rest | 4     | 4 at most, in `paid`: `PAY`, `POST`, `OK`, `PAID` |
| Table rows      | 4     | 1 in each table                                   |

## Per-step table

Columns R and O are the invariants "A customer reads their own payment" and "One purchase, one payment" at the end of the step: H is holds, V is violated, ? is unknown.

| #       | Step            | Scenario         | Marker           | Shows                                                                                                                       | Focal element                        | R, O |
| ------- | --------------- | ---------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ---- |
| 1       | `stakes`        | `replica-good`   | `start`          | Both tables: `v1`, 500.00 EUR. `PAY` of 120.00 EUR                                                                          | The `PAY` packet                     | ?, ? |
| 2       | `read-replica`  | `replica-good`   | `posted`         | The primary: `v2`, 380.00 EUR. `PAID`. `COPY`; the replica: `v2`. `READ`; the replica row is touched; `BAL` 380.00 EUR      | The `BAL` with 380.00 EUR            | H, H |
| 3       | `paid`          | `replica-late`   | `start`          | `LAGGING` on the replica. `PAY`, `POST`; the primary: `v2`, 380.00 EUR; `OK`, `PAID`. The replica stays at `v1`, 500.00 EUR | The two rows with different versions | ?, ? |
| 4       | `old-balance`   | `replica-late`   | `stale-read`     | `READ`; the replica row is touched; `BAL` 500.00 EUR. R changes to violated                                                 | The `BAL` with 500.00 EUR            | V, ? |
| 5       | `pays-again`    | `replica-late`   | `second-payment` | A second `PAY` of 120.00 EUR arrives at Payments service                                                                    | The second `PAY`                     | V, ? |
| 6       | `double`        | `replica-late`   | `paid-twice`     | `POST`; the primary: `v3`, 260.00 EUR; `OK`, `PAID`. O changes to violated, with 120.00 EUR                                 | The row `v3`, 260.00 EUR             | V, V |
| 7       | `new-balance`   | `own-write-late` | `start`          | `LAGGING`. `PAY`, `POST`; the primary: `v2`; `OK` and `PAID` carry 380.00 EUR                                               | The `PAID` with 380.00 EUR           | ?, ? |
| 8       | `own-write`     | `own-write-late` | `balance-read`   | `READ`; the primary row is touched; `BAL` 380.00 EUR. No second `PAY`                                                       | The touched row on the primary       | H, H |
| 9 to 18 | The other steps | `own-write-late` | `balance-read`   | Stills                                                                                                                      | None                                 | H, H |

Each predict answer is on the card of its reveal step: `paid` on `old-balance`, `pays-again` on `double`, `new-balance` on `own-write`.

## Reduced motion

Each step shows its end state. The two tables show the two versions at rest, so the picture "Two balances" needs no motion. The `BAL` packet rests at the app with its amount tag. The touched row keeps its mark while the step is shown. If it does not, that is a defect (ST-34), and the card still names the database that the service reads.

## Phone and narrow screens

As C1. Planned, not measured:

- `old-balance` and `own-write` must end on the app with the `BAL` packet and its amount whole.
- The two tables are 448 px apart, so no window at 375 px holds both. The cards of `paid` and `old-balance` give both balances in words for this reason.
- `wallet a`, `v2` and `380.00 EUR` show whole in one row at scale 0.72.

## Points that need the golden

| #   | Point              | This draft                                                                                                                                                                  | Where                          |
| --- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| 1   | Model, variants    | `consistency`; `variant` = `replica-reads` or `own-writes`                                                                                                                  | `lesson.toml`                  |
| 2   | Actors, edges      | The four actors of C1. No message between `payments` and `replica`: reads are in place                                                                                      | `lesson.toml`, this page       |
| 3   | Amounts            | Balance 500.00 EUR, payment 120.00 EUR; then 380.00 EUR, and 260.00 EUR after the second payment                                                                            | Most cards                     |
| 4   | Versions           | The balance row has a version: 1 at the start, 2 after `p-1`, 3 after `p-2`. It is the `status` of the row                                                                  | `paid`, `old-balance`, the fix |
| 5   | The second payment | The model sends it: the person pays again after a read that shows the old balance. It has a new idempotency key                                                             | `pays-again`, `double`         |
| 6   | Invariants         | Ids and labels. "A customer reads their own payment" is violated at the read. The second is violated at `p-2`, with 120.00 EUR                                              | `double`, `lesson.toml`        |
| 7   | The fix            | The reply `paid` carries the new balance. The service keeps the version of the last write of the customer. A read uses the primary while the replica has an earlier version | `new-balance`, `own-write`     |
| 8   | Ops                | `pay`, `paid`, `post`, `ok`, `copy`, `read`, `bal`                                                                                                                          | The glyph table                |
| 9   | The lag            | The fault `replica-lag` on `replica`, with its parameters. The copy does not arrive before the end of the run                                                               | `lesson.toml`                  |
| 10  | Latency            | 50 ms for a read, on the primary and on the replica                                                                                                                         | `costs`                        |
| 11  | Markers            | `start`, `posted`, `stale-read`, `second-payment`, `paid-twice`, `balance-read`                                                                                             | `lesson.toml`                  |
| 12  | "One purchase"     | The stakes say 240.00 EUR for one purchase of 120.00 EUR. The model must give the two payments one purchase                                                                 | `stakes`, `double`             |

## Requests to other tasks

- P1-36 slice 2: points 2, 4 to 9, 11 and 12.
- P1-110.C2: the `[scene]` block of `lesson.toml`. If P1-255 is merged, name the columns `version` and `balance`.

## Verification

Not done: the model is not on `main`, so no page is built. `sdc check` reads the two files with no problem. `sdc build` fails until the model is there.
