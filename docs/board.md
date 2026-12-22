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

Nine GitHub milestones exist: M0, M1, M2, M3a, M3b, M3c, M4, M5, M6. The plan also has M3d, M3e and M3f for module Q. P0-85 adds them, and the label `epic:E1.14`, before the module Q issues open. A task's milestone comes from the Milestone column in the plan, not from its phase.

## How it is set up

- Labels and milestones: `tools/labels/sync.sh owner/repo` (idempotent; `--dry-run` first). It never deletes labels it does not own.
- The board itself is a GitHub Project with a single-select "Status" field holding the four values above. Projects need the GraphQL API. The P0-03 author's token could not call it, so, as the spec's escalation path says, the board is escalated with `needs:arch` to the Solution Architect for the Maintainer agent to create once. P0-03 stays Under testing until the board exists and matches this document. P0-75 later adds the automation that keeps the board and the `status:*` label in step.
