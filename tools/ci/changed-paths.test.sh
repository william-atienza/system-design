#!/usr/bin/env bash
# Table tests for tools/ci/changed-paths.sh (P0-39). Run: tools/ci/changed-paths.test.sh
# Each case: a changed path and the flags that must be true (all others must be false).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
classify="$here/changed-paths.sh"
fail=0

check() {
  local path="$1" want="$2" got
  got="$(printf '%s\n' "$path" | "$classify" --stdin | awk -F= '$2=="true"{print $1}' | paste -sd, -)"
  if [[ "$got" != "$want" ]]; then
    echo "FAIL $path: want [$want] got [$got]"
    fail=1
  else
    echo "ok   $path -> [$got]"
  fi
}

all=rust,web,docs,plan,lint

# Rust and content.
check crates/sim-core/src/lib.rs rust
check Cargo.lock rust
check clippy.toml rust
check lessons/001-intro/lesson.toml rust
check kb/patterns/outbox.md rust,web,docs
# Prettier-checked files outside packages/ (the gap found in review of P0-39).
check docs/ci.md web,docs
check README.md web,docs
check .github/labels.yml web
check .github/ISSUE_TEMPLATE/task.yml web
check .github/dependabot.yml web
check tools/labels/sync.sh web,lint
check tools/stub.mjs web
check packages/player/src/index.ts web
check pnpm-lock.yaml web
check .prettierignore web
# Plan site.
check docs/plan/tasks/tasks.json web,docs,plan
check docs/plan/site/index.html web,docs,plan
check tools/plan-site/build.py web,docs,plan
# Docs configs.
check .vale.ini docs
check styles/SDA/Compliant.yml web,docs
check lychee.toml docs
# Build, CI and container setup run everything.
check Makefile "$all"
check .editorconfig "$all"
check .github/workflows/ci.yml "$all"
check tools/ci/changed-paths.sh "$all"
check .devcontainer/Dockerfile "$all"
# A path no job checks.
check LICENSE ""

# Fail closed with no usable base.
if [[ "$("$classify" "" | grep -c '=true$')" != 5 ]]; then echo "FAIL empty base must set every flag"; fail=1; fi
if [[ "$("$classify" 0000000000000000000000000000000000000000 | grep -c '=true$')" != 5 ]]; then
  echo "FAIL all-zero base must set every flag"
  fail=1
fi

exit "$fail"
