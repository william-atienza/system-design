# Scene specification template

Owner: P1-12 (Motion and Visual Designer). Status: slice 1. These are the rules the B1 scene used, written so the nine other R1 scenes can follow them. Slice 2 adds the compare-mode rules once P1-24 is planned. The template is open: ledger balance meters, holds and queues need rules when a lesson first uses them.

The worked example is [`scenes/b1-idempotency-keys.md`](scenes/b1-idempotency-keys.md). The rules here add to the [design language](../design-language.md) and to the scene geometry of the authoring guide ([`docs/authoring-guide.md`](../authoring-guide.md)). They never change either. Where a rule here repeats one of theirs, the identifier in brackets is the source.

Rules are numbered **ST-1** and on, so a review can cite them.

## Where a scene specification lives

- **ST-1** One file per lesson: `docs/design/scenes/<lesson id>-<slug>.md`, for example `b1-idempotency-keys.md`.
- **ST-2** The file has these sections, in this order:
  1. the scene at a glance;
  2. names;
  3. layout: zones, actors, edges, glyphs used;
     3a. optional: designs and runs, which actors and rows each run uses;
  4. complexity counts;
  5. per-step table, with rebinding requests;
  6. reduced motion;
  7. phone and narrow screens, with the error and timeout forms the scene uses;
  8. requests to other tasks;
  9. the ready-to-paste `[scene]` block;
  10. verification.
- **ST-3** The `[scene]` block is the only output that goes into lesson data. The wiring task pastes it into `lesson.toml`. The scene task does not edit the lesson files.

## Grid and boxes

These numbers come from the design language and `packages/player/src/render/svg/constants.ts`.

| Box                     | Width (scene px) | Height (scene px)             | Centre x    | Centre y                                     |
| ----------------------- | ---------------- | ----------------------------- | ----------- | -------------------------------------------- |
| Node                    | 272              | 64                            | 160 to 1040 | 64 to 616                                    |
| Store or ledger, n rows | 352              | 96 + 24 n, with n from 1 to 4 | 200 to 1000 | 32 + h / 2 to 651 − h / 2, with h the height |

- **ST-4** Every centre sits on the 8 px grid (ID-2). Every box keeps 24 scene px from each edge of the 1200 by 675 scene.
- **ST-5** A store's height follows the trace of the run being played (NEP-11). It can differ between the parts of one lesson. The renderer puts each zone rule 32 px above the zone's highest box (ID-11). A 1-row or 3-row table therefore puts its rule off the 8 px grid. The rule also moves between runs. In slice 2, the two sides of compare mode will show rules at different heights. Fixing box heights per lesson would avoid that. Fix the centre, and size the space for the tallest run of any scenario the lesson plays. List the rows reserved per actor and per run. An actor that any design of the lesson uses is declared once, with one place for every run. A run that does not have it does not draw it (CMP-4). Count nodes and row space over the union of designs.
- **ST-6** A node becomes a store from its `row-insert` and `row-update` events, or from its trace kind `store`. A `queue` with no row is a node (NEP-10). It becomes a ledger (a T-account) from its `post-entry` events, whatever its kind, or from its trace kind `ledger`. Ask the model task to give a table actor kind `store` in every design. An actor with no kind and no rows is drawn as a 272 by 64 node, and its box changes between parts.
- **ST-7** Each table holds at most 3 columns and 4 rows (NEP-10, NEP-13). Older rows fold into a `+n` count. Design the steps so a table that matters never needs more than 4 rows.

## Zones and the vertical budget

- **ST-8** Add up the height before you place anything: 32 + the tallest box of each zone + 48 × (zones − 1) ≤ 651. The 32 is the top margin (ST-9) and the 48 is the zone spacing (ID-10). Tables are tall, so five zones rarely fit with a ledger and another table.
- **ST-9** Start the first zone's highest box at y 32 or more, not at 24. The first zone label is a 12 px sprite. At scene scale 0.72 it reaches y 22, which would leave 2 px above a box at 24. At 32 it keeps the 10 px clearance every other zone has. This is stricter than the authoring guide's 56; a guide change is requested in issue #160.
- **ST-10** When the zones do not fit, move one actor into a neighbouring zone: one whose zone boundary the lesson does not teach. Record it under the layout as a decision. Never move the actor that holds the money, or the external party whose answer is in doubt. A payment design review asks about their zones first. B1 moved the API gateway into Services.

## Names

- **ST-11** A name fits on the node: 20 characters or fewer (NEP-4).
- **ST-12** Only a node that shows `Dr` and `Cr` (a node with `post-entry` events) carries the word "ledger" in its name. A table of statuses or keys must not, even when the model calls its actor `ledger`. This is the lesson of #143, where readers took "Key store" for the ledger.
- **ST-13** Name a table for its rows: "Idempotency keys", "Payment records". The `ledger` icon goes only on a ledger node.
- **ST-14** Actor ids stay as the model gives them. A learner never sees an id.

## Edges

- **ST-15** A pair of edges between two nodes, one each way, must join nodes whose centres line up. That is the same x for a top and bottom pair, and the same y for a side pair. One pair may have one bend (NEP-18 rule 3a), but only when both nodes also have a straight pair with one more node. Put that node in the corner: above or below one of them, and beside the other. Put the lower node of the bent pair 96 scene px or more past the side of the upper one. Any other pair out of line is an error (SDC092). A single edge to a store whose top port has a pair enters the side of the store (NEP-18 rule 3b): put its source 24 scene px or more past that side, and 48 scene px or more above the store.
- **ST-16** Declare the edges of a pair one after the other. The first one is shifted 8 scene px up or left (NEP-18 rule 2), so the order is part of the layout. In a bent pair the first one is the outer one.
- **ST-17** A store that the model writes in place has no edge. Place it beside its writer and clear of every route. Never put it in the corridor of a vertical edge. Never put it directly under another actor's box, where it would read as that actor's table.
- **ST-18** Leave room for the packet tags, measured at scale 0.72. There a tag is 1 / 0.72 times its scale-1 size in scene px.
  - On a side-port route the tags stack below the packet, left-aligned with it. Let r be how far the stack reaches right of the route's midpoint. The gap between the two boxes must be at least 2 × (r + 8) scene px. For a 3-letter packet with an amount tag `120.00 EUR` and a key tag, that is a gap of 208 scene px.
  - On a top and bottom route, and on a bent pair, the tags form a row to the right of the packet. Keep the row clear of boxes. With an amount tag and a key tag, it reaches about 280 scene px right of the line at 0.72.
  - Longer amounts need more. Measure with the largest amount the lesson plays.
- **ST-19** At scale 0.72 a stack of two tags reaches about 66 scene px below a side-port route. Keep it clear of the next zone rule in every run.
- **ST-20** No edge passes through a node, a chip or a zone label (NEP-19). Check every route with the renderer, not by eye.

## Packets, glyphs and tags

- **ST-21** List every packet label the lesson's `op` values give (NEP-24) and check that no two differ (NEP-25). Two short forms of one word clash: `bal` and `balance` both give `BALANCE`. A clash goes to the model task as a request; the scene cannot fix it.
- **ST-22** A key tag in a table needs the row key to equal the `key` the messages carry, so both show one pattern (MON-5). The key column shows the tag only when it fits; check it at 0.72.
- **ST-23** Name the table fields you need shown, in order. A table shows the key, then `status`, then the first money field (K-7). To show other fields, name the two columns of each table on the actor ([`columns`](../lesson-format.md#table-columns)). Name them only when the first choice hides what a step teaches, because each other field then shows only in the accessible name and in "What changed". Measure the widest row at 0.72. The renderer also limits tables. An amount is never cut, so a long amount takes width from KEY and STATUS. A status over about 9 characters is cut at 0.72 (`in-progr…`). A T-account amount over 15 code points switches the table to journal form (MON-7).
- **ST-24** A duplicate request is a ghost packet only when its `send` has `duplicate_of` (K payload table, NEP-28). Request that from the model if the story needs it.
- **ST-25** State words and `op` words select a palette role by exact match (K-10). Check each against the state vocabulary of [`kind-to-visual.md`](../design-language/kind-to-visual.md#state-vocabulary). `in-progress` selects In-flight; `IN_PROGRESS` selects nothing. `unknown`, the state that P1-01's `unknown-aware` policy teaches in A1 and A2, is in the Unknown row (K-13, K-25): a question-mark glyph, a long-dash-short outline (not on a row, K-25) and the Muted colour, so it needs no new colour and does not count toward PAL-8. A word in no list draws an ink chip with no glyph. If the step teaches a state that is in no list, request the word through K-13 before the scene is written. Never rename the state to a nearby listed word.
- **ST-26** Use only existing tokens, icons and glyphs. A missing one is a new issue to the design owner, not an invention in the scene.

## Steps

- **ST-27** Each part plays the scenario it names, or the fix scenario when it names none (#146). A lesson with no fix part falls back to its break scenario, then to its first scenario by id, as `sdc build` binds markers (#154). List every part the lesson has, with its scenario; a lesson need not have every part. On a scenario's timeline, the first step of that run opens at its first event. A step holds the events from its marker up to the next step's marker in the same run (K-18). A step bound to a marker that is already claimed, or earlier than the last one, holds no events. A spec that relies on a part's first step opening at its run's first event says which steps depend on it.
- **ST-28** Bind each step to the marker where its card's first sentence happens. Then read the slice: if the card's change falls into the step before, move the marker. The per-step table lists every rebinding with its reason.
- **ST-29** Some parts play the same run as an earlier part and show nothing new. Such a part holds a still of that run's last frame. Bind its steps to a marker the earlier part has already claimed. A later, unclaimed marker would take the end of the run away from the earlier part's last step. A part with its own scenario follows ST-27 and ST-28 instead.
- **ST-30** The per-step table has one row per script step. Its columns are step, part and scenario, marker, what the step shows, focal element, motion token, state colours, state diff items and invariant bar. The invariant bar column gives each of the lesson's one to four invariants at the end of the step. Its state is unknown, holds or violated. When it is violated, the cell quotes the INV-5 sentence.
- **ST-31** The focal element is the change the card names. A step may play several events, one after another. Only one packet travels at a time (MOT-4). The focal element is where the card points the learner. A step may have more than six diff lines. Then check on the renderer that the focal change is among the lines shown. If it is not, ask the script for a marker that splits the step.
- **ST-32** Count the state colours at the most crowded moment of each step, in full motion: at most three (PAL-8). Reduced motion lights the routes of the step In-flight (A11Y-4), so count again for it. Ghost is not a state colour, and the invariant bar is not counted.
- **ST-33** Give travel times from MOT-2 and the model's latencies, so a reviewer can check the pace of each hop.

## Reduced motion and small screens

- **ST-34** For each step, list the order badges (A11Y-3) and what the still frame shows. Include each packet at rest at its `to` end with its amount and key tags (A11Y-1), placed by A11Y-33: clear of the receiving node's name and chip, and not on another packet. The still frame must show every state, amount and order that full motion shows (A11Y-5). If the renderer cannot show one, that is a defect, not a design choice: list it under "Known gaps" with its issue number. The transcript is the stopgap until the fix, never the specified behaviour. If a step has more than four messages, say which packets stay at rest (NEP-32).
- **ST-35** List the scene's nodes in reading order (A11Y-11): by zone, then left to right. Give the accessible name of each node in each state the lesson teaches (A11Y-12). An example is "Mobile app, Customer zone, state: timed out".
- **ST-36** Describe the phone. The renderer never goes below scale 0.72, and narrower than 864 px the camera shows a window on the scene (RSP-5 to RSP-7, CAM-14). At 375 px the window is 520 by 442 scene px. Give each step's end window and its pans. The camera computes them, so read them from the built scene.
- **ST-37** Check every label at scale 0.72 in both themes. Text sizes are fixed in px, so boxes and gaps that fit at scale 1 can overlap at 0.72.

## Counts

- **ST-38** State each budget with its limit and the measured value:
  - nodes (9) and edges (12);
  - SVG elements in a still frame and during a step (400);
  - elements animating at once (12);
  - packets visible and travelling (4 and 2);
  - state colours lit (3) and distinct keys (4).
- **ST-39** Measure the element counts on the renderer, not by estimate. The renderer refuses a frame over 400 elements, so its count is the one that matters.

## Verification

- **ST-40** Before the pull request, draw the scene on the renderer from traces shaped like the model's. Capture it in Chromium with the token and player stylesheets and the icon sprite:
  - every step's end frame at 1200 px in Sheet;
  - the break and fix steps in Vault;
  - reduced motion for the failure steps;
  - scale 0.72 at 864 px in both themes;
  - each packet at rest at its route midpoint, to check its tags;
  - the phone windows at 375 px.
- **ST-41** Validate the `[scene]` block with `sdc check` on a copy of the lesson, so the wiring task pastes a block that is known to pass.
- **ST-42** Synthetic traces are not goldens. Say which facts they assume, and send each to the model task as a request.
