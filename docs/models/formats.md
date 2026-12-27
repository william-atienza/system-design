# Event format model (D7)

Model id: `event-formats`. Source: `crates/sim-models/src/formats.rs` and `formats/codec.rs` (P1-270). Bundle: `module-d`. The module documentation has the actors, the edges, the tables and the full rules.

The payments service writes an event with a fee. The fee service reads the bytes with its own schema and posts the fee. The model makes and reads the real bytes of each format.

## Parameters

| Name          | Default        | Values                                                                                                        |
| ------------- | -------------- | ------------------------------------------------------------------------------------------------------------- |
| `format`      | `avro`         | `json`, `protobuf`, `avro`                                                                                    |
| `change`      | `rename-fee`   | `none`, `rename-fee`, `reuse-number`, `add-field`                                                             |
| `check`       | `both`         | `none`, `backward` (new reader, old event), `both` (also old reader, new event)                               |
| `versions`    | `all`          | `latest`, `all`. The versions that the check compares with                                                    |
| `release`     | `writer-first` | `writer-first` (old reader, new events), `reader-first` (new reader, old events: a replay)                    |
| `reader`      | `service`      | `service`, `partner` (no schema and no registry)                                                              |
| `fee-default` | `none`         | `none` (required), `null`, `zero`. In Protobuf, `none` and `null` are `optional`; `zero` is implicit presence |
| `id-type`     | `text`         | `text`, `number`                                                                                              |
| `payments`    | 2              | 1 to 4                                                                                                        |
| `gap`         | 400 ms         | 1 to 60,000                                                                                                   |
| `amount`      | 120.00 EUR     | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD                                                               |
| `fee`         | 1.50 EUR       | 0 to 10^12 minor units, in the currency of `amount`                                                           |
| `discount`    | 5.00 EUR       | 1 to 10^12 minor units, in the currency of `amount`                                                           |
| `latency`     | 20 ms          | 1 to 60,000. One way, on every edge                                                                           |
| `retry-after` | 200 ms         | 1 to 60,000. The first wait before a resend. A message is sent 8 times at most                                |

A `fee` that is not zero and is in another currency than `amount` ends the run with the error `CurrencyMismatch`. The `discount` does the same if the change adds that field (`reuse-number`, `add-field`). The defaults are in EUR. So a run in another currency must give the `fee`, and the `discount` if the change uses it.

## Scenarios that teach

The other parameters keep their defaults. Each run has two payments.

| Scenario                    | Set                                                                              | Result                                                                        |
| --------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| MF-133, naive               | `json`, `rename-fee`, `check` `none`, `fee-default` `zero`                       | `fee-posted-equals-fee-sent` is violated: 0.00 EUR for each payment           |
| MF-133, fixed               | `json` or `avro`, `rename-fee`                                                   | The check refuses the rename. Each fee is 1.50 EUR                            |
| MF-133, Protobuf            | `protobuf`, `reuse-number`, `check` `none`, `reader-first`, `fee-default` `zero` | 0.00 EUR. With `none`, the reader holds the events                            |
| One direction only          | `avro`, `rename-fee`, `check` `backward`                                         | The check accepts the rename. The reader holds both events                    |
| Default of zero             | `json` or `avro`, `rename-fee`, `fee-default` `zero`                             | The check of both directions accepts the rename. 0.00 EUR                     |
| MF-132, naive               | `protobuf`, `reuse-number`, `check` `none`                                       | The discount is posted as the fee: 5.00 EUR. No decoder error                 |
| MF-132, latest version only | `protobuf`, `reuse-number`, `versions` `latest`                                  | The same result. The check accepts the change                                 |
| MF-132, fixed               | `protobuf`, `reuse-number`                                                       | The check refuses the change. Each fee is 1.50 EUR                            |
| MF-134, naive               | `json`, `change` `none`, `id-type` `number`                                      | `payment-posted-once` is violated: payment 2 looks like a repeat of payment 1 |
| MF-134, fixed               | `json`, `change` `none`                                                          | Both fees are posted                                                          |
| JSON is the best choice     | `json`, `change` `none`, `partner`                                               | The partner reads each event. With the other two formats, it holds each event |
| Protobuf is the best choice | `protobuf`, `rename-fee`, `check` `none`                                         | The rename changes no byte                                                    |
| Avro is the best choice     | `avro`, `add-field`, `reader-first`                                              | A new reader reads the old events                                             |
| Avro fails                  | `avro`, `add-field`, `dependency-down` on `registry`                             | The events wait in the log. No payment is lost                                |

An event that the reader holds is not lost and is not posted. Both invariants hold then.

## Message sizes

For payment 1 of the default values, with the ID as text. Avro has 5 more bytes for the registry prefix: a zero byte and the schema ID.

| Schema                    | JSON | Protobuf | Avro, with prefix |
| ------------------------- | ---- | -------- | ----------------- |
| Version 1                 | 71   | 29       | 31                |
| `rename-fee`, version 2   | 78   | 29       | 32                |
| `reuse-number`, version 3 | 88   | 32       | 34                |
| `add-field`, version 2    | 88   | 32       | 34                |
| Version 1, ID as a number | 69   | 20       | 22                |

These sizes are for this one message. They are not a rule for other messages.

## The tables of the registry and of the log

- `schemas` has one row for each version that the registry accepted, with the field `id`. In Avro, this ID is in the prefix of each event. A registry refuses a change that fails the check and keeps nothing: the [Confluent API](https://docs.confluent.io/platform/current/schema-registry/develop/api.html) replies with HTTP 409. So a refused version has no row, and the reply `no` shows the result.
- Each product has an ID for a version: a schema ID (Confluent, Azure), a schema version ID (Glue) or a revision ID (Pub/Sub). The model uses the version number as the ID. A real ID can be a different number or a UUID.
- `log` has the fields `version` and `size`. A record of a log has no status, so a delivery changes no row.
- Glue lists the version status [`FAILURE`](https://docs.aws.amazon.com/glue/latest/webapi/API_RegisterSchemaVersion.html). We did not find when a version gets it.

## The check

- JSON and Avro find a field by its name. The check refuses a reader field that the writer does not have, if that field has no default.
- Protobuf finds a field by its number. The check refuses a number that has a second name. This rule is strict: it also refuses a rename, which is safe in the binary form. Some registries accept that rename.
- No check can see that a default of zero is wrong for a fee.

**Write access to the registry is a trust boundary.** A person or service that can register a schema, or change the check mode, can change what each reader gets. Give write access to the release pipeline only. Readers need read access only.

## Input limits

The decoders read bytes that they do not trust. They return an error above a limit, and the reader holds the event.

| Limit                        | Value                 | Reason                                                                                       |
| ---------------------------- | --------------------- | -------------------------------------------------------------------------------------------- |
| Message                      | 1,024 B               | RFC 8259, section 9, permits a limit                                                         |
| Text or JSON name            | 256 B                 | The same                                                                                     |
| JSON depth                   | 4                     | The same. A deep message can use all of the stack                                            |
| Fields                       | 16                    | An unknown field also costs time                                                             |
| Length prefix                | The bytes that remain | The decoder compares the two before it reads. A false length must not reserve memory         |
| Varint                       | 10 bytes, 64 bits     | The Protobuf "Encoding" page gives the range                                                 |
| The same JSON name two times | Refused               | RFC 8259, section 4: the result is unpredictable. Two services could read two different fees |

Protobuf is different: if a number occurs two times, the last value is correct. The model does the same.

A Protobuf field with a known number and another wire type is an unknown field. The decoder skips it. The Python `protobuf` 7.36.1 library does the same and keeps it as an [unknown field](https://protobuf.dev/programming-guides/proto3/#unknowns). The reader then has no value for that field.

## Money in Protobuf and Avro

The model writes each amount as integer minor units, with the currency in its own field.

| Type                    | Form                                                                 | 1.50 EUR                                           | Note                                         |
| ----------------------- | -------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------- |
| `google.type.Money`     | `currency_code`, `units` (int64), `nanos` (int32, 10^-9 of one unit) | `0a 03 45 55 52 10 01 18 80 ca b5 ee 01`, 13 bytes | `units` and `nanos` must have the same sign  |
| `google.type.Decimal`   | A decimal number as a string                                         | `0a 04 31 2e 35 30`, 6 bytes                       | It has no currency                           |
| Avro `decimal`, scale 2 | The unscaled integer in `bytes`                                      | `04 00 96`, 3 bytes                                | The schema has the scale. It has no currency |

Protobuf has no built-in decimal type. The two `google.type` messages are common types that you import.

## Test vectors

| Source                                                                                                      | What it gives                                                   |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| [Protocol Buffers, "Encoding"](https://protobuf.dev/programming-guides/encoding/)                           | `08 96 01` and `12 07 74 65 73 74 69 6e 67`                     |
| [Apache Avro 1.11.1 specification](https://avro.apache.org/docs/1.11.1/specification/)                      | The zig-zag table, `36 06 66 6f 6f`, `00` and `02 02 61`        |
| [RFC 8259](https://datatracker.ietf.org/doc/html/rfc8259)                                                   | The grammar, the escapes, the names and the limits              |
| Python packages `protobuf` 7.36.1, `avro` 1.12.2, `googleapis-common-protos` 1.76.0, and `json` of Python 3 | The bytes of each event above. The test file names the commands |

Read on 2026-12-24. The registry prefix comes from the [Confluent documentation](https://docs.confluent.io/platform/current/schema-registry/fundamentals/serdes-develop/index.html).

## Markers

A run records each marker at most once.

| Marker            | It is on                                                        |
| ----------------- | --------------------------------------------------------------- |
| `change-sent`     | the first `reg` to the registry                                 |
| `change-accepted` | the `schemas` row of the new version, if the check accepts it   |
| `change-refused`  | the first `no`, if the check refuses it                         |
| `published`       | the first `evt` to the broker                                   |
| `schema-asked`    | the first `get` to the registry (Avro)                          |
| `schema-read`     | the first `def` from the registry (Avro)                        |
| `event-read`      | the first row of the `event` table                              |
| `fee-posted`      | the first fee that is right                                     |
| `wrong-fee`       | the first fee that is wrong                                     |
| `held`            | the fee service, when it first changes to `stuck`               |
| `payment-skipped` | a scene marker when the reader takes a new payment for a repeat |
| `redelivered`     | the first `evt` that the broker sends again                     |
| `done`            | a scene marker when the fee service has finished every event    |
