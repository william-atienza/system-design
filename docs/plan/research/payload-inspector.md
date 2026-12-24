# Payload inspector: design record (2026-12-23)

The owner asked on 2026-12-23: "design a feature where user can inspect the request and response payload so that it can see what's added in every step of the way (if any) and how it can inspect all the values in the payload". The owner then set the scope: "not all lesson should have payload. only when it matter". This page holds the design. The tasks are P1-278 to P1-288. No build work starts until the owner says continue.

## The feature in short

| Item | Value |
|---|---|
| What it is | A panel on the lesson page. It shows the request or response of a message, marks what each hop added, changed or removed, and shows each value in full. |
| Where it shows | Only on steps that the author marks with `inspect = true`. The default is off. |
| Source of the payload | The model writes it into the trace (trace contract 1.3, additive). |
| Source of the change marks | The player calculates them from the trace. No person writes a list of changes. |
| First lessons | A1, A2 and B1 |
| Milestone | M3a |
| Tasks | P1-278 to P1-288, about 92 agent-hours, in two slices |

## What the reader can do

On a step that has the inspector, the reader can do five things:

1. **See the message.** The panel shows the request line or status line, the headers and the body.
2. **See what the step changed.** Each field has a mark: Added, Changed, Removed, or no mark. A summary line gives the totals, such as "This hop adds 2 fields and removes 1".
3. **Follow the message along its route.** A route strip shows each hop of the request. The reader selects a hop to see the payload at that hop.
4. **See the request and its response together.** One tab shows the request and one tab shows the response. If the response is lost, the tab says so and gives the time.
5. **Inspect each value.** The reader selects a field to see its full value, its type, which system set it, and a note that says why the field exists.

Out of scope for the first version:

- The reader cannot edit a payload and run the lesson again. The fault deck stays the only control of a run.
- The inspector does not compare the payloads of two designs side by side in compare mode. It shows the side that the reader selects.
- The inspector does not show store rows. The "What changed" list on the step card shows them.
- A shared link does not store the open field. The link format does not change.

## Which lessons and steps have the inspector

The inspector is off by default. A step has it only when the payload teaches something. The test has three questions. One "yes" is sufficient.

1. Does a system add, change or remove a field that the design depends on? Examples: an idempotency key, a customer identity, a rate limit header.
2. Does the failure or the fix of the lesson show in the payload? Example: a retry that must send the same key.
3. Does the reader need the wire form of a value to make a decision? Example: money as an integer string.

If each answer is "no", the lesson has no inspector, no payloads and no field notes. The page shows no button and no empty panel.

| Lesson | Inspector | Reason |
|---|---|---|
| A1 Anatomy of a payment request | Yes | The lesson is about what each hop does to the request. |
| A2 Timeouts, retries, unknown outcome | Yes | The retry and the lost response show in the messages. |
| B1 Idempotency keys | Yes | The key is a field of the request. |
| D1 Dual writes, outbox, CDC | Candidate | The event message comes from the outbox row. |
| E2 Rate limiting | Candidate | The response headers tell the client its limit. |
| D7 Data formats | Candidate | P1-272 and P1-273 name three steps that can open it. |
| B2, B3, D3, E1, G1 and the toy lesson | No | The design is about state, timing or records, not about message fields. |

The content gate confirms each candidate. A candidate is a later task of about 3.8 agent-hours, or a part of the lesson task when the lesson is not built yet. No candidate has a task in this change. The same test applies to each new lesson.

## Interface

The panel has four parts: a header, a route strip, a field table and a value detail.

**How the reader opens it.**

- On a step that has the inspector, the step card gets an **Inspect message** button. The button names the message, such as "Inspect: POST /payments, API gateway to Payments service".
- The `I` key opens and closes the panel.
- In the transcript, each message row with a payload gets an Inspect button next to Show.
- A pointer user can also select a packet or an edge in the scene. This is a shortcut only. Packets stay out of the keyboard focus order, as the accessibility rules of the player require.

**Where it sits.**

- On a wide screen, the panel is a pane at the side of the scene. It does not cover the scene.
- On a narrow screen, the panel is a sheet at the bottom of the page.
- The panel is not a modal dialog. The reader can play, pause and step while the panel is open.
- **Follow steps** is on by default: the panel shows the message of the current step. The reader can pin a message. A pinned message stays until the reader removes the pin.

**The parts of the panel.**

| Part | What it shows |
|---|---|
| Header | Sender and receiver, request or response, operation, simulated time, attempt number. Tags show what a fault did: Dropped, Delayed, Duplicate, Injected. |
| Request and Reply tabs | The two messages of one exchange. If no reply arrived, the tab says "No reply. The reply was lost at 33 ms." |
| Route strip | One chip for each hop of the request. Each chip shows how many fields the hop added, changed and removed. |
| Field table | One row for each field, in groups: Request line or Status line, Headers, Body. Columns: mark, field, value. |
| Value detail | The selected field in full. |
| View control | **Fields** (the table) or **Raw** (the message as text on the wire, read only, with a Copy button). |

**Change marks.** The panel compares the message with a base message. The default base is the message of the hop before it.

| Mark | Meaning | How it shows |
|---|---|---|
| Added | The field is not in the base message. | A plus sign, the word "Added" and a colour. |
| Changed | The field is in both messages with different values. | A tilde, the word "Changed", and the old value below the new value. |
| Removed | The field is in the base message only. | A minus sign, the word "Removed", and the value with a line through it. |
| No mark | The field is the same in both messages. | Plain text. |

- A mark never uses colour only. Each mark has a sign and a word.
- **Changes only** hides the fields with no mark.
- **Compare with** changes the base: Hop before (default), Attempt before, or Nothing. "Attempt before" shows what a retry changes. In lesson B1, it shows that the retry keeps the same idempotency key.
- The first hop has no base. All its fields show with no mark, and the summary says "First hop. The app made this request."

**Example: the request of lesson A1 at the second hop.** The values are for illustration. The models set the real fields.

| Mark | Field | Value |
|---|---|---|
| | Request line | `POST /payments` |
| Removed | Header `Authorization` | `Bearer (token)` |
| Added | Header `X-Customer-Id` | `c-481` |
| Added | Header `Traceparent` | `00-4bf9...-01` |
| | Header `Idempotency-Key` | `k-7f3a` |
| | Body `amount` | 120.00 EUR |
| | Body `creditor.account` | `acc-merchant-7` |

Summary line: "This hop adds 2 fields and removes 1." The gateway checks the token, removes it, and sends the customer identity as a header.

**How the reader inspects a value.** The reader selects a row. The value detail opens below the row and shows:

- **Full value.** The panel does not cut a long value in the detail. A Copy button copies it.
- **Type.** Text, Boolean, Money, Rate or Quantity. For money, the detail shows the wire form and the display form: `{"minor": "12000", "currency": "EUR"}` and 120.00 EUR.
- **Set by.** The system that added the field and the step where it did so, such as "Added by API gateway at step 2". The link moves the player to that step.
- **History.** The value of the field at each hop, when it changed.
- **Note.** One or two sentences from the lesson author that say why the field exists.

A search box above the table filters the fields by name. Enter or Space opens a row. Up and Down move between rows. Escape closes the detail, then the panel.

## Data model

The payload comes from the trace, because the trace is the only source that the scene, the step card and the transcript read (ADR-002 rule 1).

**What the trace carries today.** A `send` event carries at most five business fields (`op`, `ref`, `key`, `amount` and `attempt`) and two flags (`injected` and `duplicate_of`). It has no request line, no headers and no body. It does not link a response to its request or a forwarded request to the request before it.

**Three sources were compared.**

| Source of the payload | Good | Bad | Decision |
|---|---|---|---|
| Only the fields of today | No contract change. No engine work. | Too thin: no headers, no body. | Slice 1 |
| The author types each payload in `lesson.toml` | Rich. No engine work. | The payload can disagree with the run after a new seed, a fault or a retry. A person must also type each change. | Rejected |
| The model writes the payload into the trace | Always agrees with the run. The player can calculate each change. Golden traces test it. | A contract change and work in each model that needs it. | Slice 2 |

**Trace contract 1.3 (additive, proposed).** Version 1.3 adds three optional fields to the payload of a `send` event. Each 1.2 trace stays valid. A writer stamps 1.3 only on a trace that uses one of the fields, so the golden traces of other lessons do not change. P1-282 writes the decision record and takes it through the architecture gate.

| Field | Type | Meaning |
|---|---|---|
| `content` | Object | The message on the wire: `format`, `line`, `headers`, `body`. |
| `reply_to` | Message id | This message is the response to that request. It makes the Request and Reply tabs. |
| `made_from` | Message id | This message forwards or continues that message. It makes the route strip and the default base of the comparison. |

```json
{
  "msg": "m2",
  "op": "pay",
  "ref": "tr-1",
  "key": "k-7f3a",
  "amount": { "minor": "12000", "currency": "EUR" },
  "attempt": 1,
  "made_from": "m1",
  "content": {
    "format": "http-request",
    "line": { "method": "POST", "path": "/payments" },
    "headers": {
      "Idempotency-Key": "k-7f3a",
      "X-Customer-Id": "c-481",
      "Traceparent": "00-4bf9...-01"
    },
    "body": {
      "amount": { "minor": "12000", "currency": "EUR" },
      "creditor.account": "acc-merchant-7"
    }
  }
}
```

Rules of `content`:

- `format` is a slug: `http-request`, `http-response`, `queue-message` or `file-record` at the start. A new format is a new slug value and needs no new version.
- `line`, `headers` and `body` are flat field maps with at most 32 fields each. A value has one of the value types of the contract: text, Boolean, null, money, rate or quantity.
- A body with levels uses a path with dots as the field name, such as `creditor.account`. Flat maps keep the comparison simple and keep the depth limit of 10.
- A field name is text of at most 64 characters, not a slug, so that a header shows with its real name.
- `reply_to` and `made_from` name a message that an earlier `send` event made. A message has at most one of each.
- The fields of today (`op`, `ref`, `key`, `amount`, `attempt`) stay. Lab parity and the scene read them. A new check makes sure that `key` and `amount` agree with the same fields in `content`.
- A model writes `content` only for the messages where the payload matters. The lesson task names them. Other messages carry no `content`.
- Content safety: each value is made up. A model never writes a real card number, token or secret. A secret shows as a placeholder, such as `Bearer (token)`. A lint rule in `sdc check` rejects a value that looks like a card number or a token.

**Lesson schema 1.3 and 1.4 (additive).** The step switch is schema 1.3. The field notes are planned for schema 1.4 (Solution Architect, #378).

- **Step switch.** One optional step field in `lesson.toml`: `inspect = true`. The default is off. `sdc check` reports a step with `inspect = true` that sends no message. A step that only receives a message has nothing to show, because the panel reads the `send` event. After slice 2, it also reports such a step when its message has no `content`. A lesson with no such step compiles to the same bytes as before.
- **Field notes (schema 1.4).** One section in each `steps.<lang>.md`, as plain text. A note belongs to the lesson, not to a step. A note has at most 30 words. `sdc check` reports a note for a field that no trace of the lesson carries. A note is not mandatory.

```markdown
## Fields

- Idempotency-Key: The app makes this key one time for each payment. A retry sends the same key.
- X-Customer-Id: The gateway sets this after it checks the token. The services behind it trust it.
```

## Fit with the player

- **One pure function.** `messageView(trace, message, base)` returns the rows of the panel with their marks. It reads the same events as the scene reducer, so the scene, the card, the transcript and the inspector cannot disagree.
- **No WebAssembly needed.** The panel reads the trace that the build made.
- **A run again.** After a new seed or a fault, the player loads a new trace. The panel reads it and shows the new values, such as a new key.
- **No work when closed.** The page builds the panel at the first open. A closed panel adds no nodes and no listeners. The size and idle budgets stay in force. P1-278 proposes the size allowance, and a lead rules on it.
- **Text only.** Each name and value goes into the page as text (`textContent`). The Raw view is text in a `pre` element. The content security policy and Trusted Types do not change.
- **Older players.** A 1.2 player that reads a 1.3 trace ignores the three new fields, as the contract already says.

Accessibility:

- The panel is a named region, "Message inspector". Focus moves to it when it opens and goes back to the button when it closes.
- The field table is a real table with a caption. A screen reader says the mark as a word: "Added, header X-Customer-Id, c-481".
- One polite message announces a new message when Follow steps is on. It is silent while the reader moves the scrubber.
- The transcript gets the same data: each message row with a payload can open its fields.
- With reduced motion, the panel opens with no slide and a new mark has no flash.

## Tasks and order

| Task | Work | Slice | Estimate |
|---|---|---|---|
| P1-278 | Design of the panel | 1 | 9.4 h |
| P1-279 | Lesson schema 1.3: step switch (the field notes are schema 1.4) | 1 | 7.5 h |
| P1-280 | Panel, slice 1: the fields of today in A1, A2 and B1 | 1 | 8.6 h |
| P1-281 | Place on the lesson page, bottom sheet, transcript button | 1 | 3.8 h |
| P1-282 | Decision record and trace contract 1.3 | 2 | 17.2 h |
| P1-283 | Engine recorder, checker rules and contract examples | 2 | 8.6 h |
| P1-284 | Panel, slice 2: marks, route strip, tabs, value detail, Raw view | 2 | 8.6 h |
| P1-285 | Payloads in the models of A1, A2 and B1 | 2 | 7.5 h |
| P1-286 | Field notes for A1, A2 and B1 | 2 | 4.7 h |
| P1-287 | Tests of the inspector | 2 | 7.5 h |
| P1-288 | Security review and the lint rule for secrets | 2 | 8.6 h |

Slice 1 is about 29 agent-hours. Slice 2 is about 63 agent-hours. The exact total is 92.0625 agent-hours.

1. Slice 1: P1-278 and P1-279, then P1-280, then P1-281. The reader gets a useful panel in A1, A2 and B1 with no contract change.
2. P1-282 must pass the architecture gate before P1-283, P1-284 and P1-285 start.
3. P1-284 and P1-285 follow P1-283. P1-286 follows P1-285.
4. P1-287 and P1-288 close the feature.

The feature changes the trace contract, the lesson schema and the lesson page. It must not run in the same batch as another task that changes those files.

## Fit with the other phases

| Phase | How the inspector helps |
|---|---|
| 1. General system design | The reader sees what each system adds to a request, such as a key, an identity or a reference. |
| 2 and 3. Design and technology fit | The `format` slug lets a lesson show the same design as an HTTP request, a queue message or a file record. A bank message format is a possible later addition for the transfer lessons. |
| 4. Sample code | A later task can compare the request that a code lab sends with the `content` of the trace. This is not part of this design. |
| Modules F and Q | The Injected tag and the Removed mark show a forged message and a removed token. The content safety rules apply to each value. |

## Decisions

The Fable lead made these decisions under delegation. The owner can change each one.

| Decision | Selected | Reason |
|---|---|---|
| Scope | Off by default; on for each step that passes the test | The owner's rule: only where the payload matters. |
| Source of the payload | The model writes it into the trace | It stays correct after a new seed, a fault or a retry. |
| Source of the change marks | The player calculates them | No person can make an error in a list of changes. |
| Shape of a body | Flat fields with dot paths | A simple comparison, and no new value type in the contract. |
| Place of the panel | A side pane, not a modal dialog | The reader sees the scene and the payload together. |
| Default behaviour | Follow steps, with a pin | The panel answers "what did this step add" with no click. |
| Edit a payload and run again | Not in the first version | It needs new request fields and new security work. |
| Delivery | Two slices | Slice 1 gives value in three lessons before the contract change. |

Open points for the gates, not for the owner:

- **Architecture gate (P1-282):** field names as text or as slugs with a display name; the name `made_from`; one `content` format list for all models.
- **Design task (P1-278):** the panel and the customer app pane use the same side of the page. The design says how the two share it.
- **Content gate (P1-286):** which fields get a note in A1, A2 and B1.
