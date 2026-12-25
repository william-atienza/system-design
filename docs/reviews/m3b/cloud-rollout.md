# SME pack: cloud claims of the other lessons (P1-319)

- **Content:** the rows of A2, B1, B2, B7, C1, C2, D1, D2, D3, D7, E1, G1, G3 and G4 in [`lessons/clouds.toml`](../../../lessons/clouds.toml).
- **Reviewer:** the Fintech SME Reviewer persona, an AI agent. It did not write the rows.
- **Date:** 2026-12-25. **Record:** reviews of [PR 408](https://github.com/william-atienza/system-design/pull/408).
- **State:** a person has not verified the claims. The task stays Under testing until then.

## Sources

The table on each cloud page has the source and the check date of each claim. The words that support each claim are in two notes: [part A](../../plan/research/cloud-rollout-sources-a.md) and [part B](../../plan/research/cloud-rollout-sources-b.md).

There are 114 claims. The reviewer compared each `differs` and `absent` claim with the notes, and 15 `same` claims. It opened 7 provider pages again. It did not open the source of each claim again.

| Lesson     | Claims                            | Note   |
| ---------- | --------------------------------- | ------ |
| A2         | 3 `same`                          | Part A |
| B1         | 12 `same`                         | Part A |
| B2, B7, G1 | 3 `same` for each lesson          | Part A |
| C1         | 3 `same`, 4 `differs`, 2 `absent` | Part A |
| C2         | 6 `same`, 4 `differs`, 2 `absent` | Part A |
| D1         | 11 `same`, 1 `differs`            | Part B |
| D2         | 6 `same`, 5 `differs`, 1 `absent` | Part B |
| D3         | 6 `same`, 3 `differs`             | Part B |
| D7         | 8 `same`, 5 `differs`, 2 `absent` | Part A |
| E1         | No claim: the design is the same  | None   |
| G3         | 6 `same`, 4 `differs`, 2 `absent` | Part B |
| G4         | 2 `same`, 3 `differs`, 4 `absent` | Part B |

## Findings

| Finding                                                                                                 | State                                                           |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| G3 on Azure: the lease store had no place. In a failover of the storage account, an epoch could be lost | Corrected in PR 408: a zone-redundant account in a third region |
| D7 on Azure: a schema group can also have no compatibility mode                                         | Corrected in PR 408: "backward, forward or none"                |
| D7 on AWS and Azure, G3 on Google Cloud and G4 on AWS: the sentence said more than the page             | Corrected in PR 408: each sentence says only what the page says |

## Rulings

1. **No new run for D1, D2, D3, G3 and G4.** The outbox, the idempotent step and the fence are own code. A difference of a provider does not make a run false.
2. **The forwarder and the failover controller are "Your code"** on each cloud. No service keeps an epoch and fences a region.
3. **A page that says nothing.** The sentence says "the documentation states no fence". It does not say that the old primary accepts writes.
4. **Aurora, no loss at a failover to a replica.** Accepted. The primary and the replica use one storage volume.

## Claims that a provider can change without a notice

Read these first at the next check:

- C1 and G3: the order and the time of the copy between regions, and the fence of Aurora Global Database.
- C2: the lag of a replica, and the settings for a read after a write.
- D1 and D2: the duplicate window, the order rule and the dead-letter rule of each queue service.
- D3: how many times each workflow service can run a step.
- D7: the compatibility modes, and the formats that each registry checks.
- G4: the consistency of Cosmos DB with more than one write region, and the third region of Aurora DSQL and Spanner.

## Open items for the SME Verifier

1. Read the page of each `differs` and `absent` claim in a browser. The tool of the author and the reviewer read stored copies and gives summaries.
2. Read the lists "Open doubts" in the two notes. These are open:
   - Azure SQL Database: does the old primary accept writes after a forced failover?
   - Cloud SQL: do writes continue when the standby is down?
   - Spanner: how long is a change of the leader in a multi-region configuration?
3. No service ran in a cloud account.
4. G3 and G4: the Payments Operations Reviewer must also sign.

## Next check

The check date of each row is 2026-12-25. `sdc check` gives a warning from 2027-05-24, and one day earlier for the pilot. After 2027-06-23 the pages show the General names, and the browser tests of the cloud view fail. The Fintech SME Reviewer does the next check, before 2027-05-23 (issue [#409](https://github.com/william-atienza/system-design/issues/409)).

## Sign-off

| Date | Name | Role                         | Result | Notes     |
| ---- | ---- | ---------------------------- | ------ | --------- |
|      |      | SME Verifier                 |        |           |
|      |      | Payments Operations Reviewer |        | G3 and G4 |
