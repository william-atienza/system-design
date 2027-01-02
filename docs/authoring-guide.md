# Authoring guide

Owner: P0-22 (Technical Writer) for lessons; the Guides section was added by P0-70 (Solution Architect). Formats: [ADR-003](adr/ADR-003-content-formats.md). Lesson fields: [`docs/lesson-format.md`](lesson-format.md). Note vocabulary: [`docs/knowledge-model.md`](knowledge-model.md). Error codes: [`docs/sdc-errors.md`](sdc-errors.md). Golden traces: [`docs/golden-traces.md`](golden-traces.md).

This guide takes you from nothing to a lesson that `sdc` accepts and builds. The worked example is the toy lesson, [`lessons/toy-request-response/`](../lessons/toy-request-response/). Open its `lesson.toml` and `steps.en.md` beside this page.

## Lessons

### Get the tool

Authors need only `sdc`, the content compiler. No prebuilt binary is published yet, so build it from the repository with a Rust toolchain (`rust-toolchain.toml` pins the version):

```sh
cargo build --locked --release -p sdc      # binary at target/release/sdc
cargo run --locked -p sdc -- check         # or run it in place, from the repository root
```

To run the golden checks you also need `cargo-insta`: `cargo install --locked --version =1.49.0 cargo-insta` (it is in the dev container). The commands below use the second form. Run them from the repository root; `--root <dir>` checks another tree.

| Command                   | What it does                                                                             | Exit status                         |
| ------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------- |
| `sdc check`               | Reads every lesson, note and guide and reports each problem with a file, line and code.  | 0 clean, 1 problems found, 2 misuse |
| `sdc build`               | Checks, then runs every scenario through the simulation and compiles lessons and traces. | the same                            |
| `sdc check --format json` | The same diagnostics as a JSON array, for tools.                                         | the same                            |

Every diagnostic has a code, such as `SDC033`. Look it up in [`docs/sdc-errors.md`](sdc-errors.md). The hint under the message says how to fix it.

### Choose the kind

A lesson has a `kind` in `lesson.toml`. The kind sets which of the nine parts it needs.

| Kind          | Use it to                                 | Parts required                                                                                                      |
| ------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `design`      | show one design fail, then hold           | all nine                                                                                                            |
| `concept`     | explain an idea with no simulation to run | `stakes`, `alternatives`, `trade-offs`, `when-not`, `compliance`, `decide`; `naive`, `break` and `fix` are optional |
| `application` | apply a design lesson to a product module | all nine; `[parts.naive]` has `link = "<lesson id>"` instead of a scenario                                          |

A missing part is SDC020. Steps must follow the order of the parts (SDC028), and every present part needs at least one step (SDC027).

### The nine parts

| #   | Part           | The learner leaves knowing                         | Card types that fit | Toy step        |
| --- | -------------- | -------------------------------------------------- | ------------------- | --------------- |
| 1   | `stakes`       | what a failure costs, in money                     | situation           | `stakes`        |
| 2   | `naive`        | the obvious design, working on a good day          | situation           | `first-attempt` |
| 3   | `break`        | the exact fault that breaks it, as a money outcome | failure             | `reply-lost`    |
| 4   | `fix`          | the mechanism that holds under the same fault      | mechanism           | `key-found`     |
| 5   | `alternatives` | two to four designs and how they differ            | decision            | `compare`       |
| 6   | `trade-offs`   | what the fix costs to run                          | trade-off           | `costs`         |
| 7   | `when-not`     | when the fix is the wrong choice                   | decision            | `when-not`      |
| 8   | `compliance`   | what an auditor could check                        | evidence            | `audit`         |
| 9   | `decide`       | the choices they must make on their own system     | decision            | `decide`        |

The six card types are `situation`, `failure`, `mechanism`, `trade-off`, `decision` and `evidence`. A step has exactly one. State a failure as a money or compliance outcome ("120.00 EUR charged as 240.00 EUR"), not as a technical event.

### The two files side by side

`lesson.toml` holds structure. `steps.en.md` holds the words. They meet at the step id.

`lesson.toml` (shortened from the toy lesson):

```toml
schema_version = "1.1"
id = "toy"
slug = "request-response"
title = "Toy: a payment request and its reply"
kind = "design"
status = "unreviewed"
duration_minutes = 5
difficulty = "introductory"
supported_faults = ["drop", "delay", "duplicate"]

[scene]
actors = [
  { id = "client", name = "Mobile app", icon = "mobile-app", zone = "customer", x = 168, y = 96 },
  { id = "service", name = "Payments API", icon = "payments-service", zone = "services", x = 600, y = 336 },
]
edges = [
  { id = "client-to-service", from = "client", to = "service", style = "sync" },
  { id = "service-to-client", from = "service", to = "client", style = "sync" },
]

[[scenarios]]
id = "naive-reply-lost"
model = "request-response"
seed = "42"
params = { variant = "naive", amount = { minor = "12000", currency = "EUR" } }
faults = [{ id = "lose-reply", kind = "drop", target = "service-to-client" }]

[[invariants]]
id = "charged-once"
label = "Customer charged exactly once"

[parts.break]
scenario = "naive-reply-lost"

[[steps]]
id = "reply-lost"
part = "break"
card = "failure"
marker = "charged"
```

`steps.en.md`:

```markdown
# Toy: a payment request and its reply

## reply-lost: The reply is lost

The service charges the customer. Then its reply is lost.
```

How each piece connects:

- **Scenario.** One run of one simulation model with fixed inputs. `model` names a model built into `sim-models`; `request-response` is the toy model. Give a scenario to every part that plays a simulation: the toy plays `naive-reply-lost` in `naive` and `break`, and `fixed-reply-lost` in `fix`.
- **Fault.** A failure injected into a scenario. `kind` must appear in the lesson's `supported_faults`, and `target` must be an actor or an edge id. Here the reply edge drops its message. A fault that changes nothing in the run fails `sdc build` (SDC074).
- **Seed.** A string holding an unsigned 64-bit integer. The same model, parameters, faults and seed give the same trace, byte for byte. Use `"42"` unless the lesson is about timing or ordering.
- **Invariant.** A rule the system must keep, such as "Customer charged exactly once". One to four per lesson. The invariant bar will show it broken when the trace breaks it. The bar is not on `main` yet.
- **Marker.** A named point in a trace. A step's `marker` must exist in the trace of the scenario its part plays: the part's own scenario (`naive`, `break` or `fix`), else the fix scenario. A lesson with no fix part uses its break scenario, then its first scenario by id. Otherwise `sdc build` fails with SDC071 and lists the markers the trace has. The toy model records `start`, `charged`, `replayed`, `timeout`, `retry`, `done` and `gave-up`, each at most once per run. The list is the `MARKERS` constant in [`crates/sim-models/src/toy/request_response.rs`](../crates/sim-models/src/toy/request_response.rs). Read the model's list before you bind a step.
- **Step id.** Lower-case letters, digits and single hyphens, starting with a letter, at most 64 characters. It is the `id` in `[[steps]]` and the heading of the section in `steps.en.md`. A step with no section is SDC030, and a section with no step is SDC031.

### Money, numbers and safe values

- Money is minor units in a string plus an ISO 4217 code, always in this exact form: `amount = { minor = "12000", currency = "EUR" }`. A number, a decimal string or an `X` currency is SDC011. `12000` EUR minor units is 120.00 EUR.
- Other values are text, a boolean, a rate (`{ rate = "0.0025" }`) or a quantity (`{ qty = "3", unit = "attempts" }`). Never a bare number.
- In prose, write an amount the way a reader says it, with the code: "120.00 EUR".
- Use clearly fake data. Never write a real account number, card number, name or credential.

### Limits

| Item                            | Limit                 | Code                        |
| ------------------------------- | --------------------- | --------------------------- |
| Words in one step card body     | 60 or fewer           | SDC033                      |
| Words in one sentence           | 20 or fewer, per Vale | Vale                        |
| Actors (nodes) in the scene     | 9                     | SDC013                      |
| Edges                           | 12                    | SDC013                      |
| Outcomes (checklist items)      | 8                     | SDC013                      |
| Invariants                      | one to four           | SDC013                      |
| "Decide" questions              | three to five         | SDC013                      |
| Options in one question         | two to five           | SDC013                      |
| Alternative designs             | two to four           | SDC013                      |
| Scenarios                       | 16                    | SDC013                      |
| Steps                           | 64                    | SDC013                      |
| Card title / outcome text       | 80 / 160 characters   | SDC087, SDC088              |
| Predict questions (schema 1.2)  | three steps           | SDC102                      |
| Predict question / option text  | 140 / 80 characters   | SDC106                      |
| Predict reason                  | 40 words              | SDC106                      |
| Lens notes on one step          | 3, one of each kind   | SDC013, SDC109              |
| Lens note text                  | 50 words              | SDC107                      |
| Amounts on one app screen       | 1 (statement: 3)      | SDC108                      |
| Compiled `lesson.json`, gzipped | 20 KB                 | SDC075                      |
| Actor name (shown on the node)  | 20 characters         | none: the player cuts at 20 |

Actor names render at 14 px, or 12 px when the scene is scaled below 0.86. `sdc` allows 32 characters, but the player cuts a name at 20 (`NAME_MAX` in `packages/player/src/render/svg/node.ts`) and shows the full name only to assistive technology. Write 20 or fewer.

**Scene geometry.** A position is the centre of the box, in px on the 8 px grid, on a 1200 by 675 scene. The box sizes come from [`packages/player/src/render/svg/constants.ts`](../packages/player/src/render/svg/constants.ts):

| Box             | Width | Height                  |
| --------------- | ----- | ----------------------- |
| node            | 272   | 64                      |
| store or ledger | 352   | 96 plus 24 for each row |

A scene with a primary and a replica shows where each one is, in the names of the boxes: "Primary, zone A" and "Replica, zone B" in one region, or "Region A" and "Region B". The place must agree with the delays of the model. Do not write the name of a real region, such as eu-west-1. A lesson with one database shows no place.

Keep a 24 px margin between every box and the edge of the scene, and the whole box inside 675 high. That puts node centres at x from 160 to 1040 and store centres at x from 200 to 1000. For y, a node centre runs from 64 to 616 on the grid. A store with n rows (at most 4) has its centre between 32 + (96 + 24n) / 2 and 651 - (96 + 24n) / 2. The first zone label reaches y 22 at scale 0.72, so the first box needs 10 px below it. The toy lesson sits inside these ranges (client and service at x 168, store at x 1000), so it is safe to copy.

A store table shows at most 3 columns and 4 rows. Older rows fold into a "+n" count, so design the steps to need four rows or fewer. For a database table of the bank, the columns are the key, `status` and the first amount. An actor can name the two columns of each table ([`columns`](lesson-format.md#table-columns)).

**A table shows only what its store keeps.**

- A database table of the bank, or the state of our own service: you design its columns, and `status` is permitted.
- A product that you do not design (a cache, a queue, a log, a registry, the limits of a gateway): each column is a field that the documentation of the product names. This must be true in the General view and in each cloud view. Write the URL in the model document.
- A word that only describes the picture (cached, lost, done, rejected) is not a field. Show it on the rail, on the chip of the box, or in the card.
- Do not show a row that the product does not keep, or a list that is not a table of the product. Put a list in the box of the service that knows it (B3).
- In a product box with two fields or more, name the `columns`: the default puts `status` first. `columns` hides a field only in the picture. So a field that is false must not be in the row.

The other fields and their limits are in [`docs/lesson-format.md`](lesson-format.md).

### Write for the scene

Every step must be showable: a learner has to see something change when the step starts. The design language ([`docs/design-language.md`](design-language.md)) sets the limits that matter to an author.

- One idea and one focal motion per step. If a step needs two things to travel at once, split it.
- A step lights at most three state colours in the scene (PAL-9). More than three means the step is two steps.
- Bind the step to the marker where the change appears, not to a marker that comes later.
- A packet shows its `op` as a full word: `approved` gives `APPROVED` (NEP-24). Use the same word in the card. If a model must have a short `op`, add its full word to the two word lists and to `crates/sdc/tests/packet-words.json`.
- State what the learner should look at: "The service charges the customer. Then its reply is lost." names a charge and a lost message, and the scene shows both.
- Never rely on colour alone. The player pairs every state with a glyph and text, and your wording should too: say "shows it broken" or "charged twice", not "turns red".
- Reduced motion shows each step as its end state, with nothing travelling. So the card text must name the order of events ("The service charges the customer. Then its reply is lost."), because a reader with reduced motion cannot watch the order.

#### The breakdown test

A scene draws a box as its parts only when each answer is "yes" (P1-289).

1. **Build.** Does the team write this box? If a provider operates it, the cloud code test of ADR-015 applies.
2. **Hidden decision.** Does the box make a decision that the lesson teaches, and that the scene shows only as a result?
3. **No owner.** Is the inside the topic of no other lesson, published or planned?
4. **Fit.** Does the scene with the parts have 9 boxes and 12 edges at most, with a free side for each rail?

Each part is a box in the lesson scene. Do not make a separate view of the inside. One step of the lesson then says in which order to build the parts, with one test for each part. G3 is the example.

Of the 17 published lessons, only one box has four times "yes": the payment router of G3 and G4.

| Box group                                                                                  | First "no"                |
| ------------------------------------------------------------------------------------------ | ------------------------- |
| Payment router (G3, G4)                                                                    | None                      |
| Mobile app, Online banking; the store boxes, such as Outbox; Circuit breaker and its pools | 2                         |
| API gateway, Open banking API, Message broker, Schema registry                             | 1                         |
| Core banking ledger, Payment processor, Third-party provider                               | 1                         |
| Payments, Transfers and Fee services; Payments API                                         | 2: their stores are boxes |
| Primary and Replica (zone A, B), Region A, B                                               | 3: C1, H6                 |
| Reconciler, Relay, Notifications                                                           | 3: G1, K2, D4             |

### The lesson summary rule

The site shows a short summary of each lesson. There is no summary field. The site takes it from the text of the **first block of the first step**, and only if that block is a paragraph. If the first block is a heading, a list, a table or code, the summary is empty (issue #142 tracks a real field).

So, in the first step (the `stakes` step):

1. Start with one plain paragraph that states the stakes in money: "A retry can charge 240.00 EUR for a 120.00 EUR payment."
2. Put nothing before it: no heading, no list, no image.
3. Keep each sentence to 20 words or fewer. Nothing on the site cuts the summary.

### Simplified Technical English

All learner text follows this section. It uses the principles of ASD-STE100 Simplified Technical English. It does not copy the standard, and it does not claim to meet it. The Technical Writer checks it ([gate](#the-technical-writer-gate)).

**Learner text** is every text that a learner reads or hears: lesson cards, card titles, questions, options, reasons, outcomes, lens notes, app screen captions, transcript and narration sentences, and interface strings.

1. **Write short sentences.** Use 20 words or fewer in each sentence. "120.00", "p-1" and "customer's" are one word each.
2. **Give one idea in each sentence.** Write the condition first: "If the reply is lost, the app retries."
3. **Use the active voice.** Name the actor: "The service sends the debit", not "The debit is sent".
4. **Use simple tenses.** Use the simple present for the run, and the simple past for an event that is complete.
5. **Use common words.** Use "use", "start", "stop", "help" and "before", not longer words. Explain a technical term where it first appears.
6. **Use one word for one meaning.** Use the word list below. Do not change a word for variety.
7. **Do not use idioms, metaphors or filler.** Write what happens: "The timer runs out", not "The timer fires".
8. **Write a quantity as a digit.** A quantity is a count or a measure that the run shows or that a parameter sets. Examples: "2 messages", "1 more request", "for 1 day". Put a narrow no-break space (U+202F) in thousands: "1 000 ms". Write "one" as a word only where it means "a single" or "the same". Examples: "one line for each payment", "one limit for all clients". Order words ("first", "second"), "both" and "twice" stay words. Write "zero" as a word only for a balance or a tolerance: "below zero", "zero tolerance". Write "0 breaks", not "zero breaks".

#### Project word list

| Use                | Meaning                                                              | Do not use                         |
| ------------------ | -------------------------------------------------------------------- | ---------------------------------- |
| reply              | the message that a called system sends back                          | answer, response                   |
| answer             | what a learner gives to a question                                   | none                               |
| retry              | to send a request again after no reply                               | resend, try again                  |
| blind retry        | a retry with a new reference and no check of the first result        | unsafe retry                       |
| inquiry            | a question about the state of a payment; it moves no money           | lookup, status check               |
| ask                | to get information from a system, such as with an inquiry            | ask for a debit                    |
| request (verb)     | to tell a system to do work, such as a debit                         | ask                                |
| debit, credit      | the two sides of a journal entry                                     | take, put                          |
| charge             | what the customer pays                                               | bill                               |
| unknown            | the state of a payment when no reply came                            | uncertain, in doubt                |
| pending            | recorded, and not yet complete                                       | open, waiting                      |
| captured           | in A1 and A2: the debit is complete                                  | done, settled                      |
| book of record     | the one record that proves the balance                               | source of truth, system of record  |
| posting            | an entry that the ledger committed                                   | booking, ledger write              |
| event              | the message that tells other services of a posting                   | notification, signal               |
| publish            | to send an event to the broker                                       | emit, produce                      |
| checkpoint         | the mark of the last outbox row that the relay published             | offset, cursor                     |
| at least once      | each event arrives one time or more                                  | guaranteed delivery                |
| duplicate          | one event that arrives a second time                                 | repeat                             |
| polling relay      | a relay that reads the outbox table on a timer                       | poller, table scanner              |
| idempotency key    | the key that makes a retry safe                                      | dedupe key, idempotency token      |
| the timer runs out | no reply came in the timeout                                         | the timer fires, the timer expires |
| budget (time)      | how long the customer should wait                                    | SLA                                |
| timeout            | how long one caller waits                                            | time limit                         |
| allow, reject      | what an API does with a request at a rate limit                      | admit, pass, refuse, throttle      |
| send again         | to send a request again after a reply that rejected it               | retry                              |
| quota              | one client's part of a limit                                         | fair share, allowance              |
| option             | a cloud service that can do the job of a box                         | alternative, choice, candidate     |
| statement          | the processor's record of the payments of one day                    | report, settlement file            |
| line               | one entry of a statement                                             | row, record, item                  |
| break              | a difference that the reconciler records                             | exception, mismatch, discrepancy   |
| tolerance          | the largest difference that still matches                            | threshold, margin                  |
| clearing account   | the account for money that the processor owes                        | transit account, rail clearing     |
| suspense account   | the account for money that no posting explains                       | holding account                    |
| burst              | many requests from one client at one time                            | spike, flood                       |
| isolation level    | the rule for what one transaction sees of another                    | isolation mode                     |
| behaviour          | what a database does at an isolation level                           | semantics                          |
| abort              | the database stops a transaction and keeps none of its writes        | roll back, kill, cancel            |
| start again        | to do an aborted transaction again from its first read               | retry, rerun, replay               |
| wait (for a lock)  | a transaction stops until another releases a lock                    | stall, hang                        |
| deadlock           | two transactions that each wait for the other                        | deadly embrace, lock cycle         |
| lost update        | a committed write that a later write replaces with no error          | overwrite, clobber                 |
| write skew         | two transactions read the same rows and write different rows         | none                               |
| combined limit     | one limit on the sum of two rows                                     | shared cap, joint limit            |
| fee                | what a provider takes from a payment                                 | commission, cut                    |
| minor unit         | the smallest unit of a currency that a ledger holds                  | subunit, penny                     |
| minor digits       | the digits of a currency after the decimal point                     | exponent, scale, decimal places    |
| exact fee          | a fee before its rounding, with more digits                          | raw fee, unrounded fee             |
| rounding point     | the place in a calculation where the rounding occurs                 | rounding step                      |
| rounding mode      | the rule for an amount that ends in a half                           | rounding rule, rounding method     |
| rounding policy    | the document of the rounding point, the mode and the tie rule        | rounding rules                     |
| allocate           | to divide an amount so that the parts sum to the whole               | split, distribute, apportion       |
| remainder          | what is left when each part has no fraction                          | residual, leftover, rest           |
| saga               | a sequence of steps, each one commit in one service                  | distributed transaction, workflow  |
| compensation       | a new entry that gives back the money of a step                      | rollback, undo, reversal           |
| coordinator        | the service that sends the commands of a saga                        | orchestrator, saga manager         |
| command            | a request for one step of a saga                                     | instruction, call                  |
| tombstone          | a row that makes a late step impossible                              | marker row, cancel record          |
| needs-repair       | the state of a saga that a person must decide                        | failed, dead                       |
| primary            | the database that takes each write                                   | leader, master, main               |
| replica            | a database that gets a copy of each posting                          | follower, standby, secondary       |
| replication        | the primary sends a copy of each posting to the replica              | mirroring, sync (noun)             |
| copy               | what the primary sends to the replica for one posting                | duplicate                          |
| lag                | how late the replica is                                              | delay, drift                       |
| failover           | the replica becomes the primary                                      | switchover, takeover               |
| confirm            | the replica tells the primary that it wrote the copy                 | acknowledge, ack                   |
| version            | the number of a write of one balance                                 | revision, sequence                 |
| old (balance)      | a balance that a later write replaced                                | stale, outdated                    |
| schema             | the list of the fields of a message, with their types                | contract, definition               |
| schema registry    | the service that keeps each version of a schema                      | schema store, catalogue            |
| field              | one value of a message, with its name or its number                  | attribute, property, member        |
| writer, reader     | the service that makes the bytes of an event, or reads them          | producer, consumer, sender         |
| hold               | a reader posts nothing, and the event stays in the log               | park, block, quarantine            |
| fence              | to make the old primary refuse each write                            | isolate, kill, shut out            |
| epoch              | the number of the current primary; each failover adds 1              | term, generation, fencing token    |
| forwarder          | the part of a router that sends each payment to one region           | proxy, dispatcher                  |
| controller         | in a failover: the part of a router that does the failover           | orchestrator, failover manager     |
| lease              | the right to be the primary; it ends if the region does not renew it | lock                               |
| lease store        | the service that keeps the lease and the epoch                       | lock service, coordinator          |
| route table        | the region of each account, in the forwarder                         | routing map, lookup table          |
| stop (of payments) | a time in which no payment completes                                 | outage, downtime                   |
| RTO                | the longest stop that you accept                                     | recovery window                    |
| home region        | the one region that posts the debits of an account                   | owner region, master region        |
| zone A, zone B     | two data centres of one region ("availability zone" on a cloud)      | AZ, site                           |
| queue              | a broker gives each event to one free worker                         | work queue, task queue             |
| log                | a broker keeps the events in order for each reader                   | stream, topic, journal             |
| partition          | one part of a log, with its own order and one worker                 | shard, bucket                      |
| worker             | a service that takes events from the broker and posts them           | consumer, handler                  |
| key (of an event)  | the value that selects the partition of an event                     | partition key, routing key         |
| confirm (an event) | a worker tells the broker that it posted the event                   | acknowledge, ack                   |
| deliver again      | the broker sends an event that no worker confirmed                   | redeliver, try again               |
| poison message     | an event that no worker can read                                     | bad message, toxic message         |
| dead-letter store  | the place for an event that got the limit of deliveries              | dead-letter queue, DLQ             |
| go past (an event) | a worker leaves an event and reads the next one                      | skip, drop                         |
| stand-in service   | the service that decides a payment when core banking is down         | fallback, backup authoriser        |
| stand-in limit     | the largest amount that the bank agrees to risk in stand-in          | floor limit, cap, threshold        |
| used amount        | the sum of the stand-in approvals that count against a limit         | consumed, drawn, usage             |
| stand-in log       | the store that has one row for each stand-in approval                | journal, queue, advice file        |
| replay (the log)   | to send each row of the stand-in log to core banking, in order       | drain, flush, catch up             |
| refuse (a payment) | the bank says no to a payment                                        | decline, deny, reject              |
| live payment       | a payment that comes when core banking is up again                   | fresh payment, online payment      |
| fail open          | with no reply from a dependency, a service permits the request       | fail unsafe, default allow         |
| authorisation      | the question of a merchant: can the customer pay this amount         | pre-auth, approval request         |
| approve            | the bank says yes to an authorisation                                | accept, grant                      |
| hold (of money)    | money that the ledger keeps for an approved authorisation            | block, reserve, lien               |
| capture            | the request that posts the final amount of an authorisation          | completion, clearing               |
| ledger balance     | the sum of the postings of an account                                | book balance, current balance      |
| available balance  | the ledger balance minus the holds                                   | free balance, spendable balance    |
| reject a transfer  | the available balance is too low, so the ledger posts nothing        | refuse, decline                    |
| release (a hold)   | to end a hold with no posting                                        | void, free, unblock                |
| expiry time        | the time at which a hold, or a value in a cache, ends                | time to live, TTL                  |
| sweeper            | the service that releases each hold at its expiry time               | reaper, cleaner                    |
| balance authority  | the one system that decides if money is available                    | balance master, balance owner      |
| hit                | the cache has the value that a request asks for                      | cache match                        |
| miss               | the cache does not have the value that a request asks for            | fault, not found                   |
| fill (a cache)     | to write a value from the ledger into the cache                      | load, warm, populate               |
| hot key            | a key that many requests read at one time                            | popular key, hotspot               |
| herd               | many requests that reach the ledger together, because keys expire    | stampede, avalanche                |
| in line            | a request waits at the ledger, because the ledger does other work    | queued, backlog                    |
| interceptor        | code of the gateway that runs before each request                    | middleware, hook                   |
| key cache          | the cache that holds the idempotency keys and the stored replies     | dedupe cache                       |
| copy               | a request that comes again with the same idempotency key             | repeat                             |
| inbox              | the table with one row for each event that a service processed       | dedup table, processed events      |
| keep time          | how long the inbox keeps a row                                       | retention, time to live, TTL       |
| schema             | the list of the columns of a table                                   | data structure, DDL                |
| schema migration   | a change of a schema                                                 | schema evolution                   |
| version (service)  | one release of the code of a service; v1 is the old one              | build, revision                    |
| in service         | a version gets requests                                              | live, deployed, rolled out         |
| change in place    | to change the type or the unit of a column in one step               | in-place migration, big bang       |
| expand             | to add a new column, with no change to the old one                   | widen, extend                      |
| contract (a table) | to remove the old column, when no code reads it                      | cleanup, shrink                    |
| fill (a column)    | to write the new column in the rows that do not have it              | backfill, migrate data             |
| check (migration)  | a count of the rows where the old and the new column differ          | verification, diff                 |

Add a word in the same pull request as the first text that uses it.

#### How to cut

Ask of each sentence: does the learner need it to decide, or to follow the animation? If not, cut it.

- **Cut:** a fact that another card gives, scene-setting, an outcome that you already gave, and a description of what the animation shows. Example of a cut: "The message moves along the line to core banking."
- **Keep:** a number, a money amount, a caveat, a "(verify with SME)" tag, a disclaimer, and a fact that supports a decision.
- **Do not cut the order of events.** Example of text to keep: "The service charges the customer. Then its reply is lost." A reader with reduced motion does not see the order ([Write for the scene](#write-for-the-scene)).
- **Do not change the meaning.** If a cut changes a claim, ask the author.

| Before                                                                                 | After                                                  |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| An inquiry only reads. It moves no money, so it is safe to send again.                 | An inquiry moves no money, so it is safe to repeat.    |
| Every hop spends from one budget, so set every timeout again with the new hop counted. | All hops share one budget, so set every timeout again. |

#### What Vale checks

| Rule                 | Finds                                  | Level                              |
| -------------------- | -------------------------------------- | ---------------------------------- |
| `SDA.SentenceLength` | a sentence of more than 20 words       | error in lessons; else a warning   |
| `SDA.SimpleWords`    | a long word with a common synonym      | error in lessons; else a warning   |
| `SDA.Terms`          | some words that the word list replaces | error in lessons; else a warning   |
| `SDA.Compliant`      | "compliant"                            | error in lessons, notes and guides |

These rules are errors for each lesson, also a new one. `.vale.ini` has no exception for a lesson. Do not add one. Vale reads Markdown only. It does not check the active voice, `lesson.toml` or the interface strings. The Technical Writer checks those.

#### The Technical Writer gate

A pull request that adds or changes learner text needs the Technical Writer key before it merges. The rule is in the plan ([Review gates](plan/full-plan.md#operating-model)). The Technical Writer checks that:

- the text follows this section, and Vale reports no error;
- the text uses the word list;
- each sentence helps the learner to decide or to follow the animation;
- no number, amount, caveat, tag, disclaimer or claim changed by accident.

### Review states, badges and `draft`

A lesson carries one `status`. The plan's "Content status" has the full table.

| Status         | Meaning                                                          | What learners see                              |
| -------------- | ---------------------------------------------------------------- | ---------------------------------------------- |
| `draft`        | Not yet wired, or not yet through peer review.                   | Nothing: the lesson is not published           |
| `unreviewed`   | Published; the subject-matter expert (SME) gate has not passed.  | An "Unreviewed" badge                          |
| `sme-reviewed` | The SME Reviewer has passed it; the SME Verifier has not signed. | A "Not yet independently verified" badge       |
| `verified`     | The SME Verifier has signed, with a date (`verified_on`).        | A note: "AI-verified, not professional advice" |

How a `draft` lesson is handled. `sdc check` and `sdc build` check and compile it like any other lesson, so a broken marker or a long card still fails CI. The site build then leaves it out of the published lesson list. Use `draft` while a script is being written, and move to `unreviewed` when the lesson is wired to its scene and its goldens. A new lesson never starts as `verified`. Set `status = "verified"` and `verified_on = "<quoted date>"` together, only once the SME gate has passed (SDC022 otherwise).

Wording rules for learner-facing text:

- Write "commonly mapped to", never "compliant". A lesson does not state that a design satisfies a regulation. The Vale rule `SDA.Compliant` makes the word an error.
- Tag every regulatory fact and every payment-rail rule you are not sure of with "(verify with SME)". The SME Verifier clears the tag.
- Say what a source says and name it. Content is teaching material, not advice ([`docs/disclaimer.md`](disclaimer.md)).

### Checklist

Before you open a pull request:

- [ ] The folder is `lessons/<id>-<slug>` and matches `id` and `slug` (SDC004).
- [ ] The kind's required parts are all present, and each has a step.
- [ ] Every step has a `part`, a `card` and a `marker` that exists in the scenario its part plays.
- [ ] No step body is over 60 words. The first block of the first step is a paragraph.
- [ ] Money is `{ minor = "...", currency = "..." }` everywhere. Amounts in prose carry a currency code.
- [ ] Between one and four invariants, and three to five decide questions.
- [ ] The scene has at most 9 nodes and 12 edges, on the 8 px grid.
- [ ] The text follows [Simplified Technical English](#simplified-technical-english), and the Technical Writer key is requested.
- [ ] The lesson has its rows in `lessons/clouds.toml`, each with a source and a check date ([Cloud views](#cloud-views)).
- [ ] Each `icon` of a service row is in `icons.json`, and no icon file changed ([Cloud views](#cloud-views)).
- [ ] No "compliant". Uncertain rail or regulatory facts say "(verify with SME)".
- [ ] `cargo run --locked -p sdc -- check` and `cargo run --locked -p sdc -- build` exit 0.
- [ ] `make docs-lint` is clean (Vale and lychee).
- [ ] If anything under `lessons/*/golden/` changed, the pull request body has a **Golden changes** section ([`docs/golden-traces.md`](golden-traces.md)).

### Worked task: add one step to the toy lesson

1. In `lessons/toy-request-response/lesson.toml`, add the step after `reply-lost` and before `key-found` (steps follow part order):

   ```toml
   [[steps]]
   id = "money-moved"
   part = "break"
   card = "failure"
   marker = "charged"
   ```

2. In `steps.en.md`, add the section in the same place, with a title and a body of at most 60 words:

   ```markdown
   ## money-moved: The money has already left

   The customer is charged 120.00 EUR. The app still believes the payment failed.
   ```

3. Run `cargo run --locked -p sdc -- check`, then `cargo run --locked -p sdc -- build`. Both exit 0.
4. Run `cargo test --locked -p sdc --test golden`. A new step changes no scenario, so the goldens do not change. If one does, read [`docs/golden-traces.md`](golden-traces.md) before you go on. Do not use `cargo insta test --workspace` for a practice change: other `sdc` tests, such as `crates/sdc/tests/build.rs`, hard-code the toy's nine step ids, and fail when you add a step.
5. Undo the change if you only wanted to practise. The toy lesson is the published sample, so a pull request changes it only with a reason. If you keep a change, also refresh the site fixtures as [`packages/site/fixtures/lessons/README.md`](../packages/site/fixtures/lessons/README.md) says. Until then `packages/site/test/sdc-build.test.ts` fails.

### Troubleshooting

| You see                          | Cause                                                                                             | Fix                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `SDC011` on an amount            | Money written as a number or a decimal string                                                     | `{ minor = "12000", currency = "EUR" }`                            |
| `SDC012` unknown field           | A misspelt key, or a field from a newer schema                                                    | Match the field names in `docs/lesson-format.md`                   |
| `SDC013` over a limit            | Too many nodes, edges, invariants, questions or steps                                             | Cut to the limit in the table above, or split the lesson           |
| `SDC020` missing part            | The kind needs a part with no `[parts.<name>]` table                                              | Add the table, even an empty one for prose-only parts              |
| `SDC024` unknown reference       | An id names an actor, scenario or step that does not exist                                        | Fix the spelling, or declare the thing                             |
| `SDC028` step order              | A step comes after a step of a later part                                                         | Reorder the `[[steps]]` and the sections                           |
| `SDC030` or `SDC031`             | A step with no section, or a section with no step                                                 | Make the step ids and the `##` headings match                      |
| `SDC089` hidden character        | A control, bidirectional or invisible character, often pasted from a web page or a word processor | Delete it, or retype the line                                      |
| `SDC033` card too long           | More than 60 words in one step                                                                    | Cut it, or split the step                                          |
| `SDC034` raw HTML                | A tag or comment in the Markdown                                                                  | Use Markdown                                                       |
| `SDC071` marker not in the trace | The step binds a marker the scenario does not record                                              | Pick a marker that the scenario of the step's part records         |
| `SDC074` fault took no effect    | The fault targets something the run never uses                                                    | Target the edge or actor the scenario really uses                  |
| `SDC075` lesson data too large   | `lesson.json` is over 20 KB gzipped                                                               | Shorten prose or drop a scenario                                   |
| Golden check fails               | A scenario or the engine changed the trace                                                        | Follow `docs/golden-traces.md`; add the **Golden changes** section |
| Vale: "compliant"                | A banned word in learner text                                                                     | Write "commonly mapped to"                                         |

### Card titles and outcomes

Lesson schema 1.1 (P0-82) lets a lesson name each step card and list what the learner will be able to do. Both are optional, and both need `schema_version = "1.1"`. The format is in [`docs/lesson-format.md`](lesson-format.md#the-steps-file); the toy lesson ([`lessons/toy-request-response/`](../lessons/toy-request-response/)) uses both.

#### Card titles

Write the title after the step id in the section heading: `## reply-lost: The reply is lost`.

- Say what happens at this step, in a few plain words. The body below it says how and why.
- Plain text only, at most 80 characters. The title does not count toward the 60-word body.
- A step without a title shows "Step n". Give every step a title or none.

#### Outcomes

The checklist under the card reads "You will be able to", then one item per outcome. An item ticks when the step that teaches it completes.

1. In `lesson.toml`, add one `[[outcomes]]` table per item, with a stable `id` and the `step` that teaches it. At most eight.
2. In each `steps.<lang>.md`, add one `## Outcomes` section, best at the end, with a bulleted list: `- <outcome-id>: <text>`.

Write each text as something a reader can do at work, starting with a verb: "Explain how a retry can charge a customer twice." Keep it under 160 characters and to 20 words or fewer. Plain text only. Do not rename an outcome id once the lesson is published: stored progress keys on it.

### Stage, predict, app view and lens

Lesson schema 1.2 (P0-83) adds four optional companions to a step. They need `schema_version = "1.2"`; a 1.0 or 1.1 lesson stays as it is. The fields and closed lists are in [`docs/lesson-format.md`](lesson-format.md#schema-12-step-companions), the look in `docs/design/lesson-companions.md` (P1-141).

- **Stage.** Tag each step with where it is in the payment's life: `stage = "ledger-write"` reads "STEP 2 / 5 · LEDGER WRITE". Give every playing step a stage, or none (SDC104). A playing step is the first step to show its marker in its scenario; the steps after the run has ended, such as trade-offs and decide, usually show the last marker again and need no stage. Use the word that says what the step shows, not what the lesson is about: a lost reply is `reply`, its resend is `retry`.
- **Predict.** Ask the reader to guess what happens next on the two or three steps where the lesson turns, at most three (SDC102). Write `options`, the `answer`, and the `reveal` step: a later step of the same scenario that plays the answer (SDC103). Ask the next question only after that step: one question is open at a time (SDC110). Put the question, the option texts and a `Reason:` in the `## Predict` section; the reason says why the answer is right and shows once it is revealed. Nothing is stored; a wrong guess costs nothing, so make the wrong options ones a reader would pick.
- **App view.** Show what the customer sees: `app = { screen = "pending" }`. A screen has no text of its own. Any amount is a run value name (`amounts = ["charged-amount"]`), never a written amount, so the screen shows what the run decided. The run value holds the amount in `money` ([below](#values-the-run-decides)), and the phone shows it as "120.00 EUR". When a run has more than one payment, show the payment that the card speaks about. When the app got "paid" for 2 payments and the card speaks about both, use `done-both`: it reads "Both paid" and has no amount. To show the money in the account, use `balance` with one amount. Add `as_of` when the app tells the customer how old the balance is ([the age of a balance](lesson-format.md#the-age-of-a-balance)). To show a double charge, use `statement` with one amount for each debit. Mark a line that is held and has not posted: `{ value = "held-amount", pending = true }` reads "Pending" in place of "Payment taken".
- **Lens.** Add notes for the attacker view (`attacker`), the regulated scope (`scope`) or the audit trail (`audit`). A step has at most one note of each kind, in the order attacker, scope, audit (SDC109). Scope and audit notes name a note that exists in `kb/controls/` in `control` (SDC105). Write defences and effects only, never a working technique, and "commonly mapped to" for any control. Put each note's text in the `## Lens` section; one note can sit on several steps under one id.

The texts are plain text, like card titles: no emphasis, code, links or HTML (SDC106, SDC107). The `## Predict` and `## Lens` headings take nothing after them.

### Payload inspector

Lesson schema 1.3 (P1-279) adds one switch to a step: `inspect = true`. The reader can then open a panel with the fields of each message of the step. It needs `schema_version = "1.3"`. The default is off, and most steps stay off. The panel is the message inspector ([player architecture](player-architecture.md#message-inspector)).

A step gets the switch only when the message teaches something. Ask three questions. One "yes" is sufficient.

1. Does a system add, change or remove a field that the design depends on? Example: an idempotency key.
2. Does the failure or the fix of the lesson show in the message? Example: a retry that must send the same key.
3. Does the reader need the wire form of a value to make a decision? Example: money as an integer string.

If each answer is "no", do not add the switch.

```toml
[[steps]]
id = "key-sent"
part = "fix"
card = "mechanism"
marker = "start"
inspect = true
```

The step must send a message in the scenario that it plays (SDC111). In a 1.4 lesson that message must have content (SDC116). Name each marked step and its question in the pull request.

**Field notes.** Lesson schema 1.4 adds the section `## Fields` to a steps file. A note explains one field of a message, in 30 words at most ([format](lesson-format.md#schema-14-field-notes)).

- Write a note only when it teaches something. A field that explains itself has no note.
- Say why the field exists and which system sets it. Do not repeat the value.
- The note must be true for the model, in each run of the lesson.
- Do not start a second topic. Another lesson can own it.

### Which scenario a step plays

Every step plays one scenario: the run its card is bound to, and the one its marker is checked against. By default a part plays the run that suits it. `naive`, `break` and `fix` name theirs, and every other part plays the fix scenario. Any part can name a scenario of its own with an optional `scenario` key. Use it when a part should show a different run, such as the stakes step showing the naive design on the happy path before anything goes wrong:

```toml
[parts.stakes]
amount = { minor = "12000", currency = "EUR" }
scenario = "naive-happy"
```

- The key is allowed on `stakes`, `alternatives`, `trade-offs`, `when-not`, `compliance` and `decide`, besides the three parts that already have it. The scenario must be declared in `[[scenarios]]`, or `sdc check` reports `unknown-reference`.
- The step's marker must then be in that scenario's trace, not the fix scenario's (SDC071).
- A part that names none plays the fix scenario, else the break scenario, else the first scenario by id. A lesson that uses no part `scenario` key plays exactly the runs it played before.
- `sdc build` resolves this once and writes the answer into `lesson.json` as `steps[].scenario`, and `default_scenario` for the run the page loads first. The site and the player read those fields, so there is no second copy of the rule to keep in step. Do not write them in `lesson.toml`.
- It is not a schema version change. A 1.0 or 1.1 lesson may use the key.

### Cloud views

Each lesson has a page for AWS, Azure and Google Cloud ([ADR-017](adr/ADR-017-cloud-services-in-lessons.md)). Write the cloud rows of a new lesson with its first script. The fields are in the [lesson format](lesson-format.md).

**Select the treatment.** Answer these questions in order:

1. Can a cloud service hold one or more boxes of the scene? If no, the treatment is `same`.
2. Does each cloud do each run as the scene shows it? If yes, the treatment is `names-only`.
3. Can one sentence on a card correct each difference? If yes, the treatment is `existing-runs`. If no, stop and ask the lead for a new run.

**Three forms of a box.** Line 1 has 20 characters at most.

| Box                      | Line 1           | Line 2                         |
| ------------------------ | ---------------- | ------------------------------ |
| A service                | The service name | The job                        |
| Own code                 | The job          | "Your code"                    |
| Own code, near a service | The job          | "Your code + " and the service |
| Not in the file          | The General name | There is no line               |

**Give the service its icon.** A service row can have `icon`. The box then shows the icon of the provider ([ADR-018](adr/ADR-018-provider-icons-in-cloud-views.md)).

- Write a name that is in `packages/site/src/cloud-icons/icons.json`. It starts with `aws-`, `azure-` or `gcp-`.
- Do not give an icon to a Google Cloud row. Google must give its permission first (ADR-018).
- Do not give `icon` to a "Your code" row. With no `icon`, the box shows the neutral icon.
- Give a "Your code" row a `nearest` service only if that service does a part of the job, and no other box of the scene shows it. The `setting` must say which part it does, or what it does not do. The services of the three clouds can be of different kinds: Route 53 is DNS, and Cloud Load Balancing is a proxy.
- A new icon needs a row in `icons.json`. Add the file and the row in the same pull request:
  1. Download the icon archive from the icon page of the provider. Use no other site.
  2. Copy the official PNG with no change, as `packages/site/public/cloud-icons/<name>.png`. For Azure, draw the official SVG at 144 × 144 px with no other change.
  3. Write the row: `name`, `shows`, `pack`, `path` in the archive and the `sha256` of the file.
  4. If the archive is new, write its `packs` row: owner, release, URL, SHA-256, download date and terms.
- Never change an icon: no other colour, no crop, no turn, no rounded corner.
- If the provider has no icon for the service, use the nearest official icon of the same provider. Say so in `shows`, and add it to the list in ADR-018.
- A new provider, or new terms, needs a ruling of the lead before the pull request.

**Write a claim.** Each run has one claim for each cloud:

- `same`: the documentation agrees with the run. Example: B3, snapshot isolation on Aurora PostgreSQL. Its setting is REPEATABLE READ.
- `differs`: the service does the job in another way. Example: "API Gateway: a quota counts for a day, a week or a month, and is not a hard limit."
- `absent`: the service does not do this, or the failure of the run does not occur on it. Example: "Apigee: the rate limit policy uses a sliding window, not a token bucket."
- Own code has no service name. Example: the forwarder of G3 is "Your code" on each cloud, and Route 53 is only its nearest service on AWS.

**Write the options.** If a cloud has more than one good service for a job, add a group of `[[options]]` ([ADR-019](adr/ADR-019-service-options-in-cloud-views.md)):

- Write 2 or 3 rows. The first row is the service on the box, with `lesson = true`.
- Write one pro and one con for each service. The con must be a real cost for this job, not a small one.
- Start `when` with "When" or "For", and name a situation that a payment team can have.
- Do not write a price. Do not write that a service is the best one.
- Do not give the answer to a question of the lesson.
- If only one service fits, write no group. Do not add a weak option to fill a table.

**Rules for a source:**

- Open the public documentation of the provider. Write the claim from the page, not from memory.
- Use a page with a version in its address, if the provider has one: `/docs/17/`, not `/docs/current/`.
- Write the words that support the claim in the source note of the lesson, 25 words at most.
- If no page supports a claim, write no service name. Never write that a limit is exact, or that a fence is sure, if the provider does not say so.
- Do not put a number of a provider in a sentence, unless the page gives it as a limit.

**The check of 180 days.** The Fintech SME Reviewer reads each source again and writes the new check date. `sdc check` gives a warning 30 days before the limit. After the limit, the page shows the General names, and the browser tests of the cloud pages fail. The warning for the first rows starts on 2027-05-23, and their limit is 2027-06-22. The reviewer checks them before the warning starts.

The cloud code labs stay on AWS and Azure (ADR-015). For lesson F4, no own payment HSM service of Google Cloud was found ([design record](plan/research/cloud-provider-view.md)).

### Values the run decides

Some words on a card come from the run, not from the author. The key of B1 is one: the model draws it from the seed, so a learner who changes the seed sees another key in the scene, the state diff and the transcript. A card that says `k-1578` would then contradict the screen. A lesson declares such a value once and the player keeps the cards true.

Write the card as you do today, with the literal the default seed gives. Declare the value in `lesson.toml`:

```toml
[[run_values]]
name = "idempotency-key"     # a slug, unique in the lesson
literal = "k-1578"           # the text the cards use at the default seed
scenario = "keyed-reply-lost"  # the scenario whose trace carries it
marker = "start"             # the first event of that trace with this marker ...
field = "key"                # ... and the text field of its payload that holds the value
```

- **`sdc check` proves the literal.** It reads `golden/<scenario>.snap.json`, the trace at the scenario's authored seed, and fails (SDC100) when the field of the first event with the marker is not exactly the literal. When you change the seed or the model, update the golden as `docs/golden-traces.md` says, then the literal. The check never runs the model itself.
- **`sdc check` guards the spelling.** A word is a run of letters, digits, hyphens and underscores. If a card has a word that differs from the literal only in case, hyphens or underscores, such as `K-1578` or `k1578`, that is an error (SDC101): the player swaps the exact literal and would leave the other spelling at the default seed's value. A longer word (`k-15789`, `k-1578-x`) is a different word and is left alone. Emphasis around the exact literal (`_k-1578_`) is fine.
- **Write the literal as plain text** in the title, the body or an outcome. Code spans, table cells and lists work too. Do not write a template (`{{key}}`) or a placeholder: the prose has no syntax for values, so the page still reads right in the static steps, in search and in the build output.
- **The literal is 4 to 40 characters** of letters, digits, hyphens and underscores, and at most 8 values per lesson. Pick a literal that is not an ordinary word.
- **What the learner sees.** At the default seed, nothing changes. After a re-run at another seed (P1-23), the player replaces the literal with the run's value in the card, the transcript and the live announcement, as text only. The state diff, the scene and the transcript rows already read the trace, so they show the run's value on their own. If the re-run does not carry the value (no trace of that scenario, no event with the marker, no text in the field), the card keeps its literal.
- **Only values the run decides.** Do not declare an amount or a name the author chose: write it in the prose. Declare a value only when a different seed, or a different fault, gives a different one.
- **An amount on an app screen is the exception.** Declare it with `money` in place of `literal` (schema 1.2), and name a money field of the payload, such as the `amount` of a posted entry:

  ```toml
  [[run_values]]
  name = "first-debit"
  money = { minor = "12000", currency = "EUR" }
  scenario = "naive-reply-lost"
  marker = "charged"
  field = "amount"
  ```

  `sdc check` proves the minor units and the currency against the golden (SDC100). Point each amount at the event it is about: the two debits of B1 are two run values, from two entries. Cards never cite a money run value, so in prose you still write "120.00 EUR". An amount on a phone line has at most 13 characters, the minus sign included; the site build refuses a longer one. A re-run does not change the phone.

- **Not the word "key" in general.** A teaching sentence such as "the key is sent first" needs no declaration. Only the quoted example does.

`sdc build` writes the table into `lesson.json` as `run_values`, with the cards unchanged. A lesson with none builds as before.

### Template notes from B1

[B1 Idempotency keys](../lessons/b1-idempotency-keys/) is the template lesson. Copy its shape, then change the story. These are the patterns to reuse.

- **One story, one seed.** Every scenario has the same amount, seed and fault. Only the `design` parameter changes, so compare mode lines the runs up step for step.
- **A scenario for each playing part.** `naive` plays the happy run. `break` and `fix` play the same fault. The alternatives each name their own run, and parts 6 to 9 show the fix.
- **Bind where the change appears.** Choose the marker in the scenario the step's part plays. Bind both alternative steps to a marker the fix and every alternative share, such as the arrival of the retry.
- **Two steps to break it.** The first shows the fault and what the client cannot know. The second states the money outcome and names the invariant in quotes.
- **One mechanism per fix step.** Order the fix steps the way the scene shows them: the key is sent, written first, completed, then replayed.
- **Alternatives one pair at a time.** One step for each alternative, each compared with the fix only: what it shares with the fix, then where it differs. If one alternative needs more steps, it must be the first one, and the part plays its run (B2). If the part plays its second alternative, compare mode pairs the first with the second, and not with the fix (B7).
- **A second run of the fix.** A later part can play the fix with another fault or a bad input. The player calls it "the fixed design", so do not list it as an alternative. If a later run is not the fixed design, name it in the `## Designs` section of the steps file ([lesson format](lesson-format.md#design-names)). An alternative that keeps the naive design names the break run as its `scenario`.
- **Trade-offs as a table.** One card with five rows (consistency, latency, storage or cost, operations, failure behaviour), labelled indicative.
- **When not as checks.** Each item is a condition a reader can test on their own system.
- **Compliance in two cards.** First what an auditor can check, with "commonly mapped to" and a "(verify with SME)" tag. The page adds the disclaimer below the last card of the part, so a card does not repeat it. Then what the data may hold.
- **One question per decide step.** Give the situation, the options in the order of `options`, then the answer first and the reason after it.
- **One printed page.** A lesson prints as a decision card of one A4 or US Letter page (LSN-16): the stakes, the fix, the trade-off table, the `when-not` list and the decide steps. The other steps are not on paper, so the text of a fix step must not refer to them, as "as before" or "again" does. If `print.spec.ts` finds a second page, make these steps shorter.
- **Cite the catalogue.** Name the failure catalogue entry, such as "(MF-13)", after a failure claim. Tag a number or a rule with no source "(verify with SME)".
- **Name stores by role.** "Idempotency keys" and "Payment records", never two stores a reader could confuse. Only a node that shows debits and credits (a `post-entry` trace) is a ledger (ST-12): never call a table of statuses or keys a ledger, even when the model's actor id says `ledger`.

## Guides

A guide is for an architecture team that has to make a decision on its own system this week. It gives them a method, one worked case and a blank form. It does not animate anything: when the point is to watch a design fail, write a lesson.

The file layout and every field are in [`guides/README.md`](../guides/README.md). This section is about what to put in the four parts.

### Choosing the content type

| You want the reader to          | Write    |
| ------------------------------- | -------- |
| see one design break, then hold | a lesson |
| look up a pattern or a failure  | a note   |
| size, cost or decide something  | a guide  |

### The four parts

1. **stakes.** Say what it costs to skip the method, in money, with a currency and a period. Use a situation a bank or a wallet has: a payday peak, a settlement cut-off, a reconciliation break. When you name one amount, put it in `[parts.stakes] amount` as well, so that the site can show it.
2. **worked-example.** Work one realistic case from its inputs to its result. Show every step of the sum. State each assumption next to the number it produces, because the assumption is what a reader's own system will change. Put every input and every result in `figures`.
3. **template.** Give the blank form: the same inputs with empty values, and the formula or the decision table. A reader should be able to copy it into a design document unchanged.
4. **checklist.** Write one check per list item, each one a thing the reader can verify. For a decision guide, name the trade-off the reader accepts: what the chosen option costs, and which failure modes (`mf-NN` notes) it leaves open.

### Trade-offs, not answers

A decision-toolkit guide must leave the decision with the reader. For each option it compares, say what it is good at, what it costs to run, and when it is the wrong choice. Link the notes that carry the detail through `notes`: the pattern or technology notes, their `alternatives`, and the failure modes they mitigate or expose. A guide that recommends one technology with no stated cost fails review.

### Numbers and money

- Money is always minor units in a string plus a currency: `{ minor = "250000000", currency = "PHP" }`. A float or a bare integer is an error (SDC011).
- A figure is never a bare number. Use `{ qty = "186", unit = "payments-per-second" }`, `{ rate = "8" }` or `{ ms = "250" }`.
- Round in the safe direction and say so: capacity up, budget down.
- Give a result a `check` name when a formula can reproduce it. P1-84 recomputes checked figures, so a worked example cannot drift from its own arithmetic.
- In prose, write amounts the way a reader says them, with the currency code: "PHP 2,500,000.00".

### Prose rules

- Sentences of 20 words or fewer, in [Simplified Technical English](#simplified-technical-english). No raw HTML.
- Paragraphs, emphasis, headings from level 3, lists, code, links and tables only. Images, block quotes, thematic breaks and hard line breaks are errors in a guide (SDC068).
- Titles and figure values are plain text, never Markdown.

### Review

A guide starts as `draft` and passes the same SME gate as a lesson. Set `status = "verified"` and `verified_on` together, once the gate has passed.

Before opening a pull request:

```sh
cargo run --locked -p sdc -- check
cargo run --locked -p sdc -- build
```
