<p align="center"><img src="docs/assets/logo.png" width="240" height="240" alt="AI-Native BFSI Architecture Studio emblem: a friendly robot architect holding a glowing bank above a system diagram, in front of a city skyline, with backend and frontend language panels."></p>

# System Design

![Home page of System Design. The title is "See where the money goes when a system fails." Two buttons open the lesson and the list of lessons. A scene shows a payment of 120.00 EUR. It goes from the mobile app through the API gateway and the payments service to the core banking ledger. The reply is lost. Small badges on the lines show the time of each hop, and one badge says "lost".](docs/assets/home-hero.png)

An animated, interactive system-design course for Banking and Fintech architecture and development teams. Each lesson animates a design, breaks it with faults, and shows the trade-offs and alternatives, so teams can choose designs well.

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/william-atienza/system-design/badge)](https://scorecard.dev/viewer/?uri=github.com/william-atienza/system-design)

**Status:** Milestone M0 (walking skeleton) is being built. Task statuses are tracked in the [task tracker](docs/plan/tasks/tracker.md).

## The plan

| Document                                                                                                                                                                                 | What it holds                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Full plan](docs/plan/full-plan.md)                                                                                                                                                      | Curriculum (103 lessons in 13 modules), design language, Rust/WASM architecture, security, money failure catalogue, autonomous agent governance, time estimates and milestones |
| [Task tracker](docs/plan/tasks/tracker.md)                                                                                                                                               | Every task with owner persona, model, effort, estimate and status                                                                                                              |
| Task specs: [Phase 0](docs/plan/tasks/phase-0.md), [Phase 1](docs/plan/tasks/phase-1.md), [Phases 2 and 3](docs/plan/tasks/phase-2-3.md), [Phases 4 and 5](docs/plan/tasks/phase-4-5.md) | One agent-ready spec per task: goal, scope, deliverables, acceptance checks, definition of done, escalation                                                                    |
| [Open questions](docs/plan/tasks/open-questions.md)                                                                                                                                      | Defaults chosen where the plan was silent                                                                                                                                      |
| [Review](docs/plan/fable-review.md) and [changelog](docs/plan/review-changelog.md)                                                                                                       | Independent Fable 5.2 review and how each finding was handled                                                                                                                  |
| [`tasks.csv`](docs/plan/tasks/tasks.csv), [`tasks.json`](docs/plan/tasks/tasks.json)                                                                                                     | Machine-readable task registry                                                                                                                                                 |

The same documents are rendered as HTML in `docs/plan/site/`.

## Working on the plan

Requirements: Python 3 and pandoc.

```sh
make plan-check   # task IDs, dependencies, cycles, counts, statuses and HTML anchors
make plan-site    # render docs/plan/site/*.html from the Markdown
```

Engineering rules are in [docs/standards.md](docs/standards.md) and decisions in [docs/adr/](docs/adr/). Development is done by autonomous agents, as described in "Autonomous governance" and the "Agent implementation guide" in the full plan. Agents escalate to lead and supervisor agents, not to a human maintainer.

## Licence

Code is under the [MIT License](LICENSE). Lessons, `kb/`, `guides/` and artwork are under [CC BY 4.0](LICENSE-CONTENT). [`NOTICE`](NOTICE) says which paths each licence covers and that AI agents wrote the work. This is teaching material, not advice: see the [disclaimer](docs/disclaimer.md). To contribute, read [CONTRIBUTING.md](CONTRIBUTING.md); every commit needs a DCO sign-off.

To report a security problem, see [SECURITY.md](SECURITY.md). Please do not open a public issue for it.
