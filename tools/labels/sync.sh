#!/usr/bin/env bash
# Sync labels from .github/labels.yml and the nine milestones to the GitHub repository (P0-03).
# Idempotent: creates missing items, updates changed ones, never deletes anything.
# Usage: tools/labels/sync.sh [--dry-run] [--print] [owner/repo]
# --print lists the parsed labels (name, color, description) and exits, for tests.
# Needs: gh (authenticated), uses REST endpoints only.
set -euo pipefail

dry_run=0
print_only=0
if [[ "${1:-}" == "--dry-run" ]]; then dry_run=1; shift; fi
if [[ "${1:-}" == "--print" ]]; then print_only=1; shift; fi
root="$(git rev-parse --show-toplevel)"
labels_file="$root/.github/labels.yml"
milestones=(M0 M1 M2 M3a M3b M3c M4 M5 M6)

# unquote VALUE: strip one surrounding pair of single or double quotes; un-double YAML '' escapes.
unquote() {
  local v="$1"
  if [[ "$v" == \'*\' && ${#v} -ge 2 ]]; then v="${v:1:${#v}-2}"; v="${v//\'\'/\'}"
  elif [[ "$v" == \"*\" && ${#v} -ge 2 ]]; then v="${v:1:${#v}-2}"
  fi
  printf '%s' "$v"
}

if [[ $print_only -eq 0 ]]; then
  repo="${1:-$(gh repo view --json nameWithOwner -q .nameWithOwner 2>/dev/null || true)}"
  if [[ -z "$repo" ]]; then echo "usage: $0 [--dry-run|--print] owner/repo" >&2; exit 2; fi
  existing="$(gh api --paginate "repos/$repo/labels?per_page=100" --jq '.[] | [.name, .color, (.description // "")] | @tsv')"
fi

changes=0
act() { # act <verb> <args...>
  changes=$((changes + 1))
  if [[ $dry_run -eq 1 ]]; then echo "would $*"; else echo "$*"; fi
}

name="" color=""
while IFS= read -r line; do
  case "$line" in
    "- name: "*) name="$(unquote "${line#- name: }")" ;;
    "  color: "*) color="$(unquote "${line#  color: }")" ;;
    "  description: "*)
      desc="$(unquote "${line#  description: }")"
      if [[ $print_only -eq 1 ]]; then printf '%s\t%s\t%s\n' "$name" "$color" "$desc"; continue; fi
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

if [[ $print_only -eq 1 ]]; then exit 0; fi

have_ms="$(gh api --paginate "repos/$repo/milestones?state=all&per_page=100" --jq '.[].title')"
for m in "${milestones[@]}"; do
  if ! grep -qx "$m" <<<"$have_ms"; then
    act create milestone "$m"
    if [[ $dry_run -eq 0 ]]; then gh api -X POST "repos/$repo/milestones" -f title="$m" -f description="Milestone $m of the System-Design Animator plan" >/dev/null; fi
  fi
done

echo "$changes change(s)$([[ $dry_run -eq 1 ]] && echo ' planned (dry run)')"
