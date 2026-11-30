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

# Web job: the packages and their configs, everything under tools/, and every file type
# Prettier checks, wherever it lives (so `pnpm format:check` sees every formatted change).
web='^(packages/|package\.json$|pnpm-(lock|workspace)\.yaml$|tsconfig[^/]*\.json$|eslint\.config\.js$|\.prettier|\.npmrc$|\.nvmrc$|tools/)|\.(md|json|jsonc|ya?ml|js|mjs|cjs|ts|mts|cts|tsx|css|svelte|html)$'

# Docs job: Markdown anywhere, docs/, prose and link-check configs.
docs='\.md$|^(docs/|tools/plan-site/|\.vale\.ini$|styles/|lychee\.toml$)'

# Plan site checks.
plan='^(docs/plan/|tools/plan-site/)'

# Workflow and shell lint (actionlint, shellcheck).
lint='^\.github/(workflows|actions)/|\.sh$'

echo "rust=$(match "$rust|$always")"
echo "web=$(match "$web|$always")"
echo "docs=$(match "$docs|$always")"
echo "plan=$(match "$plan|$always")"
echo "lint=$(match "$lint|$always")"
