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

all=rust,web,docs,plan,lint,frames

# Rust and content.
check crates/sim-core/src/lib.rs rust
check crates/lesson-schema/src/lib.rs rust,web
check crates/lesson-schema/tests/valid/design-full.toml rust,web
check Cargo.lock rust,web,frames
check clippy.toml rust
check lessons/001-intro/lesson.toml rust,web
check crates/sdc/src/build/emit.rs rust,web
check kb/patterns/outbox.md rust,web,docs
# Prettier-checked files outside packages/ (the gap found in review of P0-39).
check docs/ci.md web,docs
check README.md web,docs
check .github/labels.yml web,frames
check packages/site/src/App.jsx web
check styles/site.scss web,docs
check docs/guide.mdx web,docs
check .github/CODEOWNERS web,frames
check .github/ISSUE_TEMPLATE/task.yml web,frames
check .github/dependabot.yml web,frames
check tools/labels/sync.sh web,lint
check tools/stub.mjs web
check packages/player/src/index.ts web
check pnpm-lock.yaml web,frames
check .prettierignore web
# The frame harness makes each frame row play. A lesson and the player do not: their rows get new keys.
check tools/budget/frame-baseline.json web,frames
check packages/site/e2e/perf/support.ts web,frames
check packages/site/playwright.perf.config.ts web,frames
# The Node version and the root package.json set how the harness starts. Only the root file counts.
check .nvmrc web,frames
check package.json web,frames
check packages/site/package.json web
check packages/site/e2e/a11y/axe.spec.ts web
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
check NOTICE ""
check docs/diagram.png docs

# Fail closed with no usable base.
if [[ "$("$classify" "" | grep -c '=true$')" != 6 ]]; then echo "FAIL empty base must set every flag"; fail=1; fi
if [[ "$("$classify" 0000000000000000000000000000000000000000 | grep -c '=true$')" != 6 ]]; then
  echo "FAIL all-zero base must set every flag"
  fail=1
fi

# Every file type Prettier formats must set web (fail closed). Needs node and the installed prettier.
if command -v node >/dev/null 2>&1 && [[ -d "$here/../../node_modules/prettier" ]]; then
  list="$(cd "$here/../.." && node -e "import('prettier').then(async (p) => { const i = await p.getSupportInfo(); for (const l of i.languages) { for (const e of l.extensions ?? []) console.log('x/f' + e); for (const f of l.filenames ?? []) console.log('x/' + f); } })")"
  missed=0
  while IFS= read -r path; do
    flags="$(printf '%s\n' "$path" | "$classify" --stdin)"
    if [[ "$flags" != *"web=true"* ]]; then
      echo "FAIL Prettier formats $path but web is false"
      missed=1
    fi
  done <<<"$list"
  if [[ $missed -eq 0 ]]; then echo "ok   every Prettier file type ($(wc -l <<<"$list") paths) sets web"; else fail=1; fi
elif [[ "${REQUIRE_PRETTIER_CHECK:-0}" == 1 ]]; then
  echo "FAIL Prettier support-info check cannot run (node or node_modules missing)"
  fail=1
else
  echo "skip Prettier support-info check (node_modules not installed)"
fi

# A broken rule fails the classifier with no output (callers then fail closed).
broken="$(mktemp)"
trap 'rm -f -- "$broken"' EXIT
sed "s/^rust='\\^(crates/rust='^((crates/" "$classify" > "$broken"
if out="$(printf 'crates/a.rs\n' | bash "$broken" --stdin 2>/dev/null)"; then
  echo "FAIL an invalid regex must make the classifier fail (got: $out)"
  fail=1
elif [[ -n "$out" ]]; then
  echo "FAIL a failing classifier must print no flags (got: $out)"
  fail=1
else
  echo "ok   invalid regex fails with no output"
fi

exit "$fail"
