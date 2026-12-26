# E5 Stand-in processing: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: built, unreviewed (P1-110.E5). No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

Sources:

- The script: [`lessons/e5-stand-in-processing/`](../../../lessons/e5-stand-in-processing/), with 24 steps and six runs.
- The model: [`stand-in`](../../models/stand-in.md).

## Layout

| Actor id       | Name on the node    | Icon               | Zone     | Kind  | Centre x, y |
| -------------- | ------------------- | ------------------ | -------- | ----- | ----------- |
| `terminal`     | Card terminal       | `merchant-device`  | customer | node  | 160, 64     |
| `payments`     | Payments service    | `payments-service` | services | node  | 160, 200    |
| `limits`       | Stand-in limits     | `database`         | data     | store | 600, 376    |
| `log`          | Stand-in log        | `database`         | data     | store | 1000, 376   |
| `stand-in`     | Stand-in service    | `worker`           | external | node  | 160, 584    |
| `core-banking` | Core banking ledger | `core-banking`     | external | node  | 800, 584    |

- The terminal, the payments service and the stand-in service are one column at x 160. So the rails between them are straight.
- Core banking is in the row of the stand-in service, at x 800. So the rail between them is straight, and the pair of the payments service and core banking has one bend (NEP-18 rule 3a).
- The rail to core banking goes down at x 800, between the 2 stores. Each store is 24 px from it.
- The 2 stores have no edge. The stand-in service writes them in place (ST-17).
- The payments service is 72 px below the terminal. So a row of tags on that rail does not cover the state chip of the payments service.
- The bottom row is at y 584. So the packets of the replay and their tags stay above the bottom edge of the scene.
- The runs `refuse-all-core-down` and `approve-all-core-down` use no stand-in service. They draw the terminal, the payments service and core banking only.
- Each packet label has four letters or fewer: `PAY`, `DEB`, `APP`, `REF`, `DEC`, `PING`, `PONG`, `POST`, `POS`, `REV`, `OK`, `DONE`.

Decisions:

- **Zones (ST-10).** The stand-in service is in External parties, beside core banking. The bank operates it, so Services is the correct zone. The rule for a pair with one bend puts core banking in its row, and the zone order puts that row last. The lesson teaches no zone boundary. The Design reviewer and the SME can object.
- **The name "Core banking ledger" (ST-12).** The plan of batch 26 gives the name. The node shows one row, the balance.
- **Three steps for each run with a live payment.** A step of the player has 400 SVG elements at most (PERF-1). The runs `stand-in-live-first` and `stand-in-replay-first` have 30 messages. With 2 steps, the first step is over the limit, and Next does nothing. So each run has 3 steps, and the naive part and the break part have 2 steps each. The largest step has 377 elements.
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

- **375 px, amount tag.** At steps 1, 5 and 17, the last reply of core banking stops at the right of the payments service. Its amount tag is cut by 11 to 18 px at the edge of the window, and its text by 5 to 12 px. The window cannot go left of x 0, and the box cannot go left of x 24. Only a change of the player or of the route rule removes this.
- **375 px, stores.** At the end of most steps the window is on the terminal and the payments service. The learner moves the scene to see the limits.
- **768 px.** The window is 997 px of the scene. The log ends at x 1176, so it is cut when the window is at the left. A key tag at the right of the rail to core banking is cut at steps 1, 3, 5 and 17.
- **Limit keys.** The keys of the limits table are long (`account-limit`, `total-used`). The table cuts them. A shorter key is a change of the model.
- **Key tags.** The tag shows the last 4 characters of a key: `k:ay-1` for `pay-1`. The run `stand-in-live-first` has 5 keys, and the player has 4 key patterns. Both are a matter of the model.
- **The same 4 payments play 3 times:** in the fix, and at the start of each run with a live payment. The model has no shorter run.

## Captures

`/mnt/project-files/batch26/e5/` of the project files (not in the repository): `reduced/` has each step at 1280, 768 and 375 px. `normal/` has a frame in the motion and the last frame of each step at 1280 and 375 px. `cloud/` has step 10 of the 3 cloud pages. `compare/` has Compare mode at 1280 px.
