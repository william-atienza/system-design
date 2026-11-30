#!/usr/bin/env bash
# A pull request that adds a package to Cargo.lock or pnpm-lock.yaml must link a
# dependency issue in its body ("Dependency issue: #123"). Updates of existing packages pass (P0-49).
set -euo pipefail
base="$1"
added="$(git diff "$base"...HEAD -- Cargo.lock pnpm-lock.yaml | grep -E '^\+(name = "|  /?@?[a-z0-9@/._-]+@[0-9])' | grep -vE '^\+\+\+' || true)"
removed_names="$(git diff "$base"...HEAD -- Cargo.lock | grep -E '^-name = "' | sed 's/^-//' || true)"
new=""
while IFS= read -r line; do
  [[ -z "$line" ]] && continue
  name="${line#+}"
  if ! grep -qxF "$name" <<<"$removed_names"; then new+="$name"$'\n'; fi
done <<<"$added"
if [[ -z "${new//$'\n'/}" ]]; then echo "no new packages"; exit 0; fi
echo "new packages:"; printf '%s' "$new"
if grep -qiE 'Dependency issue:\s*#[0-9]+' <<<"${PR_BODY:-}"; then
  echo "dependency issue linked"; exit 0
fi
echo "::error::New dependencies need a dependency issue. Add 'Dependency issue: #<n>' to the pull request body."
exit 1
