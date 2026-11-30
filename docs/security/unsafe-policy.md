# The `unsafe` policy and static analysis

Owner: Application Security Engineer (agent). Task: P0-50. Standard: `docs/standards.md` (Rust, TypeScript, Workflows and shell).

## Rule

`unsafe` Rust is forbidden everywhere except in files listed in `tools/ci/unsafe-allowlist.txt`. Today one file is listed: `crates/sim-wasm/src/abi.rs`, the raw pointer-and-length ABI that ADR-002 (rule 5) needs between JavaScript and WebAssembly. It does not exist yet; P0-16 creates it, and the entry reserves it.

## How it is enforced

| Layer                                           | What it does                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace lints (`Cargo.toml`)                  | `unsafe_code = "forbid"` for every crate that inherits them. `forbid` cannot be relaxed by an inner `#[allow]`.                                                                                                                                                                                                                                                                          |
| `sim-wasm` lints (`crates/sim-wasm/Cargo.toml`) | A copy of the workspace lints with `unsafe_code = "deny"` and `undocumented_unsafe_blocks = "deny"`. `deny` lets the one allow-listed module opt in with `#[allow(unsafe_code, reason = "...")]`.                                                                                                                                                                                        |
| Crate roots                                     | Every crate root has `#![forbid(unsafe_code)]`; an allow-listed crate has `#![deny(unsafe_code)]`.                                                                                                                                                                                                                                                                                       |
| `tools/ci/check-unsafe.sh`                      | Fails on (1) any `unsafe` block, fn, impl, trait or extern outside an allow-listed file; (2) a crate root without the right attribute; (3) an `unsafe` block in an allow-listed file without a `// SAFETY:` comment on the line above; (4) an allow-listed crate whose `[lints]` copy drifts from `[workspace.lints]` in anything except `unsafe_code` and `undocumented_unsafe_blocks`. |
| Where it runs                                   | `make rust` locally, the `rust` job of `ci.yml`, and the `unsafe-policy` job of `static-analysis.yml`.                                                                                                                                                                                                                                                                                   |

## Adding a file to the allow-list

1. Open a `needs:security` issue saying why safe Rust cannot do the job, and what invariants the `unsafe` code relies on.
2. Add one line to `tools/ci/unsafe-allowlist.txt`: `<path> | <reviewer persona> | <reason>`.
3. Keep the `unsafe` code in that one module, behind a safe API. Each block has a `// SAFETY:` comment that states the invariant and why it holds.
4. The pull request needs the Application Security Engineer agent's approval as a second key, and a fuzz or property test of the safe API (P0-56).

Removing a line needs no review.

## Lint suppressions

A suppression is allowed only with an inline reason, and every suppression is counted in the `static-analysis` job summary.

- Rust: `#[allow(lint, reason = "...")]` or `#[expect(lint, reason = "...")]`. Clippy's `allow_attributes_without_reason` (deny) and `tools/ci/check-suppressions.sh` both enforce it.
- TypeScript: `// eslint-disable-next-line rule -- reason`. `tools/ci/check-suppressions.sh` fails a disable comment without ` -- reason`.

## Money rules in code

- Rust: `float_arithmetic`, `float_cmp`, `lossy_float_literal`, `cast_precision_loss`, `arithmetic_side_effects`, `unwrap_used`, `expect_used`, `panic` and `indexing_slicing` are denied in library code and allowed in tests (`clippy.toml`).
- TypeScript: an amount is a `MinorUnits` branded string from `packages/player/src/money.ts`. ESLint (`no-restricted-syntax` in `eslint.config.js`) rejects `+ - * / %`, compound assignment and `++`/`--` on any identifier or property whose name contains `amount`, `minor` or `balance`, and rejects a `number` type annotation on such a name.

## Static analysis

`.github/workflows/static-analysis.yml` runs CodeQL (`security-extended` queries, `build-mode: none`) for Rust, JavaScript and TypeScript, and GitHub Actions workflows, on every pull request, on `main` and weekly. Only the CodeQL job has `security-events: write`, to upload results; every other job is read-only. Error-level alerts fail the job. actionlint and shellcheck run in the `ci-lint` job of `ci.yml`.

If CodeQL cannot analyse Rust at the pinned version, raise `needs:security`; Semgrep is the named fallback (P0-50 open question).

## Negative tests (recorded for P0-50)

| Change on a branch                                                         | Result                                                                                                 |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `unsafe {}` in `sim-core`                                                  | `check-unsafe.sh` fails ("unsafe outside the allow-list"); the compiler fails on `forbid(unsafe_code)` |
| `el.innerHTML = x` in the player                                           | ESLint fails (`no-restricted-properties`)                                                              |
| `amount + 1`, `total += row.minorUnits * 2`, `balance++`, `amount: number` | ESLint fails (money rules, 8 findings in the test file)                                                |
| `let x = 0.1_f64 + amount` in `sim-models`                                 | Clippy fails (`float_arithmetic`)                                                                      |
| `float_cmp = "warn"` in the `sim-wasm` lint copy                           | `check-unsafe.sh` fails (lint copy drift)                                                              |
| `// eslint-disable-next-line no-console` with no reason                    | `check-suppressions.sh` fails                                                                          |
