# D2 Queues and logs: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: built and published, `unreviewed` (P1-110.D2).

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). The boxes are in two columns, so that a tablet shows each box.

Sources:

- The script: [`lessons/d2-queues-and-logs/`](../../../lessons/d2-queues-and-logs/), with 23 steps and seven runs.
- The model: [`queue-log`](../../models/queue-log.md).
- Apache Kafka 4.2, [Topic Configs](https://kafka.apache.org/42/configuration/topic-configs/), read on 2026-12-25. `retention.ms` is the time after which the log discards old segments. Its default is 7 days (`in-order`, `costs`).
- Apache Kafka 4.2, [Design](https://kafka.apache.org/42/design/design/), read on 2026-12-25. Each partition has "exactly one consumer within each subscribing consumer group". The position is "the offset of the next message to consume" (`account-key`, `in-order`, `which`).
- Apache Kafka, [KIP-1191](https://cwiki.apache.org/confluence/display/KAFKA/KIP-1191:+Dead-Letter+Queues+for+Share+Groups) and the [4.4.0 release](https://kafka.apache.org/blog/2026/10/22/apache-kafka-4.4.0-release-announcement/), read on 2026-12-25. In a share group, a broker writes the dead letter. The KIP does not cover consumer groups, so `dead-letter` names the consumer group.

## Layout

| Actor id       | Name on the node | Icon               | Zone | Kind  | Centre x, y |
| -------------- | ---------------- | ------------------ | ---- | ----- | ----------- |
| `payments`     | Payments service | `payments-service` | data | node  | 200, 64     |
| `worker-1`     | Worker 1         | `worker`           | data | node  | 848, 280    |
| `broker`       | Message broker   | `message-broker`   | data | store | 200, 280    |
| `worker-2`     | Worker 2         | `worker`           | data | node  | 200, 544    |
| `ledger`       | Wallet ledger    | `ledger`           | data | store | 808, 128    |
| `dead-letters` | Dead letters     | `database`         | data | store | 712, 496    |

- Each box is between x 24 and x 984. The window at 768 px is 997 scene px wide, so it shows each box at each step.
- The column of Payments service, the broker and worker 2 is at x 200. Worker 1 is in the row of the broker. So each of the three pairs of rails is straight (SDC092).
- The rail to worker 1 is 336 px long. So the packets of steps 8 and 12 rest side by side on it. The edge `worker-1-to-broker` is the first of its pair, so it is the upper rail (ST-16). Then each order badge has a free place at the start of its rail.
- In compare mode at 768 px, one window holds Payments service and worker 2 (CAM-12). So worker 2 is in the column, and worker 1 is not.
- At 375 px, the home window has Payments service and the full broker table. The stills show this window.
- The rail to Dead letters has one bend, 16 px above the store. The bend is between the broker and worker 2, so the rail goes through no node (SDC094). Dead letters is at x 712: the tags of `DEAD` end inside the window at 768 px.
- The workers write the ledger in place. The ledger has no edge (ST-17).
- All the boxes are in Data (ST-10). Two zones need 48 px between them (ID-10), and the ledger is beside Payments service. The lesson teaches no zone boundary. B7 also has one zone.
- The broker table shows only what a broker keeps. A queue row has `sent` ("3 times"), and then `deleted`, struck through (K-8). A log row has `partition` and `offset`, and does not change. The table of a log is `records`, and the scene names its `columns`. The table of a queue is `messages`, and it has one field. A screen reader reads a deleted row as "p1, deleted".
- With the account as the key, the key tag of a packet reads "k:w-a" for `wallet-a`.
- Each packet label is a full word: `PAY`, `REVERSE`, `CONFIRM`, `COMMIT`, `DEAD`. The cards of steps 2 and 8 say what `CONFIRM` and `COMMIT` do.
- No step has a stage: the closed list has no stage for a publish (#307).

## State words

`deleted` is the word of a queue row. A log row has no word. `working`, `idle` and `failed` are the words of a worker.

## Runs

| Scenario             | Played by             | Set                                                       | What it shows                                             |
| -------------------- | --------------------- | --------------------------------------------------------- | --------------------------------------------------------- |
| `queue-good`         | stakes, naive         | queue                                                     | Payment at 80 ms, reversal at 140 ms                      |
| `queue-late`         | break                 | queue; LATE                                               | Worker 2 ignores the reversal. 120.00 EUR counted         |
| `log-late`           | fix, when-not, decide | log, key `account`; LATE                                  | Payment at 280 ms, reversal at 360 ms                     |
| `log-event-key-late` | Compare mode only     | log, key `event`; LATE                                    | The result of the break                                   |
| `log-poison`         | trade-offs            | log, 3 payments, `poison` `first`                         | Payment 3 waits to 1 180 ms. One dead letter              |
| `log-retry-late`     | alternatives          | log, key `event`, `early-reversal` `retry`; LATE          | The reversal posts at 640 ms                              |
| `queue-discard`      | compliance            | queue, 3 payments, `poison` `first`, `at-limit` `discard` | Payment 3 does not wait. 240.00 EUR of 360.00 EUR counted |

LATE is a `delay` of 200 ms on `broker-to-worker-1`. Each run has seed 42.

Compare mode puts `queue-late` beside `log-late`. At steps 9 and 10 it puts `log-event-key-late` beside `log-retry-late`: the part plays the second alternative. Steps 5 and 8 have the marker `payment-posted`, and no later step has a later marker of the break, the fix or `log-event-key-late`. So each of these runs is complete from step 5 on, and its numbers are those of the full run. `log-retry-late` is complete at step 10.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #     | Step                | Scenario         | Marker             | Shows                                                                                              |
| ----- | ------------------- | ---------------- | ------------------ | -------------------------------------------------------------------------------------------------- |
| 1     | `stakes`            | `queue-good`     | `published`        | `PAY` to the broker, the row `p1`, `CONFIRM`                                                       |
| 2     | `queue`             | `queue-good`     | `delivered`        | `PAY` to worker 1, `REVERSE` to worker 2, 4 ledger lines, 2 `CONFIRM`; the 2 rows are `deleted`    |
| 3     | `late`              | `queue-late`     | `published`        | `PAY` is late; `REVERSE` arrives at worker 2                                                       |
| 4     | `ignored`           | `queue-late`     | `reversal-ignored` | `CONFIRM` of worker 2, no ledger line; the two invariants are violated                             |
| 5     | `not-reversed`      | `queue-late`     | `payment-posted`   | 2 ledger lines, `CONFIRM` of worker 1                                                              |
| 6     | `account-key`       | `log-late`       | `published`        | `PAY` and `REVERSE` to the broker; `PAY` to worker 1                                               |
| 7     | `waits`             | `log-late`       | `waits-behind`     | The row `r1` has offset 1, behind `p1` in partition 0                                              |
| 8     | `in-order`          | `log-late`       | `payment-posted`   | 2 ledger lines, `COMMIT`; `REVERSE` to worker 1, 2 ledger lines, `COMMIT`                          |
| 9     | `event-key`         | `log-retry-late` | `published`        | `REVERSE` to worker 2, which has the chip `FAILED`; the payment posts                              |
| 10    | `retry`             | `log-retry-late` | `redelivered`      | `REVERSE` a second time to worker 2, 2 ledger lines, `COMMIT`                                      |
| 11    | `cannot-read`       | `log-poison`     | `read-failed`      | `FAILED` on worker 1; worker 2 posts payment 2; the row `p3` has offset 1, behind `p1`             |
| 12    | `blocked`           | `log-poison`     | `redelivered`      | `PAY` 2 times to worker 1; `DEAD` to the broker and to Dead letters                                |
| 13    | `dead-letter`       | `log-poison`     | `dead-lettered`    | The row in Dead letters; `PAY` of payment 3, 2 ledger lines, `COMMIT`                              |
| 14    | `costs`             | `log-poison`     | `dead-lettered`    | Still                                                                                              |
| 15-16 | `which`, `when-not` | `log-late`       | `payment-posted`   | Stills                                                                                             |
| 17    | `no-store`          | `queue-discard`  | `read-failed`      | `FAILED` on worker 1; worker 2 posts payments 2 and 3; `p1` is sent 3 times; no Dead letters store |
| 18    | `deleted`           | `queue-discard`  | `discarded`        | The row `p1` is `deleted`; the money invariant is violated                                         |
| 19    | `audit`             | `queue-discard`  | `discarded`        | Still                                                                                              |
| 20-23 | The decide steps    | `log-late`       | `payment-posted`   | Stills                                                                                             |

## Known gaps

- At 375 px, one window cannot hold the broker with worker 1 or with Dead letters. With motion, the window follows each packet (RSP-6). So each box that a message goes to is whole in the window during steps 6 and 9 to 13. With reduced motion, the window is on the last node, and an earlier packet can be out of it.
- At 320 px, step 11 ends on the `CONFIRM` to Payments service. The third row of the broker is then partly below the window. At 375 px the broker is whole.
- In reduced motion at step 12, the order badge 4 is beside worker 2 and not beside the second `DEAD`. The rail to Dead letters starts between the two rails of worker 2, and a badge does not go across another rail (A11Y-3). A correction needs player code.
- The model does not hold the later events of an account after a dead letter. Step 22 says so.
- In Compare mode, the steps that one of the two runs does not have say so in the card (steps 7 and 10 to 14, 17 to 19).

## Captures

Each step at 375, 768 and 1280 px, and Compare mode at 1280 px: `/mnt/project-files/batch26/d2/after/` (reduced motion, the end of each step).
