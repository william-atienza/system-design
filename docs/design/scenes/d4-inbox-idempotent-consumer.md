# D4 Inbox, the idempotent consumer: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: built (P1-110.D4). No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). The boxes are in two columns, so that a tablet shows each box.

Sources:

- The script: [`lessons/d4-inbox-idempotent-consumer/`](../../../lessons/d4-inbox-idempotent-consumer/), with 25 steps and six runs.
- The model: [`inbox`](../../models/inbox.md) (P1-100 slice D4).
- Stripe, [Receive Stripe events in your webhook endpoint](https://docs.stripe.com/webhooks), read on 2026-12-26. "Webhook endpoints might occasionally receive the same event more than once." "In some cases, two separate Event objects are generated and sent." The page also says to verify the signature of each event (`decide-key`, `sender`).
- The provider pages of the cloud rows are in [`lessons/clouds.toml`](../../../lessons/clouds.toml), with the words that support each claim.

## The main picture

Step 5, `created`. The row of the Wallet ledger changes from `1 credit`, `120.00 EUR` to `2 credits`, `220.00 EUR`.

- The step has one packet: the second `EVENT`. The row changes 0.9 s after the start, when the card is there to read.
- The step ends directly after the change, at 1.2 s. The invariant bar changes at the end of a step. So "No deposit is credited more than one time" turns red 0.3 s after the row.
- The balance is the last column, at the right edge. So the two values have the same place.
- The messages to the customer and to the app are in the next step, `two-messages`.

Step 16, `late-replay`, shows the same change with the same rules.

## Layout

| Actor id        | Name on the node | Icon               | Zone     | Kind         | Centre x, y |
| --------------- | ---------------- | ------------------ | -------- | ------------ | ----------- |
| `app`           | Mobile app       | `mobile-app`       | customer | node         | 168, 64     |
| `wallet`        | Wallet service   | `payments-service` | data     | node         | 168, 208    |
| `broker`        | Message broker   | `message-broker`   | data     | store, 1 row | 808, 208    |
| `notifications` | Notifications    | `worker`           | data     | 0 rows or 1  | 808, 416    |
| `ledger`        | Wallet ledger    | `database`         | data     | store, 1 row | 200, 448    |
| `inbox`         | Inbox            | `database`         | data     | store, 1 row | 200, 584    |

- Each box is between x 24 and x 984. The window at 768 px is 997 scene px wide, so it has each box.
- The left column is the app, the wallet service and its two tables. The broker is in the row of the service. So the two pairs of rails are straight (SDC092): one is 80 px long, and one is 328 px long. The app and the service are at x 168, the place of the app in D1 (RP-1).
- The service writes the ledger and the inbox in place. They have no edge (ST-17). They are below their writer, and the inbox is 16 px below the ledger: the two tables are one database.
- The rail to Notifications has two bends (NEP-18 rule 3). It goes down from the service, right, and into the top of Notifications. The bends are 16 px above Notifications: at y 340 when it has its row, and at y 368 when it is a node. So the line is below the amount tag and the key tag of the `EVENT`. It is 20 px or more above the ledger.
- The ledger names its columns, `credits` and `balance`. So the row reads `wallet-a`, `2 credits`, `220.00 EUR`.
- The broker names its columns, `amount` and `sent`: `100.00 EUR`, `2 times`. A broker keeps no status, so a `CONFIRM` changes no cell.
- A run with no inbox does not draw the Inbox box.
- Each packet label is a full word: `READ`, `BALANCE`, `EVENT`, `CONFIRM`, `MESSAGE`. The card `one-message` says what `CONFIRM` does.

Decisions:

- **Zones (ST-10).** The app is in Customer. Each other box is in Data, as in D2. The broker must be in the row of the service, and the two tables are below the service. With a Services zone, the broker is in the wrong zone, or its rail has a bend. The lesson teaches no zone boundary.
- **The ledger is a table, not a T-account.** The lesson is about one balance that is wrong by 100.00 EUR. One row that changes shows this better than four lines of Dr and Cr. So the model has no `post-entry` event. The box has the name "Wallet ledger" and the icon `database`: the plan gives the name, and D1 and D2 use it for the same store. This is an exception to ST-12, as "Core banking ledger" in E5. The Design reviewer can object.
- **Two invariants on the page.** The model has a third, "The customer gets no more than one message for each deposit". With 3 rows, the controls are below the edge of a window of 1280 x 800 px (INV-2). The Notifications row shows `2 messages`, and the card `two-messages` says so.
- **The phone (PANE-7).** Each screen is `balance`, with `as_of` on the marker of its amount: "Updated now". The amounts come from 3 run values, one for each amount. A run value is the `amount` of the `balance` reply that the service sends to the app.
- **Key tags.** A tag shows the last 4 characters of a key, so `evt-41` reads `t-41`. The Technical Writer and the Design reviewer can ask for a shorter event ID.
- **No stage** (#307), as in D1 and D2.

## State words

A broker row has no word. `done` and `removed` are the words of an inbox row. `crashed` and `duplicate` are the chips of the wallet service. `removed` and `duplicate` are in no list of the state vocabulary: the chip and the row are ink, with no glyph (K-10).

## Runs

| Scenario            | Played by               | Set                                            | What it shows                                    |
| ------------------- | ----------------------- | ---------------------------------------------- | ------------------------------------------------ |
| `no-inbox-quiet`    | stakes, naive           | `no-inbox`, `first-read`                       | 20.00, then 120.00 EUR. 1 message                |
| `no-inbox-ack-lost` | break                   | `no-inbox`; ACK LOST                           | A second credit: 220.00 EUR. 2 messages          |
| `inbox-ack-lost`    | fix, when-not to decide | `inbox`; ACK LOST                              | The key rejects the second delivery: 120.00 EUR  |
| `inbox-split-stop`  | alternatives            | `inbox-two-tx`; a stop after commit 1          | A row with no credit: 20.00 EUR                  |
| `inbox-one-tx-stop` | Compare mode only       | `inbox`; a stop before the commit              | No row. The second delivery posts: 120.00 EUR    |
| `inbox-late-replay` | trade-offs              | `inbox`, `keep-for` 300 ms, `replay-at` 700 ms | The row is removed. The replay posts: 220.00 EUR |

ACK LOST is a `drop` of the first message on `wallet-to-broker`. A stop is a crash fault on `wallet` with `restart-after` 270 ms: the service starts again after the send of the second delivery. So step 11 ends with the chip `CRASHED`. Each run has seed 42 and ends at 860 ms or before.

Compare mode puts `no-inbox-ack-lost` beside `inbox-ack-lost`: the two runs have the same events to 420 ms. At steps 11 to 13 it puts `inbox-one-tx-stop` at the left of `inbox-split-stop`, and each run is at its end.

## Per-step table

A step that binds a marker that is already used is a still (ST-29). The phone column is the amount of the `balance` screen.

| #     | Step                           | Scenario            | Marker            | Shows                                                                                           | Phone  |
| ----- | ------------------------------ | ------------------- | ----------------- | ----------------------------------------------------------------------------------------------- | ------ |
| 1     | `stakes`                       | `no-inbox-quiet`    | `first-read`      | The broker row, `0 times`; `READ`, then `BALANCE` with 20.00 EUR                                | 20.00  |
| 2     | `good-day`                     | `no-inbox-quiet`    | `delivered`       | `EVENT` to the service, `1 time`; the ledger row changes to 120.00 EUR                          | 120.00 |
| 3     | `one-message`                  | `no-inbox-quiet`    | `message-sent`    | `MESSAGE`, `CONFIRM`; `READ`, `BALANCE` with 120.00 EUR                                         | 120.00 |
| 4     | `ack-lost`                     | `no-inbox-ack-lost` | `delivered`       | `EVENT`, 120.00 EUR, `MESSAGE`; the `CONFIRM` stops with the badge "lost". The predict question | 120.00 |
| 5     | `created`                      | `no-inbox-ack-lost` | `redelivered`     | `EVENT` a second time, `2 times`; **120.00 to 220.00 EUR**; the first invariant is violated     | 220.00 |
| 6     | `two-messages`                 | `no-inbox-ack-lost` | `message-again`   | `MESSAGE`, `2 messages`; `CONFIRM`, `READ`, `BALANCE` with 220.00 EUR                           | 220.00 |
| 7     | `one-transaction`              | `inbox-ack-lost`    | `delivered`       | `EVENT`; the inbox row and 120.00 EUR, one after the other                                      | 120.00 |
| 8     | `after-commit`                 | `inbox-ack-lost`    | `message-sent`    | `MESSAGE`; the `CONFIRM` stops with the badge "lost"                                            | 120.00 |
| 9     | `second-copy`                  | `inbox-ack-lost`    | `redelivered`     | `EVENT` a second time, `2 times`. The predict question                                          | 120.00 |
| 10    | `key-rejects`                  | `inbox-ack-lost`    | `duplicate-found` | The chip `DUPLICATE`; no ledger row changes; `CONFIRM`, `READ`, `BALANCE` with 120.00 EUR       | 120.00 |
| 11    | `two-transactions`             | `inbox-split-stop`  | `delivered`       | `EVENT`; the inbox row; the chip `CRASHED`. The predict question                                | 20.00  |
| 12    | `short`                        | `inbox-split-stop`  | `redelivered`     | `EVENT`, `DUPLICATE`, `CONFIRM`; `BALANCE` 20.00 EUR; the second invariant is violated          | 20.00  |
| 13    | `options`                      | `inbox-split-stop`  | `redelivered`     | Still                                                                                           | none   |
| 14    | `keep-time`                    | `inbox-late-replay` | `delivered`       | `EVENT`, the inbox row, 120.00 EUR, `MESSAGE`, `CONFIRM`                                        | 120.00 |
| 15    | `row-removed`                  | `inbox-late-replay` | `row-removed`     | The inbox row changes to `removed`. No other motion                                             | 120.00 |
| 16    | `late-replay`                  | `inbox-late-replay` | `replayed`        | `EVENT`; 120.00 to 220.00 EUR; the first invariant is violated                                  | 220.00 |
| 17    | `keep-longer`                  | `inbox-late-replay` | `message-again`   | `MESSAGE`, `2 messages`; `CONFIRM`, `READ`, `BALANCE` with 220.00 EUR                           | 220.00 |
| 18    | `costs`                        | `inbox-late-replay` | `message-again`   | Still                                                                                           | none   |
| 19-25 | `when-not` to the decide steps | `inbox-ack-lost`    | `duplicate-found` | Stills                                                                                          | none   |

- Focal element of each playing step: the last change that the card names. For steps 5, 7 and 16 it is the ledger row.
- State colours (PAL-8): 2 at most in a step. In-flight for a packet, and Failed for the lost `CONFIRM`, the chip `CRASHED` or a violated invariant row.
- Travel times (MOT-2): each hop has 20 ms of model time, so each packet travels for 360 ms.
- No step has more than 4 messages. The full play takes 48 s at 1x.
- A scene in motion has 217 elements at most, and 221 on each cloud page (the limit is 400).

## Reduced motion and small screens

- Reading order (A11Y-11): Mobile app; Wallet service, Message broker, Notifications, Wallet ledger, Inbox.
- At 375 px the window is 520 by 442 scene px. One window holds the service and the ledger (352 by 332 px), or the ledger and the inbox (352 by 256 px). So the window that goes to the row change of step 5 has the full ledger and the service (CAM-14).
- At 375 px one window cannot hold the broker and the service: the rail is 328 px long. The window follows the `EVENT` (RSP-6).
- At 768 px the window has each box. At 1280 px the scene is whole.

## Known gaps

- **375 px.** One window cannot hold the service, the ledger and the inbox: they are 468 px high, and the window has 410 px for them. At step 4 the window follows the messages, so the first credit is outside it. Step 2 shows that change.
- **375 px, step 11.** The window ends on the inbox row, and the chip `CRASHED` is outside it. The service and the inbox are 468 px high, and the window has 410 px. The camera goes to the first of two changes (CAM-14). The rail to Notifications and the tags of the `EVENT` need the space between the service and the ledger, so no place of the boxes corrects this. A correction needs a change of CAM-14, and the camera script is at its size limit (PERF-8).
- **The key tag of a moving `CONFIRM`** covers a part of the key in the broker row, for about 1 s, at steps 3, 6, 10, 12, 14 and 17. When the packet stops, the two are clear. On a horizontal rail the tags are always below the packet (MON-2). So the scene data cannot move the tag above the rail.
- **A passing `READ`** goes behind the chip `DUPLICATE` at steps 10 and 12, for less than 0.2 s.
- **`inbox-one-tx-stop` plays in Compare mode only.** The card `short` gives its result in one sentence.
- **The phone** shows the balance that the ledger has at the end of the step. At steps 2, 4, 5, 7 to 9, 11 and 14 to 16 the app does not read it in that step: it reads at the end of the run.

## Captures

`/mnt/project-files/batch27/d4/` of the project files (not in the repository) has each step at 375 and 1280 px, Compare mode and full screen.
