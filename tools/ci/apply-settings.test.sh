#!/usr/bin/env bash
# Tests for apply-settings.sh against a stub `gh` (no network). The key case: --dry-run sends no
# write request at all, and reports drift instead of fixing it.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin"
# The stub logs every call. GETs answer with the files' own values (so the live state matches),
# except that the rulesets list is empty, so each ruleset is "missing" until created.
cat > "$tmp/bin/gh" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$GH_LOG"
[[ "$1" == api ]] || exit 1; shift
method=GET; path=""; jqf=""
while [[ $# -gt 0 ]]; do
  case "$1" in -X) method="$2"; shift 2;; --input) if [[ "$2" == - ]]; then cat >/dev/null; fi; shift 2;; --jq) jqf="$2"; shift 2;; *) path="$1"; shift;; esac
done
d=.github/settings
out() { if [[ -n "$jqf" ]]; then jq -r "$jqf"; else cat; fi; }
case "$method $path" in
  "GET repos/o/r") out < "$d/repository.json";;
  "GET repos/o/r/private-vulnerability-reporting") echo '{"enabled":true}' | out;;
  "GET repos/o/r/actions/permissions/fork-pr-contributor-approval") jq .fork_pr_contributor_approval "$d/actions.json";;
  "GET repos/o/r/actions/permissions/workflow") jq .workflow "$d/actions.json";;
  "GET repos/o/r/rulesets?"*) echo '[]';;
  "POST repos/o/r/rulesets") echo '{"id":7}' | out;;
  "GET repos/o/r/rulesets/7") cat "$d/rulesets/main.json";;
  *) echo '{}';;
esac
STUB
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" GH_LOG="$tmp/log"
cd "$root"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; fails=1; fi; }

: > "$GH_LOG"
if "$here/apply-settings.sh" --dry-run o/r > "$tmp/report"; then rc=0; else rc=$?; fi
check "a dry run with missing rulesets reports drift (exit 1)" "$rc" 1
check "a dry run sends no write request" "$(grep -cE -- '-X (PATCH|PUT|POST|DELETE)' "$GH_LOG" || true)" 0
check "a dry run says each missing ruleset would be created" "$(grep -c 'would be created' "$tmp/report")" "$(find .github/settings/rulesets -name '*.json' | wc -l | tr -d ' ')"

: > "$GH_LOG"
"$here/apply-settings.sh" o/r > "$tmp/report" || true
check "an apply sends the repository PATCH" "$(grep -c -- '-X PATCH repos/o/r ' "$GH_LOG")" 1
check "an apply creates the missing rulesets" "$(grep -c -- '-X POST repos/o/r/rulesets' "$GH_LOG")" "$(find .github/settings/rulesets -name '*.json' | wc -l | tr -d ' ')"
if "$here/apply-settings.sh" o/r extra >/dev/null 2>&1; then check "extra arguments are refused" pass fail; else check "extra arguments are refused" fail fail; fi
exit "$fails"
