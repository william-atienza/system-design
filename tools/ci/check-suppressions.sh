#!/usr/bin/env bash
# Lint suppressions need an inline reason and are counted (P0-50).
#   Rust:   #[allow(...)] / #[expect(...)] must carry `reason = "..."` (also enforced by
#           clippy::allow_attributes_without_reason; this check covers multi-line attributes
#           in files Clippy does not build, such as examples behind features).
#   ESLint: every eslint-disable comment must end with ` -- <reason>`.
# Prints a Markdown table of counts; appends it to $GITHUB_STEP_SUMMARY when set.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
status=0

rust_all="$(git grep -nE '^[[:space:]]*#!?\[(allow|expect)\(' -- '*.rs' || true)"
while IFS= read -r hit; do
  [[ -z "$hit" ]] && continue
  echo "Rust suppression without reason: $hit"
  status=1
done < <(grep -vE 'reason[[:space:]]*=' <<<"$rust_all" || true)

eslint_all="$(git grep -nE 'eslint-disable' -- '*.ts' '*.tsx' '*.js' '*.mjs' '*.svelte' ':!eslint.config.js' || true)"
while IFS= read -r hit; do
  [[ -z "$hit" ]] && continue
  echo "ESLint suppression without ' -- reason': $hit"
  status=1
done < <(grep -vE 'eslint-disable[^*]* -- [^ ]' <<<"$eslint_all" || true)

count() { if [[ -z "$1" ]]; then echo 0; else wc -l <<<"$1" | tr -d ' '; fi; }
# shellcheck disable=SC2016 # the backticks are Markdown, not command substitution
table="$(printf '| suppression | count |\n|---|---|\n| Rust `#[allow]` / `#[expect]` | %s |\n| ESLint disable comments | %s |\n' \
  "$(count "$rust_all")" "$(count "$eslint_all")")"
echo "$table"
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  printf '### Lint suppressions\n\n%s\n' "$table" >> "$GITHUB_STEP_SUMMARY"
fi
exit "$status"
