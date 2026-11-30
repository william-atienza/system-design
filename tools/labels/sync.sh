#!/usr/bin/env bash
# Sync labels from .github/labels.yml and the nine milestones to the GitHub repository (P0-03).
# Idempotent: creates missing items, updates changed ones, never deletes anything.
# Usage: tools/labels/sync.sh [--dry-run] [owner/repo]
# Needs: gh (authenticated), uses REST endpoints only.
set -euo pipefail

dry_run=0
if [[ "${1:-}" == "--dry-run" ]]; then dry_run=1; shift; fi
repo="${1:-$(gh repo view --json nameWithOwner -q .nameWithOwner 2>/dev/null || true)}"
if [[ -z "$repo" ]]; then echo "usage: $0 [--dry-run] owner/repo" >&2; exit 2; fi
root="$(git rev-parse --show-toplevel)"
labels_file="$root/.github/labels.yml"
milestones=(M0 M1 M2 M3a M3b M3c M4 M5 M6)

existing="$(gh api "repos/$repo/labels?per_page=100&page=1" --jq '.[] | [.name, .color, (.description // "")] | @tsv'
  for page in 2 3 4 5; do gh api "repos/$repo/labels?per_page=100&page=$page" --jq '.[] | [.name, .color, (.description // "")] | @tsv'; done)"

changes=0
act() { # act <verb> <args...>
  changes=$((changes + 1))
  if [[ $dry_run -eq 1 ]]; then echo "would $*"; else echo "$*"; fi
}

name="" color=""
while IFS= read -r line; do
  case "$line" in
    "- name: "*) name="${line#- name: }"; name="${name//\"/}" ;;
    "  color: "*) color="${line#  color: }"; color="${color//\"/}" ;;
    "  description: "*)
      desc="${line#  description: }"; desc="${desc//\"/}"
      current="$(awk -F'\t' -v n="$name" '$1 == n { print $2 "\t" $3 }' <<<"$existing")"
      if [[ -z "$current" ]]; then
        act create label "$name"
        if [[ $dry_run -eq 0 ]]; then gh api -X POST "repos/$repo/labels" -f name="$name" -f color="$color" -f description="$desc" >/dev/null; fi
      elif [[ "$current" != "$color"$'\t'"$desc" ]]; then
        act update label "$name"
        if [[ $dry_run -eq 0 ]]; then gh api -X PATCH "repos/$repo/labels/$(jq -rn --arg n "$name" '$n|@uri')" -f color="$color" -f description="$desc" >/dev/null; fi
      fi ;;
  esac
done <"$labels_file"

have_ms="$(gh api "repos/$repo/milestones?state=all&per_page=100" --jq '.[].title')"
for m in "${milestones[@]}"; do
  if ! grep -qx "$m" <<<"$have_ms"; then
    act create milestone "$m"
    if [[ $dry_run -eq 0 ]]; then gh api -X POST "repos/$repo/milestones" -f title="$m" -f description="Milestone $m of the System-Design Animator plan" >/dev/null; fi
  fi
done

echo "$changes change(s)$([[ $dry_run -eq 1 ]] && echo ' planned (dry run)')"
