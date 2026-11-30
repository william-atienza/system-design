#!/usr/bin/env bash
# Print rust=, web= and docs= flags for the paths changed since BASE (P0-39).
# With no usable base (first push, new branch), every flag is true.
set -euo pipefail
base="${1:-}"
if [[ -z "$base" || "$base" =~ ^0+$ ]] || ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  echo "rust=true"; echo "web=true"; echo "docs=true"; exit 0
fi
changed="$(git diff --name-only "$base"...HEAD)"
match() { grep -qE "$1" <<<"$changed" && echo true || echo false; }
always='^(Makefile|\.github/workflows/|tools/ci/|\.devcontainer/)'
echo "rust=$(match "^(crates/|Cargo\.(toml|lock)$|rust-toolchain\.toml$|rustfmt\.toml$|clippy\.toml$|deny\.toml$|lessons/|kb/|guides/)|$always")"
echo "web=$(match "^(packages/|package\.json$|pnpm-(lock|workspace)\.yaml$|tsconfig\.base\.json$|eslint\.config\.js$|\.prettier|\.npmrc$|\.nvmrc$|tools/stub\.mjs$)|$always")"
echo "docs=$(match "(\.md$|^docs/|^tools/plan-site/|^\.vale\.ini$|^styles/|^lychee\.toml$)|$always")"
