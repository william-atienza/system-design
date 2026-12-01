---
type: technology
status: unreviewed
title: 'Apache Kafka'
category: broker
summary: 'A distributed, partitioned event log. Consumers read by offset and commit their position.'
pros:
  - 'Messages with the same key keep their order within a partition.'
cons:
  - 'A consumer that crashes after its work, but before it commits its offset, reads the same message again.'
exposes_to:
  - '[[mf-04]]'
---

# Apache Kafka

An event log split into partitions. A producer appends messages; a consumer reads them in order within a partition and records how far it has read.

## What to know before building on it

A consumer does its work and commits its offset in two steps. A crash between them means the message is read again after the restart (MF-04). A consumer that moves money must therefore be idempotent.
