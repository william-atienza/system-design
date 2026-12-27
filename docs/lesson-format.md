# Lesson format, schema version 1.4

Owner: P0-18 (Solution Architect); schema 1.1 by P0-82, under the [ruling on #103](https://github.com/william-atienza/system-design/issues/103#issuecomment-7330239730); schema 1.2 by P0-83 ([#259](https://github.com/william-atienza/system-design/issues/259)); schema 1.3 by P1-279. Decision record: [ADR-003](adr/ADR-003-content-formats.md). Types: [`crates/lesson-schema`](../crates/lesson-schema/src/lib.rs). Fixtures: [`crates/lesson-schema/tests/`](../crates/lesson-schema/tests/).

A lesson is a folder `lessons/<lesson-id>-<slug>/` with `lesson.toml` (structure), `steps.<lang>.md` (prose, one section per step id) and `golden/` (traces). This page is the field reference for `lesson.toml`. The Rust types are the source of truth; the JSON Schema and the TypeScript types are generated from them at build time and never committed.

## How a lesson is read

1. **Shape.** The `toml` crate reads the file into the types. Wrong types, unknown fields, money written as a number, values out of range and lists that are too long or too short fail here. The error carries the line and column.
2. **Rules.** `Lesson::validate` checks what a type cannot state. Each failure has a stable code and a dotted path such as `scenarios[1].faults[0].target`.

| Rule code           | Fails when                                                                                                    | Also in the JSON Schema |
| ------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `missing-part`      | the kind requires a part that has no `[parts.<name>]` table                                                   | yes                     |
| `naive-form`        | part 2 is not a `scenario` (design, concept) or not a `link` (application)                                    | yes                     |
| `verified-date`     | `verified_on` is missing for a `verified` lesson, or present for another state                                | yes                     |
| `duplicate-id`      | two actors or edges, scenarios, invariants, steps, alternatives, questions or faults share an id              | for plain id lists      |
| `unknown-reference` | an edge, fault target, part, step or answer names something the lesson does not declare                       | no                      |
| `self-edge`         | an edge starts and ends at the same actor                                                                     | no                      |
| `unsupported-fault` | a scenario uses a fault that `supported_faults` does not list                                                 | no                      |
| `empty-part`        | a present part has no step                                                                                    | no                      |
| `step-order`        | a step comes after a step of a later part                                                                     | no                      |
| `schema-version`    | a lesson uses an addition of a later version: `[[outcomes]]` (1.1), a step companion (1.2) or `inspect` (1.3) | yes                     |
| `outcome-step`      | an outcome names a step the lesson does not declare                                                           | no                      |
| `duplicate-outcome` | two outcomes share an id                                                                                      | no                      |
| `predict-count`     | more than three steps carry a predict question (1.2)                                                          | no                      |
| `predict-reveal`    | a predict question's `reveal` is not a later playing step of the same scenario (1.2)                          | no                      |
| `stage-coverage`    | some playing steps have a stage and others do not (1.2)                                                       | no                      |
| `lens-control`      | a `scope` or `audit` lens note names no `control`, or an `attacker` note names one (1.2)                      | no                      |
| `app-amounts`       | an app view names more or fewer amounts than its screen shows (1.2)                                           | no                      |
| `lens-order`        | a step has two lens notes of one kind, or notes out of the order attacker, scope, audit (1.2)                 | no                      |

Content rules that need the prose are not types. `lesson_schema::limits` carries their constants, and `sdc check` (P0-19) enforces them. They are: 60 words per step card, no raw HTML, and 20 KB of gzipped lesson data. The limit of 20 words per sentence is a Vale rule, not an `sdc` rule.

## Example

```toml
schema_version = "1.1"          # "1.0" to "1.4"; separate from the trace contract
id = "b1"                       # lower-case letters and digits; the folder is b1-idempotency-keys
slug = "idempotency-keys"
title = "Idempotency keys"      # 1 to 80 characters
kind = "design"                 # design | concept | application
status = "draft"                # draft | unreviewed | sme-reviewed | verified
# verified_on = "2027-01-31"    # a quoted date, exactly when status = "verified"
duration_minutes = 12           # 1 to 90
difficulty = "intermediate"     # introductory | intermediate | advanced
prerequisites = ["a2"]          # lesson ids
mitigates = ["duplicate-charge"]  # kb failure-mode note ids
notes = ["idempotency-key"]     # kb note ids
supported_faults = ["drop", "duplicate", "delay"]

[scene]                         # 1 to 9 actors, 0 to 12 edges
actors = [
  { id = "client", name = "Mobile app", icon = "mobile-app", zone = "customer", x = 96, y = 96 },
  { id = "api", name = "Payments API", icon = "payments-service", zone = "services", x = 600, y = 336 },
]
edges = [
  { id = "client-to-api", from = "client", to = "api", style = "sync" },   # the request
  { id = "api-to-client", from = "api", to = "client", style = "sync" },   # the reply
]

[[scenarios]]                   # 1 to 16
id = "naive-response-lost"
model = "idempotency"           # a sim-models model id
seed = "42"                     # a u64 as a string
params = { amount = { minor = "12000", currency = "EUR" }, timeout = { qty = "1000", unit = "milliseconds" } }
faults = [{ id = "lose-reply", kind = "drop", target = "api-to-client" }]  # drop the reply

[[invariants]]                  # 1 to 4
id = "charged-once"
label = "Customer charged exactly once"

[parts.stakes]
amount = { minor = "12000", currency = "EUR" }
scenario = "naive-happy"        # optional on every part: the run its steps play (see below)

[parts.naive]
scenario = "naive-happy"        # an application lesson writes link = "<lesson id>" instead

[parts.break]
scenario = "naive-response-lost"

[parts.fix]
scenario = "keyed-response-lost"

[parts.alternatives]            # 2 to 4 designs
designs = [
  { id = "unique-constraint", scenario = "unique-constraint" },
  { id = "dedupe-window", scenario = "dedupe-window" },
]

[parts.trade-offs]              # prose only: the empty table marks the part present

[parts.when-not]

[parts.compliance]
controls = ["audit-trail"]      # kb control note ids

[parts.decide]                  # 3 to 5 questions, each with 2 to 5 options
questions = [{ id = "retry-safe", options = ["key", "none"], answer = "key" }]

[[steps]]                       # 1 to 64, in anatomy order
id = "reply-lost"               # also the section id in steps.<lang>.md
part = "break"
card = "failure"                # situation | failure | mechanism | trade-off | decision | evidence
marker = "reply-lost"           # a marker in the trace of the scenario this part plays

[[outcomes]]                    # schema 1.1, optional, at most 8; the text is in steps.<lang>.md
id = "explain-the-retry"        # stable: stored progress keys on it
step = "reply-lost"             # the step that teaches it; the checklist ticks it there

[[run_values]]                  # optional, at most 8: a value the cards quote and the run decides
name = "idempotency-key"        # a slug, unique
literal = "k-1578"              # the text the cards use at the default seed (4 to 40 characters)
scenario = "keyed-reply-lost"   # the trace that carries it ...
marker = "start"                # ... in the first event with this marker ...
field = "key"                   # ... in this text field of its payload

[[run_values]]                  # schema 1.2: an amount an app view shows
name = "charged-amount"
money = { minor = "12000", currency = "EUR" }   # in place of literal
scenario = "naive-reply-lost"
marker = "charged"
field = "amount"                # a money field of the payload
```

The example is shortened: a real `design` lesson has every scenario the parts name and at least one step per part. [`design-full.toml`](../crates/lesson-schema/tests/valid/design-full.toml) is a complete one.

## Fields

| Field            | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money            | `{ minor = "<integer string>", currency = "<ISO 4217>" }`. A TOML float or integer is an error. At most 18 digits; no `X` codes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Parameter values | text, a boolean, money, a rate `{ rate = "0.0025" }` or a quantity `{ qty = "3", unit = "attempts" }`. Never a bare number.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Seed             | an unsigned 64-bit integer as a string (0 to 18446744073709551615, no leading zeros), as in the trace contract.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Slugs and ids    | lower-case letters, digits and single hyphens, starting with a letter, at most 64 characters. Lesson ids have no hyphen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Positions        | the node's centre in px, on the 8 px grid, within 1200 by 675.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Icons            | the 22 actor icons: `customer`, `mobile-app`, `browser`, `third-party-provider`, `api-gateway`, `payments-service`, `ledger`, `fraud-engine`, `message-broker`, `database`, `core-banking`, `card-network`, `regulator`, `scheduler`, `rail-switch`, `settlement-bank`, `merchant-device`, `acquirer`, `issuer`, `cache`, `worker`, `hsm`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Zones            | `customer`, `edge`, `services`, `data`, `external`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Edge styles      | `sync` (solid), `async` (dashed), `replication` (double line).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Faults           | `drop`, `delay`, `duplicate`, `reorder`, `crash-before-commit`, `crash-after-commit`, `dependency-slow`, `dependency-down`, `partition`, `clock-skew`, `inject-message`, `replica-lag`, `policy-bypass`, `concurrent-pair`, `late-return`, `file-replay`. Shape as in the trace contract: `id`, `kind`, `target` (an actor or edge id) and optional `params`. P0-13 owns the fault identifiers and must reconcile its list with this one.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Parts by kind    | `design`: all nine. `concept`: `stakes`, `alternatives`, `trade-offs`, `when-not`, `compliance`, `decide`; parts 2 to 4 optional. `application`: all nine, with `[parts.naive] link`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Part scenario    | `scenario` is required on `break` and `fix`, optional on `naive` (unless it links) and, additively (P0-82, #161), on `stakes`, `alternatives`, `trade-offs`, `when-not`, `compliance` and `decide`. It must be declared in `[[scenarios]]`. A part with none plays the fix scenario; with no fix part, the break scenario, then the first scenario by id.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Step marker      | must exist in the trace of the scenario the step's part plays: `parts.<part>.scenario`, else the fix scenario (rule above). It need not exist in other scenarios. Checked by `sdc build` (SDC071). `sdc build` writes the resolved scenario into `lesson.json` as `steps[].scenario` and `default_scenario`; the lesson page and the player read them and apply no rule of their own.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Step count       | derived from `[[steps]]`; not written in the file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Step companions  | schema 1.2 only, all optional: `stage`, `predict`, `app` and `lens` on a `[[steps]]` entry. See [Schema 1.2: step companions](#schema-12-step-companions).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Outcomes         | schema 1.1 only, optional, at most 8. `id` is unique and stable (renaming one resets stored progress); `step` is a step id. No text in `lesson.toml`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Run values       | optional, any schema version, at most 8 (P0-82, #173). `[[run_values]]` has `name` (a slug, unique), `literal` (4 to 40 letters, digits, hyphens or underscores, unique), `scenario` (declared in `[[scenarios]]`), `marker` and `field` (slugs): the literal is the text the cards use at the default seed, and the value is the text field `field` of the payload of the first event with `marker` in the trace of `scenario`. `sdc check` proves the literal against `golden/<scenario>.snap.json` (SDC100) and refuses another spelling of it in a steps file (SDC101). In a 1.2 lesson a run value may have `money` in place of `literal` (exactly one of the two): `field` then names a money field of the payload, and `sdc check` proves the minor units and the currency the same way (SDC100). `sdc build` writes the table into `lesson.json` as `run_values`. |
| Unknown fields   | an error everywhere.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

## The steps file

`steps.<lang>.md` holds the prose of one language: a `# <title>` line, then one `## <step-id>` section per step, whose text is the card body (60 words or fewer). Schema 1.1 adds two things, both optional and both plain text:

```markdown
## reply-lost: The reply is lost

The service charges the customer. Then its reply is lost.

## Outcomes

- explain-the-retry: Explain how a retry after a lost reply can charge a customer twice.
```

- **Card title.** Write it after the step id and a colon. It has 1 to 80 characters and does not count toward the 60 words. A step without a colon has no title, and the card shows "Step n".
- **Outcome texts.** One `## Outcomes` section holds a bulleted list with one `<outcome-id>: <text>` item for each `[[outcomes]]` entry, at most 160 characters each. Every outcome needs a text in every steps file, and every item needs an outcome.
- Titles and outcome texts are plain text: no emphasis, code, links or HTML, and no control, bidirectional or invisible characters. `sdc check` reports each problem (SDC077 to SDC079 and SDC085 to SDC089, [`docs/sdc-errors.md`](sdc-errors.md#lesson-schema-11-card-text)). A `1.0` lesson may use neither.
- Schema 1.2 adds `## Predict` and `## Lens` sections, below.

`sdc build` writes them into `lesson.json` beside the step bodies: `prose.<lang>.<step-id>` (typed nodes, as before), `titles.<lang>.<step-id>` and `outcome_texts.<lang>.<outcome-id>` (plain strings), and `outcomes` as in `lesson.toml`. The shape is `$defs/lessonJson` of the emitted schema.

## Schema 1.2: step companions

Schema 1.2 (P0-83) adds four optional fields to a step, for the stage tag, the predict question, the customer-app pane and the threat and compliance lens (batch 13). Each is structure only. Labels of stages, screens and lens kinds come from the site's i18n, and the question, option and note texts are plain text in `steps.<lang>.md`. A `1.0` or `1.1` lesson may use none of them, and it compiles to the same bytes as before.

```toml
schema_version = "1.2"

[[steps]]
id = "reply-lost"
part = "break"
card = "failure"
marker = "reply-lost"
stage = "reply"                 # closed list, below
predict = { options = ["retry", "wait"], answer = "retry", reveal = "charged-twice" }
app = { screen = "unknown" }    # closed set, below
lens = [
  { kind = "attacker", id = "replayed-request" },
  { kind = "audit", id = "key-log", control = "ledger-reconciliation" },
]

[[steps]]
id = "charged-twice"
part = "break"
card = "failure"
marker = "app-retry"
stage = "retry"
app = { screen = "statement", amounts = ["charged-amount", "charged-amount"] }  # paid twice
# A line that is held and has not posted: { value = "held-amount", pending = true }
```

| Field     | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stage`   | one of `request`, `authorise`, `record`, `ledger-write`, `reply`, `timeout`, `retry`, `inquiry`, `reverse`, `settle`, `reconcile` (at most twelve; the list of P1-141 on [#259](https://github.com/william-atienza/system-design/issues/259)). If any **playing step** has a stage, every playing step needs one (`stage-coverage`). A playing step is the first step of the lesson to bind its marker in the scenario it plays; a later step on the same scenario and marker shows the same moment and plays nothing new, and may have a stage or none.                                                                                                                                                                                       |
| `predict` | `options` (2 to 5 unique option ids), `answer` (one of them) and `reveal`: the step that shows the answer, a later playing step of the same scenario (`predict-reveal`). No other question is asked after the predict step and up to its reveal step (`predict-overlap`; design PRD-25). At most three steps of a lesson have one (`predict-count`). The question is never recorded and never blocks (ruling 3).                                                                                                                                                                                                                                                                                                                               |
| `app`     | `screen`, one of `idle`, `sending`, `pending`, `done`, `done-both`, `failed`, `unknown`, `statement`, `balance`; and `amounts`, names of `[[run_values]]` entries in screen order, never a written amount (ruling 4). A run value with `money` shows as the player formats it: 120.00 EUR. On a `statement`, `{ value = "<name>", pending = true }` marks a line that is held and has not posted: it reads "Pending" in place of "Payment taken" (design PANE-5). `statement` shows 1 to 3 amounts, one line each, and a name may repeat; `done-both` shows none; `balance` shows exactly 1; every other screen shows 0 or 1 (`app-amounts`). `as_of` is for `balance` only ([below](#the-age-of-a-balance)). A screen has no text of its own. |
| `lens`    | at most 3 notes, at most one of each kind, in the order `attacker`, `scope`, `audit` (`lens-order`; design LNS-4). Each has `kind`, `id` (unique in the step) and, for `scope` and `audit` only, `control`: the id of a note in `kb/controls/` (`lens-control`; `sdc check` reports a control with no note there as SDC105). One id may appear on several steps as the same note, with the same kind and control (`duplicate-id` otherwise). Attacker notes give defences and effects only.                                                                                                                                                                                                                                                    |

The texts go in two sections of each `steps.<lang>.md`, as plain text:

```markdown
## Predict

- reply-lost: What should the app do when no reply comes?
  - retry: Send the same payment again.
  - wait: Wait for the reply.
  - Reason: The key makes the second request safe, so the app retries.

## Lens

- replayed-request: A copied request sent again finds the stored reply, so it charges nothing.
- key-log: The key table records each payment once, with its stored reply.
```

- **Predict.** One item per predict step, `<step-id>: <question>` (at most 140 characters), with a nested item per option, `<option-id>: <text>` (at most 80 characters), and one nested `Reason: <text>` item (at most 40 words): why the answer is right, shown once the answer is revealed, as a part 9 question's justification. `Reason` starts with a capital, so no option id can take it. Every predict step and option needs a text in every steps file, every predict item needs a reason, and every text needs a predict step and option (SDC106).
- **Lens.** One item per lens note id, `<note-id>: <text>` (at most 50 words), in both directions (SDC107).
- Neither heading takes text after it: `## Predict: questions` is an error. A diagnostic about one item points at the item's line.

`sdc build` writes the four fields into `lesson.json` on each step as in `lesson.toml`, and for a 1.2 or later lesson `predict_texts.<lang>.<step-id>` (`question`, `options` by option id, and `reason`) and `lens_texts.<lang>.<note-id>`, as plain strings; both maps are present, perhaps empty, in every lesson of 1.2 or later and absent before it. The codes are in [`docs/sdc-errors.md`](sdc-errors.md#lesson-schema-12-step-companions).

These strings are text, never markup. Character references in the Markdown decode, so `&lt;script&gt;` in a steps file is the string `<script>`. Every consumer (the predict card, the lens, the no-script step list) must insert them with `textContent` or a text node, never `innerHTML`, as for card titles.

### The age of a balance

The screen `balance` shows one amount: a run value with `money`. With `as_of`, it also shows the age of that balance. An author never writes the age. `sdc build` reads it from the run.

```toml
[[run_values]]
name = "shown-old"
money = { minor = "50000", currency = "EUR" }
scenario = "ledger-debit-old"
marker = "balance-shown"        # the app gets the balance
field = "balance"

[[steps]]
id = "shown-with-age"
part = "fix"
card = "mechanism"
marker = "balance-shown"
app = { screen = "balance", amounts = ["shown-old"], as_of = "cache-filled" }
```

| `as_of`                     | The phone shows      | Use it when                                           |
| --------------------------- | -------------------- | ----------------------------------------------------- |
| absent                      | No line for the age  | The app does not tell the customer the age            |
| The marker of the run value | "Updated now"        | The ledger gives this balance for this screen         |
| An earlier marker           | "Updated 480 ms ago" | The balance is a copy, from a cache or a late replica |

- `as_of` is a marker in the scenario of the run value. The age is the time from the first event with that marker to the event of the run value, in milliseconds of the run.
- The event of `as_of` must have the same money in its payload, at any depth. The old value of a change (`from`) does not count.
- The event of `as_of` must not be after the event of the run value.
- If the age is more than 0 ms, the scenario of the run value must be the scenario that the step plays.
- "Updated now" does not include the network time of the answer. `sdc check` cannot know which actor is the ledger, so the reviewer checks that the ledger gave this balance.

`sdc check` reports a problem as SDC122. `sdc build` writes the age into `lesson.json` as `steps[].app.age_ms`, beside `as_of`. A lesson with no `as_of` builds to the same bytes as before.

## Schema 1.3: the inspector switch

Schema 1.3 (P1-279) adds one optional field to a step. With `inspect = true`, the reader can open the payload inspector on that step ([design record](plan/research/payload-inspector.md)). The default is off. The panel is the message inspector ([player architecture](player-architecture.md#message-inspector)).

```toml
schema_version = "1.3"

[[steps]]
id = "key-sent"
part = "fix"
card = "mechanism"
marker = "start"
inspect = true
```

- The step must send a message in the scenario that it plays. If it does not, `sdc check` reports SDC111. A step that only receives a message has no message to inspect, because the panel reads the `send` event.
- From schema 1.4 the step must send a message with content ([trace contract 1.3](trace-contract.md#message-content)). If it does not, `sdc check` reports SDC116. A 1.3 lesson has no such rule: its panel shows the fields of the `send` event.
- The events of a step start at its marker and end at the marker of the next step. The first step of a scenario starts at the first event of the run. A step that shows the same moment as an earlier step has no events.
- `inspect = true` in a `1.0`, `1.1` or `1.2` lesson is an error (`schema-version`, SDC077).
- `sdc build` writes `inspect: true` on the step in `lesson.json`. It writes nothing when the switch is off. So a lesson with no marked step has no new key.

The [authoring guide](authoring-guide.md#payload-inspector) says when a step gets the switch.

## Schema 1.4: field notes

Schema 1.4 (P1-279, slice 2) adds one optional section to a steps file. A field note says why a field of a message exists. The payload inspector can show it with the value ([design record](plan/research/payload-inspector.md)). No field of `lesson.toml` changes.

```markdown
## Fields

- Idempotency-Key: The app makes this key one time for each payment. A retry sends the same key.
- X-Customer-Id: The gateway sets this after it checks the token.
```

- An item is `<field name>: <note>`. The name is the name of a field in the `content` of a message ([trace contract](trace-contract.md#message-content)). Write it as the trace spells it.
- A note has at most 30 words, and 240 characters. It is plain text: no emphasis, code, link or HTML. A lesson has at most 32 notes.
- A note belongs to the lesson, not to a step. It applies to each field with that name, in the line, the headers and the body.
- A note is not mandatory. The section has no title and appears one time. A problem in the form is SDC114.
- `sdc check` runs each scenario. A note for a field that no message carries is SDC115.
- A `## Fields` section in a lesson before `1.4` is an error (SDC077).
- `sdc build` writes `field_notes.<lang>.<field name>` into `lesson.json`, as plain strings. A lesson with no note has no such key.

A reader that looks up a note must look at the own keys of the map only (`Object.hasOwn` in JavaScript). It must insert the note with `textContent`.

## The cloud file

`lessons/clouds.toml` holds the service names of AWS, Azure and Google Cloud and the claims about them, for all lessons ([ADR-017](adr/ADR-017-cloud-services-in-lessons.md)). It also names the icon of each service ([ADR-018](adr/ADR-018-provider-icons-in-cloud-views.md)). No `lesson.toml` has a cloud field. The types are in `crates/lesson-schema/src/cloud.rs`.

```toml
schema_version = "1.0"

[[services]] # one row for each job and cloud
job = "gateway"
cloud = "aws" # aws, azure or gcp
label = "API Gateway" # on the box, 20 characters at most
official = "Amazon API Gateway" # the full product name
icon = "aws-api-gateway" # optional: the icon of the provider on the box
setting = "A REST API" # optional
source = "https://docs.aws.amazon.com/apigateway/latest/developerguide/welcome.html"
checked = "2026-12-24"

[[lessons]]
id = "e2"
treatment = "existing-runs" # same, names-only or existing-runs
boxes = [{ actor = "api", job = "gateway" }]

[[lessons.behaviours]] # one row of the table; each run is in one behaviour
name = "A fixed quota" # 40 characters at most
runs = ["fixed-quota-burst"]
step = "alt-fixed-quota" # optional: the step that shows the sentence
aws = { claim = "differs", sentence = "API Gateway: a quota is a target, not a hard limit.", source = "https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-api-usage-plans.html", checked = "2026-12-24" }
# azure and gcp have the same form

[[options]] # a service to compare; 2 or 3 rows with the same jobs and cloud are one group
jobs = ["client-limits"] # one or more jobs with the same service, or only "own-code"
cloud = "aws"
lesson = true # only on the first row: the service on the box
official = "Amazon API Gateway, usage plans" # starts with the official name of the service row
pro = "API Gateway keeps the counts, so you operate no store."
con = "The limits are targets, not hard limits: a client can exceed its quota."
when = "When a small error in a count does no damage."
source = "https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-api-usage-plans.html"
checked = "2026-12-25"
```

- **Service.** A row has `label` and `official`. If the cloud has no service for the job, it has `own_code = true` instead, and the box says "Your code".
- **Nearest service.** Optional, only with `own_code = true`: `nearest = { label = "Route 53", official = "Amazon Route 53", icon = "aws-route-53" }`. The label has 15 characters at most, and `icon` is optional. Line 2 of the box is then "Your code + Route 53", with the icon at its end (**CLD-29**). The compiled actor has the icon as the optional field `nearest`.
- **Icon.** Optional. A name of `packages/site/src/cloud-icons/icons.json` that starts with the cloud id and a hyphen: `aws-`, `azure-` or `gcp-`. The box then shows the icon of the provider in its tile ([ADR-018](adr/ADR-018-provider-icons-in-cloud-views.md), **CLD-25**). A row with `own_code = true` has no icon. A row with no icon shows the neutral icon of the actor. `sdc check` refuses an icon with another cloud id, or on a row with `own_code` (SDC118). It does not read `icons.json`: the site build does. The compiled actor has the icon as the optional field `logo`.
- **A new icon.** An icon needs a file in `packages/site/public/cloud-icons/` and a row in `icons.json` with its source and its SHA-256. The site build stops on a name or a file that the record does not have. The steps are in the [authoring guide](authoring-guide.md#cloud-views).
- **Claim.** `same`: the documentation agrees with the runs, and there is no sentence. `differs`: the service does the job in another way. `absent`: the service does not have the behaviour. The two last have a sentence.
- **Sentence.** 20 words at most, plain text. It starts with the label of a service of the lesson and a colon. It shows at the end of the card of `step`, or of the first step that plays one of the runs.
- **Treatment.** `same`: the design is the same on each cloud, and the lesson has no other field. `names-only`: each claim is `same`. `existing-runs`: any claim.
- **Notes.** `[[lessons.notes]]` has `cloud`, `text` (20 words at most), `source` and `checked`. A lesson has 3 at most. They show under the table.
- **Options.** Optional ([ADR-019](adr/ADR-019-service-options-in-cloud-views.md), **CLD-30** to **CLD-35**). A cloud page shows the groups for the jobs of its lesson. `pro`, `con` and `when` have 20 words at most, and `when` starts with "When" or "For". An option makes no claim about a run. The group `own-code` is on each cloud page, as the last one, and has no `lesson` row. If one row of a group is older than 180 days, the page does not show the group. The names on the boxes stay.
- **Source.** An `https` page of the provider: `docs.aws.amazon.com`, `aws.amazon.com`, `learn.microsoft.com`, `cloud.google.com` or `docs.cloud.google.com`. For a service with PostgreSQL in its official name, also `www.postgresql.org`. `sdc check` refuses this host in other rows (SDC118).
- **Check date.** The day on which you read the source. After 180 days, or if a claim or a service is missing, the page of that cloud shows the General names for the whole lesson. The build does not fail. A warning comes 30 days before.
- **No row.** A lesson with no row has its cloud pages, with the General names and one sentence that says so.

The problems are SDC117 to SDC121 ([`docs/sdc-errors.md`](sdc-errors.md#cloud-services)). The Technical Writer reviews each name and sentence. The Fintech SME Reviewer reviews each `differs` and `absent` claim.

## Build outputs

- `pnpm lesson:types` emits the JSON Schema with `cargo run -p lesson-schema --bin emit-schema` and writes `packages/player/src/generated/lesson-v1.ts`. The root `typecheck`, `lint` and `test` scripts run it first.
- `pnpm lesson:check` runs every fixture through the emitted schema and fails if it judges one differently from the Rust types. `make web` runs it.
- `emit-schema --out <file>` writes the schema to a file for other tools.

## Design names

A steps file can name the design of a scenario (P1-105), in one more section of plain text:

```markdown
## Designs

- json-rename-checked: JSON with a schema
- json-long-id: the naive design
```

- The section is optional. Without a name, the player makes one from the place of the run in the lesson: "the naive design", "the fixed design", or the id of an alternative with spaces, such as "the unique reference design".
- Give a name when that rule is wrong. Examples: an id with an abbreviation ("JSON"), or a run after the fix that is not the fixed design.
- An item is `<scenario-id>: <name>`. The scenario must be in `[[scenarios]]`. The name has at most 40 characters and no full stop at its end. A problem is SDC112.
- Write the name as it follows "Now showing": "the longer wait", "Protobuf". Compare mode and the inspector remove "the " at the start and give the name a capital: "Longer wait".
- Two scenarios can have the same name, such as two runs of one design.
- `sdc build` writes `design_names.<lang>.<scenario-id>` into `lesson.json`, as plain strings. A lesson with no name has no such key.

## Table columns

An actor of the scene that holds rows can name the two columns after the key, for each of its tables (P1-255):

```toml
[[scene.actors]]
id = "payments"
name = "Payments service"
icon = "payments-service"
zone = "services"
x = 200
y = 296
columns = [
  { table = "withdrawals", fields = ["state", "attempt"] },
  { table = "transactions", fields = ["read+version", "write"] },
]
```

- `columns` is optional. Without it, the store is one table that shows `status` and the first amount (K-7), as before.
- `columns` has one or two tables. `table` is the name that the rows have in the trace. Each table has its own header, in this order, and a header adds one line to the height of the node (NEP-11).
- `fields` has exactly two different columns. The table draws them in this order, in each run and at each width.
- A column is one row field, or two with `+` between them. One cell then shows both: `500.00 EUR v1`. The heading is the first field.
- A run must give each field to a row of that table. If not, `sdc check` reports SDC096. If a scenario cannot run, its rows are not known, and there is no SDC096: `sdc build` reports the scenario.
- A table that `columns` does not name keeps the first choice (K-7), under its own header.
- A cell writes `milliseconds` as `ms`.
- An amount is never cut. The accessible name of a row, "What changed" and the transcript keep every field.

`sdc build` copies the names to `lesson.json`.

## Versioning

The schema version is `major.minor`. An additive change raises the minor version. A breaking change raises the major version and ships an `sdc` migration that rewrites every lesson in the same pull request (ADR-003, Compatibility). This reader accepts `1.0`, `1.1`, `1.2`, `1.3` and `1.4`; a lesson that claims a later minor version is an error until a reader that knows that version ships. A `1.0` lesson compiles to the same `lesson.json` as before 1.1, a `1.0` or `1.1` lesson to the same as before 1.2, a `1.0`, `1.1` or `1.2` lesson to the same as before 1.3, and a `1.0` to `1.3` lesson to the same as before 1.4 (`crates/sdc/tests/identity.rs` proves it for the four lessons). A lesson that uses an addition of a later version is an error, so no reader sees half a feature.

| Version | Adds                                                                                             |
| ------- | ------------------------------------------------------------------------------------------------ |
| 1.0     | The lesson (P0-18).                                                                              |
| 1.1     | `[[outcomes]]`; card titles and outcome texts in `steps.<lang>.md` (P0-82). Guides are also 1.1. |
| 1.2     | Step companions `stage`, `predict`, `app` and `lens`; predict and lens texts (P0-83).            |
| 1.3     | The step field `inspect` (P1-279).                                                               |
| 1.4     | Field notes in `steps.<lang>.md` (P1-279, slice 2).                                              |

The optional `[[run_values]]` table (#173) is additive and needs no version: any lesson may use it.

The cloud files of `sdc build` keep the schema version of their lesson. The fields `cloud` and `scene.actors[].job` are only in these files, so `lesson.json` does not change (ruling of the Solution Architect, P1-304).

The optional `columns` of an actor (P1-255) are an exception to the rule that an additive change raises the minor version. The Solution Architect ruled that they need no new version, so a lesson of any version may use them. Every valid file stays valid and builds to the same bytes. Every reader of the format ships from this repository. The trace contract is unchanged.

The optional `## Designs` section (P1-105) needs no new version, for the same reasons as `columns`. A lesson of any version may use it. Every valid file stays valid and builds to the same bytes, and every reader of the format ships from this repository. No field of `lesson.toml` changes.

Money run values and pending statement lines (#267) are part of 1.2, by the Solution Architect's ruling on P0-83. They complete the `app` field that 1.2 added: its amounts were always meant to be money, and no run value could hold one. Every valid 1.2 file stays valid and builds to the same bytes, a 1.0 or 1.1 lesson may use neither (SDC077), and every reader of the format ships from this repository, so a new version would tell no reader anything. The trace contract is unchanged.

The optional `as_of` of the `balance` screen (P1-144) is part of 1.2 and needs no new version (ruling of the Solution Architect on #403). `sdc build` writes it with `age_ms` into `steps[].app`. Every valid file stays valid and builds to the same bytes. A 1.0 or 1.1 lesson has no `app` field, so it cannot use `as_of`. The trace contract is unchanged.

A new stage, app screen or lens kind is additive and needs no new version. Renaming or removing one after a lesson uses it is a major version, as for fault kinds.

A new fault kind is additive and raises the minor version. Renaming or removing a fault kind after the first lesson ships is a major version, with an `sdc` migration.
