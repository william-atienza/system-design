# ADR-016: Message content in the trace

- **Status:** Accepted (from the merge of its pull request, with the architecture gate passed; see [README](README.md))
- **Date:** 2026-12-24
- **Deciders:** the planning lead (Fable; scope and order of the work), Solution Architect (author). The gate reviews are on the pull request.
- **Task:** P1-282
- **Review date:** 2027-06-24
- **Supersedes / Superseded by:** none. It adds a minor version under [ADR-002](ADR-002-trace-contract-and-wasm-abi.md) rule 7.
- **Amendments:** none (dated lines only; see README)

## Context

The payload inspector shows what each hop adds to a message, changes in it and removes from it. The [design record](../plan/research/payload-inspector.md) has the full design.

The trace is the only source that the player reads (ADR-002 rule 1). Until now a `send` event has at most five business fields. It has no request line, no headers and no body. It does not link a reply to its request, or a forwarded message to the message before it.

**How this was decided.** On 2026-12-24 the planning lead put slice 2 of the inspector in batch 24. The delegation rule of [ADR-007](ADR-007-adopted-owner-defaults.md) applies.

This record settles six points. The design record left three: the form of a field name, the name `made_from` and the list of formats. The security review of the design record added three: the case of a header name, a repeated header, and a dot in a body key.

## Decision

1. **Trace contract 1.3 adds three optional fields to the payload of a `send` event.** They are `reply_to`, `made_from` and `content`. Each 1.0, 1.1 and 1.2 trace stays valid.
2. **A writer stamps 1.3 only on a trace that uses one of the three fields.** No committed golden trace changes.
3. **The model writes the content.** The player calculates the changes. No author writes a payload or a list of changes.
4. **`content` has a `format` and three flat maps: `line`, `headers` and `body`.** Each map has 1 to 32 fields. A map with no field is left out, so an empty message part has one spelling.
5. **There is one list of formats for all models:** `http-request`, `http-response`, `queue-message` and `file-record`. The schema has a slug here. The engine and the checker hold the list. A new format is a new value and needs no new version.
6. **A field name is ASCII text, not a slug.** It has at most 64 characters: letters, digits, `_`, `-` and dots between levels. It starts with a letter. A header thus shows with its real name. No name can contain a letter that only looks like a Latin letter. No name is a number, because a JavaScript object moves such a key to the front.
7. **A value has a value type of the contract.** A text value has at most 256 characters, as before. This is the maximum length of one value.
8. **Header names compare without case.** `Traceparent` and `traceparent` are the same header. A reader that compares two messages does not show a change of case as "Removed" and "Added". The trace keeps the case that the sender wrote. One message cannot have two header names that differ only in case. Names in `line` and `body` compare with case.
9. **A repeated header is one field.** The model joins the values with a comma and a space, in the order that it sends them. HTTP gives the same meaning to both forms ([RFC 9110, section 5.3](https://www.rfc-editor.org/rfc/rfc9110#section-5.3)). `Set-Cookie` does not permit this, so a message shows at most one `Set-Cookie`.
10. **A dot in a body name always separates two levels.** `creditor.account` is the field `account` in the object `creditor`. A number after a dot is a position in a list, from 0. Version 1.3 cannot show a body key that contains a dot, and a model must not write one. A field cannot be a value and a level at the same time. In a header name, a dot is an ordinary character.
11. **The names of a map are in ascending order of ASCII code.** One trace thus has one spelling. The order of the fields on the wire has no meaning in the trace.
12. **`made_from` names the message that the sender received and made this message from.** A forwarded request and a forwarded reply have it. It never names the first attempt, because the sender of a retry did not receive that message. So a retry by the app has no `made_from`. A service that sends its call again names the request that it received, as in its first call. `attempt` shows a retry.
13. **`reply_to` names the request that this message answers.** The sender received the request, and the reply goes back to the actor that sent it. One message can have both links.
14. **`key` and `amount` agree with the content.** When both exist, `key` is equal to the header `Idempotency-Key` and to the body field `key`. `amount` is equal to the body field `amount`. The `key` in the `line` of a `queue-message` is a different thing: the key that selects the partition. It can differ from `key`, and no check compares the two.
15. **Each value is made up.** A secret shows as a placeholder in round brackets, such as `Bearer (token)`. P1-283 adds a check for card numbers and tokens to `sdc check`.
16. **Lab parity (P4-04) does not read the three fields** in this version.

## Options considered

| Option                                                | For                                  | Against                                                                                       | Verdict          |
| ----------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------- | ---------------- |
| Three optional fields on `send` (version 1.3)         | Additive; always agrees with the run | Each model must write its content                                                             | **Chosen**       |
| The author writes the payload in `lesson.toml`        | No contract change                   | The payload can disagree with the run after a new seed or a fault                             | Rejected         |
| A new event kind for content                          | No change to `send`                  | Two events for one message, which can disagree                                                | Rejected         |
| A body with levels, as JSON                           | The real form                        | Goes near the depth limit; the comparison and the table need more code                        | Rejected         |
| Field names as slugs with a display name              | The rule of a store row              | Two names for one field; the author must keep them the same                                   | Rejected         |
| Free text for field names                             | Any name                             | Hidden look-alike letters; number keys lose their order in JavaScript                         | Rejected         |
| An escape for a dot in a body key                     | Shows each key                       | No lesson needs it. A later minor version can add it: `\` is not a legal name character today | Rejected for now |
| A list value for a repeated header                    | Keeps each value apart               | A new value type for one rare case                                                            | Rejected         |
| `forwards` or `caused_by` as the name for `made_from` | Shorter                              | "Forwards" is wrong for a message that the sender changes; "caused by" also fits a reply      | Rejected         |

## Consequences

- Easier: the inspector can show each hop, its changes and the reply of a request.
- Harder: a model that writes content has more to keep correct. The engine refuses content that breaks a rule of this record.
- Harder: a trace with content is larger. Only the steps with an inspector need content.
- The rules on links are stricter than "an earlier `send` made this message". An actor cannot answer or forward a message that it did not receive. A wrong link would give a wrong route and wrong change marks.
- Follow-up: P1-283 puts the rules in the engine. P1-284 reads the fields in the player. P1-285 writes the content of A1, A2 and B1.

## Compatibility

A 1.2 player ignores the three fields, and shows the same scene and the same transcript. A player test holds this. The engine stays at version 1.2 until P1-283 is merged, and the checker accepts 1.3 before that. The WebAssembly exports do not change.

Note of 2026-12-24: this record, the engine part (P1-283) and the content of A1, A2 and B1 (P1-285) merged together in #401. The goldens of these three lessons change there, because their traces now use the three fields.

## Open points

- A body key that contains a dot: a later minor version, if a lesson needs it.
- The format of a bank message, such as ISO 20022: a new value of `format`, with its lesson task.
