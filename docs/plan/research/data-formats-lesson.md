# Lesson D7, data formats: design record (2026-12-23)

The owner asked on 2026-12-23: "add a lesson to show pros and cons of using json, protobuf and avro". This page holds the design of the lesson, its limits and the source of each fact. No SME has checked it. The task authors open each source again before use.

## The lesson in short

| Item | Value |
|---|---|
| ID and title | D7 Data formats: JSON, Protobuf and Avro |
| Module and kind | D. Messaging and workflow; `design`, all nine parts |
| Prerequisites | D1 (events), D2 (logs) |
| Question for the learner | Which format do I use for this data, and what stops a change that breaks a reader? |
| Failures | MF-132, MF-133, MF-134 |
| Milestone | M3c, before J3 |
| Tasks | P1-270 to P1-277, about 43 agent-hours |

**The main point.** No format is the best in all places. Each format moves the risk of a change to a different place. A check of each schema change, before release, stops most breaks in all three formats.

## The story

One payment of 120.00 EUR has a fee of 1.50 EUR. The payments service writes an event. The fee service reads it and posts the fee. The two services do not release at the same time.

| Part | Content |
|---|---|
| 1. Stakes | "One team renamed a field. The other service read no fee, and it posted 0.00 EUR in place of 1.50 EUR for each payment." |
| 2. Naive design | A JSON event with no schema. A person can read it. It works on the first day. |
| 3. Break it | The payments service renames `fee` to `fee_amount`. The fee service finds no `fee` and uses 0. No error occurs (MF-133). |
| 4. The fix | An event schema with a compatibility check before release. The check refuses the rename. The team keeps `fee` and adds an optional field. To remove a required field, it opens a new stream. The fix scene uses Avro with a schema registry, because the event stays in a log. |
| 5. Alternatives | Protobuf with a `.proto` file. JSON with JSON Schema. Compare mode shows one pair at a time, with the same change and the same seed. |
| 6. Trade-off table | The table below, cut to the rows that help the learner to decide. |
| 7. When not to use | Do not use Avro where the reader cannot get the schema of the writer. Do not use Protobuf where a partner must read the message without your schema. Do not use JSON numbers for long IDs or amounts. Do not encode a message again to check its signature. Check the bytes that you received (link to F6). |
| 8. Compliance notes | Old events must stay readable for the full retention time. Keep each schema version for the same time. Each such claim has the tag "(verify with SME)". |
| 9. Decide | Four questions: one for each place in "Where each format fits", and one on a long ID (MF-134). |

**Three conditions of the fix.** The lesson must show the first two, because without them the check lets the rename through. One sentence is sufficient for the third.

1. The check covers both directions: a new reader with old events, and an old reader with new events. A check of the first direction only accepts the rename, if the new field has a default.
2. A money field has no default of 0. With such a default, the old reader posts 0.00 EUR and no check refuses it. The check refuses the rename only if `fee` has no default in the old reader. With a default of null, the check accepts the rename. The reader must then stop when it finds no value.
3. The check compares the new schema with all kept versions, not only the latest. A log keeps old events.

## Pros and cons

| Row | JSON | Protobuf | Avro |
|---|---|---|---|
| Who can read the bytes | A person and each language, with no schema | A program with the schema. Without it, a tool shows only numbers and raw values | A program with the schema of the writer |
| What names a field in the bytes | The field name, in each message | A field number | Nothing. The order in the schema of the writer |
| Size of a small message | Largest: names and text digits | Small: numbers and binary values | Small: values only. A registry adds a schema ID to each message |
| Add a field | Safe if readers ignore unknown fields | Safe: old readers keep it as an unknown field | Safe if the new field has a default |
| Rename a field | Breaks readers | Safe in binary. It can break the JSON form of Protobuf | The reader gets its default, or an error if it has none. An alias helps only a reader that has it, and an old reader has none |
| Remove a field | Readers find no value | Readers get the default value. The number must become `reserved` | Safe if the reader schema has a default. If not, the read gives an error |
| Worst silent error | A missing field that the code reads as 0; a long number that loses digits | A removed field that reads as 0; a field number that a team uses again | A renamed money field with a default of 0 |
| Exact amounts | No decimal type. Send a string or integer minor units | No built-in decimal type. Send integer minor units, or a string | A `decimal` logical type with a fixed scale, or integer minor units |
| Extra parts to operate | None. JSON Schema is optional | Code generation in each build | A schema registry, or the schema in each file |

## Where each format fits

| Place | First choice | Why |
|---|---|---|
| Public API, webhook or partner message | JSON, with a published schema | Each partner can read it and test it with common tools |
| Calls between your own services | Protobuf | Generated types in each language, and small messages |
| Event log and long-term event archive | Avro, with a registry or container files | Old events stay readable. Each event names the schema of its writer, and the registry or the file keeps that schema |

These choices are defaults, not rules. A team that has one format in good use can keep it. The lesson shows the condition that changes each choice.

## Catalogue entries

| ID | Failure | Shown on |
|---|---|---|
| MF-132 | A removed field number is used again | Protobuf |
| MF-133 | A missing field is read as zero | JSON with no schema; Protobuf with implicit presence |
| MF-134 | A long numeric ID loses digits | JSON numbers |

The Avro failure in the lesson is loud, not silent. A reader that cannot get the writer schema stops, and its payments wait. This is a trade-off, not a catalogue entry.

Example for MF-134: some programs read JSON numbers as double precision. There, the IDs 9007199254740992 and 9007199254740993 become the same number. The duplicate check then drops the second payment. MF-46 is related: it covers amounts, not IDs.

## Fairness rules

1. Each format has one run where it is the best choice and one run where it fails.
2. The three formats carry the same payment, the same change and the same seed.
3. The model calculates each message size from its own encoder. The test data comes from the official libraries. The lesson says that the size is for this one message.
4. The lesson makes no speed claim. Speed depends on the library, the language and the message.
5. The lesson compares JSON with JSON Schema, not only JSON with no schema.
6. Product names stay out of the scene. "Schema registry" is a part, not a product.

## Limits

- **J3** teaches a change of meaning. The fee changes from minor units to major units. The schema stays the same, and no check refuses it. D7 teaches a change of the schema. J3 links to D7.
- **G5** teaches expand and contract for a database schema. D7 links to it and shows the difference. An event in a log stays, so a team does not remove a required field on the same stream.
- **B2 and B7** teach the money type and rounding. D7 states only how each format carries an exact amount.
- **D2** teaches logs, replay and order. D7 uses replay to show an old event with a new reader.
- **F6** teaches signatures. D7 has one line and a link.
- **K6** teaches SWIFT MT and ISO 20022. XML and bank message standards stay out of D7.
- Out: gRPC as a transport, GraphQL, MessagePack, CBOR, Thrift, Parquet and compression. No lab and no fit note. A lab needs a new request.

## The payload inspector

The payload inspector is a design that waits for the owner's review. It is not in the plan. D7 does not depend on it.

- Without the inspector, the scene shows the event as a field table with at most four rows.
- If the inspector is built before P1-273, the author turns it on for three steps. They are the renamed field, the number that is used again, and the long ID. The inspector design estimates 3.8 h for such a lesson. That time is not in the D7 estimate.

## Sources and facts

Read on 2026-12-23.

| Fact | Source |
|---|---|
| JSON integers from -(2^53)+1 to (2^53)-1 are interoperable. A receiver can limit the range and precision of numbers. | RFC 8259, section 6 |
| Do not use a Protobuf field number again. A number that is used again makes decoding ambiguous. Put a deleted number in the `reserved` list. | Protocol Buffers documentation, "Language Guide (proto 3)" |
| In proto3, a field with implicit presence that is not in the message gives the default value. For a number, it is zero. The reader cannot see the difference. An `optional` field shows it. | The same guide |
| Protobuf output is not canonical. Deterministic output is not canonical. A hash of the output is not stable across versions. | Protocol Buffers documentation, "Proto Serialization Is Not Canonical" |
| The JSON form of Protobuf puts field names in the message, does not keep unknown fields, and writes 64-bit integers as strings. | Protocol Buffers documentation, "ProtoJSON Format" |
| An Avro reader needs the schema of the writer. Avro files must include it. | Apache Avro Specification, "Data Serialization and Deserialization" |
| If the writer has no such field, the Avro reader uses its default. With no default, it gives an error. Avro matches fields by name; a reader can use aliases. | The same specification, "Schema Resolution" and "Aliases" |
| Avro has a `decimal` logical type with a precision and a fixed scale. | The same specification, "Decimal" |
| One common schema registry supports Avro, Protobuf and JSON Schema. It checks compatibility before it accepts a new version. Its default mode, BACKWARD, means that teams upgrade the consumers first. It permits a team to delete a field. A check in both directions needs a FULL mode. | Confluent documentation, "Schema Evolution and Compatibility" |
