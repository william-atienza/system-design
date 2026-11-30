#!/usr/bin/env bash
# The one path classifier for CI and `make verify` (P0-39). Prints rust=, web=, docs=, plan=
# and lint= flags (true or false), one per line.
#
#   tools/ci/changed-paths.sh <base-sha>   classify `git diff --name-only <base>...HEAD`
#   tools/ci/changed-paths.sh --stdin      classify the paths read from standard input
#
# Fails closed: with no usable base (first push, new branch, all-zero SHA) every flag is true.
# Keep the rules below in step with docs/ci.md (Job map); tools/ci/changed-paths.test.sh checks them.
set -euo pipefail

all_true() { for f in rust web docs plan lint; do echo "$f=true"; done; }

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

match() { grep -qE "$1" <<<"$changed" && echo true || echo false; }

# A change to the build, CI or container setup runs every check.
always='^(Makefile$|\.github/workflows/|\.github/actions/|tools/ci/|\.devcontainer/|\.editorconfig$)'

# Rust jobs: crates, Cargo and Rust configs, and content (sdc reads it).
rust='^(crates/|Cargo\.(toml|lock)$|rust-toolchain\.toml$|rustfmt\.toml$|clippy\.toml$|deny\.toml$|lessons/|kb/|guides/)'

# Web job: fail closed. Prettier checks many file types (see prettier --support-info), so the
# web job runs for every changed path except those known to be outside Prettier and the
# TypeScript packages. Add to this skip list only file types Prettier does not format.
web_skip='^(crates/.*\.rs|LICENSE[^/]*|NOTICE|\.gitignore|\.gitattributes|\.vale\.ini|rust-toolchain\.toml|Cargo\.(toml|lock))$|\.(rs|toml|py|txt|ini|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|wasm|pdf|zip|gz)$'

# Docs job: Markdown anywhere, docs/, prose and link-check configs.
docs='\.md$|^(docs/|tools/plan-site/|\.vale\.ini$|styles/|lychee\.toml$)'

# Plan site checks.
plan='^(docs/plan/|tools/plan-site/)'

# Workflow and shell lint (actionlint, shellcheck).
lint='^\.github/(workflows|actions)/|\.sh$'

echo "rust=$(match "$rust|$always")"
web_any() { # true when some changed path is not on the web skip list, or always matches
  if grep -qE "$always|^tools/" <<<"$changed"; then echo true; return; fi
  if grep -vE "$web_skip" <<<"$changed" | grep -q .; then echo true; else echo false; fi
}
echo "web=$(web_any)"
echo "docs=$(match "$docs|$always")"
echo "plan=$(match "$plan|$always")"
echo "lint=$(match "$lint|$always")"
