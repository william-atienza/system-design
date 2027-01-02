#!/usr/bin/env bash
# The one path classifier for CI and `make verify` (P0-39). Prints rust=, web=, docs=, plan=,
# lint= and frames= flags (true or false), one per line.
#
#   tools/ci/changed-paths.sh <base-sha>   classify `git diff --name-only <base>...HEAD`
#   tools/ci/changed-paths.sh --stdin      classify the paths read from standard input
#
# Fails closed: with no usable base (first push, new branch, all-zero SHA) every flag is true.
# Keep the rules below in step with docs/ci.md (Job map); tools/ci/changed-paths.test.sh checks them.
set -euo pipefail

all_true() { for f in rust web docs plan lint frames; do echo "$f=true"; done; }

if [[ "${1:-}" == "--stdin" ]]; then
  changed="$(cat)"
else
  base="${1:-}"
  if [[ -z "$base" || "$base" =~ ^0+$ ]] || ! git cat-file -e "$base^{commit}" 2>/dev/null; then
    all_true
    exit 0
  fi
  changed="$(git diff --name-only "$base"...HEAD)"
fi

# grep exits 0 (match), 1 (no match) or 2+ (error, such as an invalid regex). An error is fatal,
# never "false", so a broken rule cannot silently skip a job.
match() {
  local rc=0
  grep -qE "$1" <<<"$changed" || rc=$?
  case $rc in 0) echo true ;; 1) echo false ;; *) echo "changed-paths.sh: grep failed on: $1" >&2; exit 2 ;; esac
}

# A change to the build, CI or container setup runs every check.
always='^(Makefile$|\.github/workflows/|\.github/actions/|tools/ci/|\.devcontainer/|\.editorconfig$)'

# Rust jobs: crates, Cargo and Rust configs, and content (sdc reads it).
rust='^(crates/|Cargo\.(toml|lock)$|rust-toolchain\.toml$|rustfmt\.toml$|clippy\.toml$|deny\.toml$|lessons/|kb/|guides/)'

# Web job: fail closed. Prettier checks many file types (see prettier --support-info), so the
# web job runs for every changed path except those known to be outside Prettier and the
# TypeScript packages. Add to this skip list only file types Prettier does not format.
web_skip='^(LICENSE[^/]*|NOTICE|\.gitignore|\.gitattributes|\.vale\.ini|rust-toolchain\.toml|Cargo\.(toml|lock))$|\.(rs|toml|py|txt|ini|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|wasm|pdf|zip|gz)$'

# Docs job: Markdown anywhere, docs/, prose and link-check configs.
docs='\.md$|^(docs/|tools/plan-site/|\.vale\.ini$|styles/|lychee\.toml$)'

# Plan site checks.
plan='^(docs/plan/|tools/plan-site/)'

# Workflow and shell lint (actionlint, shellcheck).
lint='^\.github/(workflows|actions)/|\.sh$'

# The lesson schema crate emits the JSON Schema the generated TypeScript types come from (P0-18),
# so a Rust-only change there still runs the web job (typecheck and the schema parity check).
# Cargo.lock too: a dependency bump can change what emit-schema prints.
# `sdc` and the lessons too: the site loader reads what `sdc build` writes, and the web job's
# lesson:check and site test build the toy lesson and load it (P0-82, #117).
web_always='^(tools/|crates/lesson-schema/|crates/sdc/|lessons/|Cargo\.lock$)'

# Each frame row plays (P0-41 slice 13): CI, the frame harness, a lock file, the Node version or the
# root package.json changed. When this is
# false, a row whose key passed on main does not play (docs/budgets.md, Which rows play).
frames='^(\.github/|tools/budget/|packages/site/e2e/perf/|packages/site/playwright\.perf\.config\.ts$|\.nvmrc$|package\.json$)|(^|/)(pnpm-lock\.yaml|Cargo\.lock)$'

web_any() { # true when some changed path is not on the web skip list, or always matches
  if [[ "$(match "$always|$web_always")" == true ]]; then echo true; return; fi
  local rest rc=0
  rest="$(grep -vE "$web_skip" <<<"$changed")" || rc=$?
  if [[ $rc -ge 2 ]]; then echo "changed-paths.sh: grep failed on the web skip list" >&2; exit 2; fi
  if [[ -n "${rest//[$'\n']/}" ]]; then echo true; else echo false; fi
}

# Build all six flags first, so a failure in any rule prints nothing (callers fail closed).
out="rust=$(match "$rust|$always")
web=$(web_any)
docs=$(match "$docs|$always")
plan=$(match "$plan|$always")
lint=$(match "$lint|$always")
frames=$(match "$frames|$always")"
if [[ "$(grep -cE '^(rust|web|docs|plan|lint|frames)=(true|false)$' <<<"$out")" != 6 ]]; then
  echo "changed-paths.sh: malformed flags" >&2
  exit 2
fi
echo "$out"
