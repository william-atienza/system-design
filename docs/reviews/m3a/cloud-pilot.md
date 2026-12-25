# SME pack: cloud claims of the pilot (P1-310)

- **Content:** the rows of A1, B3 and E2 in [`lessons/clouds.toml`](../../../lessons/clouds.toml).
- **Reviewer:** the Fintech SME Reviewer persona, an AI agent. It did not write the rows.
- **Date:** 2026-12-25. **Record:** reviews of [PR 406](https://github.com/william-atienza/system-design/pull/406).
- **State:** each claim has support in its source. A person has not verified the claims. The task stays Under testing until then.

## Sources

The table on each cloud page has the source and the check date of each claim. The words that support each claim are in [cloud-pilot-sources.md](../../plan/research/cloud-pilot-sources.md).

| Lesson | Claims                                           | Result                                                                                                  |
| ------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| A1     | One behaviour, 3 clouds: `same`                  | Supported. The settings now give the limits: 29 s by default on AWS. On Azure, more than 240 s can fail |
| B3     | 4 behaviours, 3 clouds: 9 `same`, 3 `differs`    | Supported                                                                                               |
| E2     | 4 behaviours, 3 clouds: 10 `differs`, 2 `absent` | Supported                                                                                               |

## Rulings

1. **B3, serializable on Azure.** One sentence is enough. No new run is necessary. In the two designs one transaction aborts, and the limit of the 2 wallets holds. Only the method and the error are different.
2. **E2, exact limiter.** No page says that a gateway counts exactly. The rule for later lessons:
   - A limiter claim is `same` only if a page of the provider says that the count is exact.
   - Each sentence says how the count is not exact.
   - No sentence says "allows exactly N" or "rejects request N+1".
3. **PostgreSQL documentation.** Accepted for Aurora PostgreSQL and Cloud SQL for PostgreSQL. The two keep the isolation and lock rules of the engine.
4. **`row-lock-pair` on PostgreSQL** stays `differs`.
5. **Snapshot conflict on Azure** stays `same`. The page for the wait is not read yet (open item 1).

## Open items for the SME Verifier

1. Read the part "Behavior when modifying data" of the Microsoft guide on locking and row versioning. It must say that the second writer waits, and then gets error 3960.
2. Read the page of each `differs` and `absent` claim in a browser. The tool of the reviewer read stored copies and gives summaries.
3. A1: confirm the 3 gateway steps in the field notes on each gateway. They are: check the token, remove `Authorization`, set `X-Customer-Id`.
4. No service ran in a cloud account.

## Next check

The check date of each row is 2026-12-24. After 2027-06-22 the pages show the General names, and the browser tests of the cloud view fail. `sdc check` gives a warning from 30 days before. Do the next check before 2027-05-23.

## Sign-off

| Date | SME Verifier | Result | Notes |
| ---- | ------------ | ------ | ----- |
|      |              |        |       |
