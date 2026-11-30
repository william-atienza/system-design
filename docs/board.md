# Project board and milestones

One GitHub project board tracks every task issue.

## Columns

Exactly four, matching the task statuses in the plan's "Task status workflow":

| Column        | Label                  | Moves in when                                                           |
| ------------- | ---------------------- | ----------------------------------------------------------------------- |
| Pending       | `status:pending`       | The issue exists with ID, outcome, checks, budgets, reviewer and gates. |
| In progress   | `status:in-progress`   | A branch `task/<ID>-<slug>` and a draft pull request exist.             |
| Under testing | `status:under-testing` | The pull request is ready for review and CI has started.                |
| Done          | `status:done`          | The pull request merged and post-merge checks are green.                |

There is no "Blocked" column. A blocked task keeps its status and gets a `needs:*` label.

## Milestones

Nine GitHub milestones mirror the plan: M0, M1, M2, M3a, M3b, M3c, M4, M5, M6. A task's milestone comes from the Milestone column in the plan, not from its phase.

## How it is set up

- Labels and milestones: `tools/labels/sync.sh owner/repo` (idempotent; `--dry-run` first). It never deletes labels it does not own.
- The board itself is a GitHub Project with a single-select "Status" field holding the four values above. Projects need the GraphQL API, which agents in some environments cannot call, so the Maintainer agent creates it once and P0-75 adds the automation that keeps the board and the `status:*` label in step.
