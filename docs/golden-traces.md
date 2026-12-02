# Golden traces

Owner: P0-42 (QA and QE Lead). Contract: [trace contract](trace-contract.md), [ADR-002](adr/ADR-002-trace-contract-and-wasm-abi.md).

A golden trace is the exact compact JSON that the engine produces for one authored scenario: one model, one fault set, one seed. It is committed under `lessons/<lesson>/golden/`, and CI fails when the engine no longer produces those exact bytes. The goldens are what the home page and the player show, so a change to one is a change to what a reader sees. Nothing accepts a change by itself: a person proposes it, and reviewers approve it.

## Where goldens live

For each scenario `<id>` in `lesson.toml`, the folder `lessons/<lesson>/golden/` holds two files:

| File             | What it is                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| `<id>.snap.json` | The trace itself, byte for byte as `sdc build` writes it. Open it, play it, diff it like any JSON file. |
| `<id>.snap`      | A four-line header that `insta` keeps next to a binary snapshot. Never edit it by hand.                 |

The toy lesson (`lessons/toy-request-response/golden/`) has `happy-path`, `naive-reply-lost` and `fixed-reply-lost`. The last one is the home page flow: 120.00 EUR, the reply lost, one retry, charged once.

The schema version is part of every golden (`schema_version` is the first field). Money is a minor-unit string plus a currency code; a test fails on a numeric amount.

## What is checked

`crates/sdc/tests/golden.rs` runs the real `sdc build` on the repository, then compares every scenario trace with its committed golden, comparing bytes and not parsed values, so a reordered key or event is a change. It also fails when:

- a scenario has no golden, or a golden has no scenario (a stale file);
- a pending `.snap.new` file exists;
- a golden has no `schema_version`, or an amount that is a number.

CI runs `make golden`, which is `cargo insta test --workspace --check` plus the byte-identity script below. `--check` never writes or accepts a snapshot.

## Proposing an intended change

1. Change the model, the lesson or the engine.
2. Run `cargo insta test --workspace` (without `--check`). It writes `*.snap.new` files and prints where the first difference is.
3. Read the difference. If it is not what you meant, fix the code. If it is, run `cargo insta review` (or `cargo insta accept`) and commit the changed goldens in the same pull request as the code that caused them.
4. In the pull request body, fill in the **Golden changes** section: what changed in behaviour, and why the new trace is right. "Updated snapshots" is not a reason.
5. Apply the label `golden-change`. Request the gates below.

CI step `tools/ci/check-golden-reason.sh` fails a pull request that adds, changes or removes anything under `lessons/*/golden/` when the body has no **Golden changes** section with real text. The rule is at least 20 characters of real text. HTML comments and fenced code blocks anywhere in the body are ignored, because a reviewer does not see them, so a reason or a heading inside one does not count. Placeholders such as "None" or "N/A" fail because they are too short or listed as empty, not because of their wording alone. Editing a pull request body does not re-run CI: after you fix the reason, push a new commit (an empty one is enough) so the check runs again.

### Gates

| Change                                   | Gates                                                                             |
| ---------------------------------------- | --------------------------------------------------------------------------------- |
| Any golden                               | QA gate checks that the reason matches the diff (a holder other than the author). |
| A golden of a shipped lesson             | Also the architecture gate and the subject-matter expert gate for that lesson.    |
| A change of `schema_version` in a golden | The trace contract rules apply: see [versioning](trace-contract.md) and ADR-002.  |

Additive change raises the minor version and leaves old goldens valid. A breaking change needs a migration in `sdc` that rewrites every golden, and an ADR-002 update, in the same pull request.

## Refactors: byte-identical goldens

A refactor, a rename or a dependency bump must leave every golden byte for byte the same.

```sh
tools/ci/golden-digest.sh --save before.digest   # before the change
# ... refactor ...
tools/ci/golden-digest.sh --check before.digest  # after: exits 1 and shows a diff if any golden moved
```

The script prints one `sha256` line per file under `lessons/*/golden/` and a final digest of the list. It hashes the working tree, so an uncommitted edit shows up too. `make golden` runs it around the snapshot check. If a refactor needs a golden to change, it is not a refactor: follow the steps above.

## Tools

`insta` 1.49.0 is a dev-dependency of `sdc` (dependency issue #135). `cargo-insta` 1.49.0 is in the dev container, and CI installs the same version. Run `cargo install --locked --version =1.49.0 cargo-insta` if you work outside the container.
