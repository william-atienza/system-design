# E5 Stand-in processing: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: built, unreviewed (P1-110.E5). No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

Sources:

- The script: [`lessons/e5-stand-in-processing/`](../../../lessons/e5-stand-in-processing/), with 24 steps and six runs.
- The model: [`stand-in`](../../models/stand-in.md).

## Layout

| Actor id       | Name on the node    | Icon               | Zone     | Kind  | Centre x, y |
| -------------- | ------------------- | ------------------ | -------- | ----- | ----------- |
| `terminal`     | Card terminal       | `merchant-device`  | customer | node  | 200, 64     |
| `payments`     | Payments service    | `payments-service` | services | node  | 200, 200    |
| `core-banking` | Core banking ledger | `core-banking`     | data     | store | 200, 432    |
| `stand-in`     | Stand-in service    | `worker`           | data     | node  | 808, 432    |
| `log`          | Stand-in log        | `database`         | data     | store | 200, 576    |
| `limits`       | Stand-in limits     | `database`         | data     | store | 784, 568    |

- The scene has 2 columns, from x 24 to x 960. The window at 768 px is 997 px of the scene, so it has each box whole.
- The terminal, the payments service and core banking are one column. So the rails between them are straight, and at 375 px one window has the payments service and the balance.
- The stand-in service is in the row of core banking. So the rail between them is straight, and the pair of the payments service and the stand-in service has one bend (NEP-18 rule 3a).
- The stand-in service is at x 808. So at 375 px the window that follows it has the 2 rows of the limits whole, also at step 7, when the used amount changes. At y 576, that window cuts the last row. At x 824, the window at 768 px cuts the left edge of core banking and the log.
- The limits are below the stand-in service, and the log is below core banking. The 2 stores have no edge. The stand-in service writes them in place (ST-17).
- The limits store names its columns, `limit` and `used`. So it has one row for the account and one for the total, and no text of it is cut.
- The runs `refuse-all-core-down` and `approve-all-core-down` use no stand-in service. They draw the terminal, the payments service and core banking only.
- Each packet label is a full word: `PAY`, `DEBIT`, `APPROVED`, `REFUSED`, `DECIDE`, `REPLAY`, `PING`, `PONG`, `POST`, `POSTED`, `REVERSE`, `OK`, `DONE`.

Decisions:

- **Zones (ST-10).** Core banking, the stand-in service and the 2 stores are in Data. The bank operates each of them. In the other lessons, core banking is in External parties (RP-5). That zone is the last one, so core banking must be below the 2 stores there. The lesson teaches no zone boundary. The Design reviewer and the SME can object.
- **The name "Core banking ledger" (ST-12).** The plan of batch 26 gives the name. The node shows one row, the balance.
- **Key tags.** A tag shows the last 4 characters of a key. The keys are `p1` to `p4` and `live`, so a tag shows a full key. The messages `pay`, `debit`, `post` and `reverse` have a key.
- **Three steps for each run with a live payment.** A scene has 400 SVG elements at most (PERF-1). The runs `stand-in-live-first` and `stand-in-replay-first` have 30 messages. With 2 steps, the first step has 468 elements during its motion. With 3 steps, their largest step has 359, or 362 on a cloud page.
- **Two invariants on the page.** The model has a third, "A refused payment moves no money". It holds in each run. With 3 rows, the controls are below the edge of a window of 1280 x 800 px (INV-2). The golden traces check the third.
- **The app view (PANE-7).** The phone shows what the bank tells the customer about a card payment: paid, failed, or the lines of the account. The model has no app. The terminal shows the same result to the merchant.
- **The scheme note.** The site has no lens. So the note that names the 2 scheme services is one sentence of the card `options`.

## Runs

| Run                     | Part         | Steps    | What it shows                                             |
| ----------------------- | ------------ | -------- | --------------------------------------------------------- |
| `quiet`                 | Stakes       | 1        | Core banking decides 4 payments. The balance is 10.00 EUR |
| `refuse-all-core-down`  | Naive        | 2, 3     | 4 refused payments, and one `reverse`                     |
| `approve-all-core-down` | Break        | 4, 5     | 310.00 EUR approved. The balance is −110.00 EUR           |
| `stand-in-core-down`    | Fix          | 6 to 10  | 2 approvals, 150.00 EUR. The replay. The balance is 50.00 |
| `stand-in-live-first`   | Alternatives | 11 to 14 | A live payment before the replay. The balance is −150.00  |
| `stand-in-replay-first` | Trade-offs   | 15 to 18 | The live payment waits, and core banking refuses it       |

Steps 19 to 24 show the last frame of the fix. Compare mode puts `approve-all-core-down` beside `stand-in-core-down`.

## Known gaps

- **375 px, reduced motion.** The window cuts some tags of older messages: the key tag at step 3 by 6 px, the amount tag at step 6 by 11 px, and an old answer at the top edge at steps 9, 12 and 16 by 12 px. At step 17 it cuts 2 px of the border of one key tag. With motion, nothing is cut but 5 px of the bottom edge of the limits store at step 6. No text of the store is cut.
- **375 px, stores.** At the end of most steps the window is on the terminal and the payments service. The learner moves the scene to see the stores.
- **Elements in motion.** At the end of step 1 the scene has 398 elements, and 401 on a cloud page, with the root. That is 1 more than PERF-1. The player keeps each old balance row and each arrival ring until the step ends. The check of the player counts still frames only.
- **Key tag.** At steps 10, 13 and 17, the key tag of a `post` covers 6 px of the top edge of the limits store while the packet leaves. It covers no text.
- **Key patterns.** The run `stand-in-live-first` has 5 keys, and the player has 4 key patterns. The tag of the live payment has an empty swatch.
- **The same 4 payments play 3 times:** in the fix, and at the start of each run with a live payment. The model has no shorter run.

## Captures

`/mnt/project-files/batch26/e5/final/` of the project files (not in the repository) has each step at 375, 768 and 1280 px in both themes, Compare mode, full screen and the 3 cloud pages.
