#!/usr/bin/env bash
# Apply .github/settings/ to a repository and verify the result (P0-48, docs/security/repo-settings.md).
# Usage: GH_TOKEN=<App installation token> apply-settings.sh [--dry-run] OWNER/REPO
# Run only by .github/workflows/apply-settings.yml from `main`. Prints a Markdown report (the
# evidence the Maintainer agent posts) on stdout and exits 1 if anything does not match.
# --dry-run makes no change: it reads every live value and reports what applying would change
# (the drift check, and the preview before the first apply).
set -euo pipefail
dry=""
if [[ "${1:-}" == --dry-run ]]; then dry=1; shift; fi
[[ $# -eq 1 ]] || { echo "usage: $0 [--dry-run] OWNER/REPO" >&2; exit 2; }
repo="$1"
write() { [[ -n "$dry" ]] || gh api "$@" >/dev/null; } # every change goes through here
ok="applied and matches"; bad="**does not match** after applying"
if [[ -n "$dry" ]]; then ok="matches (dry run, nothing changed)"; bad="**would change** (dry run, nothing changed)"; echo "_Dry run: no setting was changed._"; echo; fi
dir=.github/settings
status=0
# jq: is every key and value of $want present in $have? Arrays must match element by element.
# shellcheck disable=SC2016 # jq program, not shell
subset='def subset($want; $have):
  if ($want | type) == "object" then ($have | type) == "object" and all($want | keys[]; . as $k | subset($want[$k]; $have[$k]))
  elif ($want | type) == "array" then ($have | type) == "array" and ($want | length) == ($have | length)
    and all(range(0; $want | length); . as $i | subset($want[$i]; $have[$i]))
  else $want == $have end;
def norm: if type == "object" and has("rules") then .rules |= (sort_by(.type) | map(
    if .type == "required_status_checks" then .parameters.required_status_checks |= sort_by(.context) else . end))
  else . end;'

echo "## Repository settings"
write -X PATCH "repos/$repo" --input "$dir/repository.json"
live="$(gh api "repos/$repo")"
if jq -e -n --argjson want "$(cat "$dir/repository.json")" --argjson have "$live" "$subset subset(\$want; \$have)" >/dev/null; then
  echo "- \`repository.json\`: $ok"
else
  echo "- \`repository.json\`: $bad"; status=1
fi

echo "## Private vulnerability reporting"
write -X PUT "repos/$repo/private-vulnerability-reporting"
if [[ "$(gh api "repos/$repo/private-vulnerability-reporting" --jq .enabled)" == true ]]; then
  echo "- enabled"
else
  echo "- **not enabled**$([[ -n "$dry" ]] && echo ' (dry run, nothing changed)')"; status=1
fi

echo "## Actions"
actions="$dir/actions.json"
for part in fork_pr_contributor_approval:fork-pr-contributor-approval workflow:workflow; do
  key="${part%%:*}" path="repos/$repo/actions/permissions/${part#*:}"
  [[ -n "$dry" ]] || jq ".$key" "$actions" | gh api -X PUT "$path" --input - >/dev/null
  if jq -e -n --argjson want "$(jq ".$key" "$actions")" --argjson have "$(gh api "$path")" "$subset subset(\$want; \$have)" >/dev/null; then
    echo "- \`$key\`: $ok"
  else
    echo "- \`$key\`: $bad"; status=1
  fi
done

echo "## Rulesets"
existing="$(gh api "repos/$repo/rulesets?includes_parents=false&per_page=100")"
names=()
for file in "$dir"/rulesets/*.json; do
  name="$(jq -r .name "$file")"
  names+=("$name")
  id="$(jq -r --arg n "$name" '.[] | select(.name == $n) | .id' <<<"$existing" | head -1)"
  if [[ -n "$id" ]]; then
    write -X PUT "repos/$repo/rulesets/$id" --input "$file"
  elif [[ -n "$dry" ]]; then
    echo "- \`$name\`: **would be created** from \`${file#./}\` (dry run, nothing changed)"; status=1; continue
  else
    id="$(gh api -X POST "repos/$repo/rulesets" --input "$file" --jq .id)"
  fi
  live="$(gh api "repos/$repo/rulesets/$id")"
  if jq -e -n --argjson want "$(cat "$file")" --argjson have "$live" "$subset (\$want | norm) as \$w | (\$have | norm) as \$h | subset(\$w; \$h)" >/dev/null; then
    echo "- \`$name\` (id $id): $ok \`${file#./}\`"
  else
    echo "- \`$name\` (id $id): $bad \`${file#./}\`"; status=1
    echo; echo '```diff'
    diff <(jq -S "$subset norm" "$file") <(jq -S --argjson want "$(cat "$file")" \
      "$subset norm | with_entries(select(.key as \$k | \$want | has(\$k)))" <<<"$live") || true
    echo '```'
  fi
done
# Rulesets on the repository that no file declares are reported, not deleted: removing one is a
# reviewed change to this script's input, never a side effect.
while IFS= read -r extra; do
  [[ -n "$extra" ]] && { echo "- \`$extra\`: on the repository but not in \`$dir/rulesets/\`; remove it by hand after review"; status=1; }
done < <(jq -r '.[] | select(.source_type == "Repository") | .name' <<<"$existing" \
  | grep -vxF -f <(printf '%s\n' "${names[@]}") || true)

if [[ $status -eq 0 ]]; then echo; if [[ -n "$dry" ]]; then echo "No drift: every live setting matches the files."; else echo "All settings applied and verified."; fi; fi
exit "$status"
