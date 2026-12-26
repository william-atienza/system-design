# ADR-011: Python for AI lessons

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** Product and Team Lead (author, under the [ADR-007](ADR-007-adopted-owner-defaults.md) delegation), Solution Architect (architecture gate), Principal Software Engineer (peer review), Application Security Engineer (second key on `docs/adr/`)
- **Task:** none; owner request of 2026-12-21 on owner decision 16
- **Review date:** 2027-06-22
- **Supersedes / Superseded by:** none. Extends [ADR-006](ADR-006-technology-list-and-lab-languages.md) rule 3; reverses nothing in it.
- **Amendments:** dated lines only (see README). 2026-12-26, rules 1 and 5 and the table of lessons. The owner wrote on 2026-12-26: "should use AI to determine the credit risk rating model to help fintechs/banks". Rule 8 asks for an owner decision. These words ask for AI, and the owner's earlier request permits Python in AI lessons. The owner can still select hand-set tables. Lesson N6 of module N is an AI lesson: the full lesson. Its Python is one `credit` module of the reference trainer (P1-341) and one lab (P4-94). In rule 1, "their two labs" becomes three labs. The same applies to "the two AI labs" in Compatibility. In rule 5, "a module Q model" includes the model tables of N6. Rules 2, 3, 4, 6 and 7 apply to N6 with no change, and no dependency is added. This line extends the list of lessons and reverses no rule.

## Context

Owner decision 16 names Java, Kotlin, Rust, Go and TypeScript as lab languages. [ADR-008](ADR-008-swift-for-ios-client-labs.md) adds Swift for mobile client labs. ADR-006 rule 3 keeps Python out "until a new owner decision" adds it.

On 2026-12-21 the owner wrote, verbatim: "add Python in AI lessons only". That request is the new owner decision that rule 3 waits for.

Module Q teaches financial crime detection ([ADR-012](ADR-012-financial-crime-detection-module.md)). Some of its lessons are about a model that is fitted to data. Three forces set the limits:

- **Teaching value.** The learner must see training, evaluation, threshold and drift code.
- **Determinism and size.** The simulation uses integers only, and each bundle has a limit of 150 KB gzipped. A float runtime breaks both rules.
- **Supply chain.** Each new ecosystem needs pins, scans and reviews.

A lesson is an AI lesson when its subject is a model fitted to data, or a language-model assistant. The data for the fit and the evaluation or maintenance of the model are also such subjects.

| Lesson               | Part with Python                                    |
| -------------------- | --------------------------------------------------- |
| Q6, Q7, Q8, Q11, Q12 | The full lesson                                     |
| Q5                   | The training set only                               |
| Q19                  | The evaluation of the matcher only                  |
| Q22                  | The evaluation and maintenance of the detector only |
| Q24                  | The evaluation of the media detector only           |
| All other Q lessons  | None                                                |

## Decision

1. **Python is a limited-role language.** Its id is `python`, with a note at `kb/languages/python.md` (P2-54). Its one use is model training and evaluation code in the AI lessons above and in their two labs (P4-71, P4-72).
2. **"The five lab languages" keeps its meaning.** It is still Java, Kotlin, Rust, Go and TypeScript, in the plan and in every task spec. Python gets no cell in a service-side, front-end, mobile, secure-coding or infrastructure lab. It has no serving code.
3. **No Python runs in the browser.** The in-browser runner (P4-12) does not load a Python interpreter. Python in the code viewer is read-only text.
4. **No Python runs in the site build, the simulation build or the lab builds of other languages.** The trainer and the Python labs run in their own CI job on an image pinned by digest (P0-88, P4-70).
5. **There is one trainer.** The reference trainer under `labs/` (P1-166) is the only code that fits a module Q model. There is no second tool for the fit in Rust or a different language. The Python labs call the trainer package. They are not a second trainer.
6. **Models go from Python to serving only as one integer table file** with a version and a hash. No pickle file, float model or Python object passes between them.
7. **The dependency set is the smallest set that works.** The proposal is `numpy` and `scikit-learn` for the fit, a test runner, a formatter and linter, and a type checker. There is no deep-learning framework, no notebook stack and no LLM client. A dependency issue adds each package. The issue records need, licence and maintenance health.
8. **C# stays excluded.** A new owner decision is necessary to add Python to a different lesson.

The planning scripts under `tools/plan-site` are standard-library tools of the repository, not course content. This decision does not change them.

## Options considered

| Option                                                | For                                                         | Against                                                                            | Verdict    |
| ----------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------- |
| Python for training and evaluation, one integer table | The code that the learner reads makes the table that serves | One more toolchain to pin and scan                                                 | **Chosen** |
| Rust trainer only                                     | No new toolchain                                            | Does not answer the owner's request. A Python copy on the page would make no table | Rejected   |
| Python as a sixth lab language                        | One rule for all languages                                  | Every "five lab languages" task grows. The request is for AI lessons only          | Rejected   |
| Python in the browser                                 | The learner can run the code on the page                    | The interpreter breaks the resource budget and adds a runtime to the sandbox       | Rejected   |
| A deep-learning framework                             | Closer to some production teams                             | A large dependency set for one small sequence network                              | Rejected   |

## Consequences

- Easier: the AI lessons show real training and evaluation code. A learner can run it in two labs.
- Harder: one more ecosystem to pin, scan and review (P0-88, P4-70). CI must reproduce the table hash on the pinned image.
- Fallback: hand-set tables. The stream is synthetic, and no accuracy claim depends on the fit.
- Follow-up: P0-87 (a lint rule that permits Python only in the listed lessons), P0-88, P1-166, P1-196, P1-201, P1-202, P1-216, P1-217, P1-230, P1-231, P2-54, P2-56 and P4-70 to P4-73.

## Compatibility

Nothing existing changes meaning. No id is renamed or reused. Lab paths gain one `<language>` value, `python`, for the two AI labs only. The gate, the categories, the naming rule and the count of 28 stay as ADR-006 sets them.

## Open points

- The exact Python version, the lock tool and the package set: P0-88, through a dependency issue.
- Whether the trainer reproduces its table hash across image updates: P1-166.
- "C# and Python are out of scope" in `docs/fit/technology-list.md`: P2-54 or the Solution Architect aligns the text.
