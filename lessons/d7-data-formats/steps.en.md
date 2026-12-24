# Data formats: JSON, Protobuf and Avro

## stakes: A renamed field posts a fee of 0.00 EUR

One team renames a field of an event. The fee service then posts 0.00 EUR for each payment, and not 1.50 EUR (MF-133).

The payments service and the fee service do not release at the same time.

## json-event: The naive design: a JSON event with no schema

The event is JSON text. Each field has its name in the message, so a person can read it. This message has 71 bytes. The fee service finds `fee` and posts 1.50 EUR.

## rename: The payments service renames fee to fee_amount

The payments team releases first. Each event now has `fee_amount` and no `fee`. The fee service still has the old code, which reads `fee`.

## zero-fee: The fee service posts 0.00 EUR, with no error

The fee service does not know `fee_amount`, so it ignores that field. It finds no `fee`, and its code uses 0. It posts 0.00 EUR, and not 1.50 EUR. This breaks "The fee posted is the fee sent".

## check: The fix: a schema, and a check before each release

A schema lists the fields of an event and their types. A schema registry keeps each version. Before a release, the payments service sends the new schema. The registry checks that each reader can read each event. The old reader needs `fee`, so the registry rejects version 2.

## writer-schema: The event names the schema of its writer

The payments service keeps version 1. The event is Avro here: it has values and no field names. It has 31 bytes. The first 5 name the schema of the writer: one common registry adds them, not Avro. The fee service asks the registry for that schema.

## fee-right: The fee service posts 1.50 EUR

The fee service finds `fee` and posts 1.50 EUR. To rename a field safely, keep `fee` and add `fee_amount` as an optional field. Stop sending `fee` only when no reader needs it. JSON with a schema (JSON Schema) can have the same check.

## conditions: 3 conditions of the check

- Check both directions: a new reader with old events, and an old reader with new events.
- Give a money field no default of 0. With that default, the registry accepts the rename, and the reader posts 0.00 EUR.
- Compare with each kept version, not only the latest.

## alt-protobuf: Alternative: Protobuf names a field by its number

In Protobuf, a number names each field in the bytes: `fee` is number 4. So a rename changes no byte, and the message keeps its 29 bytes. Here the payments team moves `fee` to number 5 and gives number 4 to a new field, `discount`. With `discount`, the message has 32 bytes.

## reused-number: The fee service posts the discount as the fee

The old reader knows number 4 as `fee`. It posts the discount of 5.00 EUR as the fee, and not 1.50 EUR. No decoder error occurs (MF-132). Put the number of each removed field in the `reserved` list. Then the Protobuf compiler rejects a second use of that number. Not each registry rejects this change.

## registry-down: The cost of Avro: the reader needs the registry

Here the payments team adds a field, and the registry accepts version 2. Then the registry is down for 220 ms. The fee service does not have version 2 yet. It asks for that schema and gets no reply.

## sent-again: The broker sends the event again

The fee service cannot read the event, so the broker sends it again.

## late-not-lost: The fee is late, not lost

Now the registry replies. The fee service posts the fee at 320 ms, and not at 120 ms. If the registry stays down, the event waits in the log. A reader keeps each schema that it gets, so it asks one time for each version.

## costs: Pros and cons of the 3 formats

The sizes are for this message.

| Format   | Pros                               | Cons                                                                 |
| -------- | ---------------------------------- | -------------------------------------------------------------------- |
| JSON     | A person can read it               | 71 bytes. With no schema, no check finds a missing field             |
| Protobuf | 29 bytes. A rename changes no byte | A missing number reads as 0. A number used again gives a wrong value |
| Avro     | 31 bytes. Old events stay readable | A reader needs the registry                                          |

## long-id: A long ID as a JSON number

Here the payment ID is a JSON number. Payment 1 has the ID 9007199254740992, and payment 2 has 9007199254740993. Many JSON readers keep a number as double precision, which is exact only up to 9007199254740992.

## same-id: The reader gets one ID for 2 payments

The fee service posts 1.50 EUR for payment 1. Then it reads payment 2 and gets 9007199254740992: the ID of payment 1.

## lost-digits: The fee service takes payment 2 for a duplicate

It posts no fee for payment 2, so 1.50 EUR is missing. The count of "Payments not posted once" is 1 (MF-134). Send a long ID as text. Send an amount as text too (MF-46).

## places: Which format for which place

These are first choices, not rules.

| Place                           | First choice, and why                                              |
| ------------------------------- | ------------------------------------------------------------------ |
| Public API or partner message   | JSON. A partner reads it with common tools. Publish its schema too |
| Calls between your own services | Protobuf. Small messages, and types in each language               |
| Event log                       | Avro. Old events stay readable. It needs a schema registry         |

## limits: When not to use each format

- Protobuf has no decimal type: send integer minor units or a common money type.
- Proto3 reads a missing number as 0. Make each money field `optional`. Reject an event with no amount.
- Check a signature on the received bytes (lesson F6).
- Input that you do not trust: limit its size and depth. Reject a JSON name that occurs 2 times.

## old-events: A new reader reads an old event

Here the registry accepts version 2, which adds a field with a default. The fee service releases first. The payments service still writes version 1, as in the old events of the log. The event names version 1, and the registry still has it. The reader uses the default for the new field and posts 1.50 EUR.

## audit: What an auditor can check

Old events must stay readable for the full retention time (verify with SME). So keep each schema version for as long as its events. Give write access to the registry only to the release pipeline: it is a trust boundary. No check finds a change of meaning (lesson J3).

## decide-webhook: Decide: events for partners

You send payment events to partners. JSON, Protobuf or Avro? JSON, with a published schema: a partner can read it with common tools. Send each amount and each long ID as text.

## decide-internal: Decide: calls between your own services

Your services call each other for each payment. JSON, Protobuf or Avro? Protobuf: small messages, and types from the schema in each language. Never use a field number again.

## decide-log: Decide: an event log of 7 years

Your bank keeps payment events for 7 years (verify with SME), and the schema changes each year. JSON, Protobuf or Avro? Avro, with a schema registry: each event names the schema of its writer. Keep each version for as long as its events.

## decide-long-id: Decide: a 64-bit payment ID in JSON

A partner needs JSON, and your payment ID is a 64-bit integer. A JSON number, or text? Text. With double precision, 2 IDs above 9007199254740992 can become one. Then a payment looks like a duplicate.

## Designs

- protobuf-rename: Protobuf
- protobuf-reused-number: Protobuf
- json-rename-checked: JSON with a schema
- json-long-id: the naive design

## Outcomes

- explain-zero-fee: Explain how a renamed field gives a fee of 0.00 EUR with no error.
- describe-check: Describe a compatibility check and its 3 conditions.
- explain-reused-number: Explain why a team never uses a Protobuf field number again.
- weigh-formats: Name one advantage and one disadvantage of each format.
- select-format: Select a format for a public API, for service calls and for an event log.

## Predict

- rename: The fee service finds no fee in the event. What does it post?
  - error: Nothing: it stops with an error.
  - zero: A fee of 0.00 EUR.
  - Reason: The old code knows only the name fee. It uses 0 for a field that it does not find.
- alt-protobuf: The old reader gets number 4 with 5.00 EUR. What does it post as the fee?
  - discount: 5.00 EUR, the discount.
  - error: Nothing: the decoder gives an error.
  - Reason: The old reader knows number 4 as fee. The bytes do not say that the meaning changed.
