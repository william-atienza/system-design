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
# It also logs every write to $GH_LOG.writes, where a write is an explicit -X other than GET, or an
# implicit POST: `gh api` sends a POST when given -f, -F or --input and no -X. Counting only
# `-X` would miss that. STUB_NO_BYPASS=1 makes a ruleset response omit bypass_actors, as GitHub
# does for a token that may not see them.
cat > "$tmp/bin/gh" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$GH_LOG"
[[ "$1" == api ]] || exit 1; shift
method=""; path=""; jqf=""; body=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -X) method="$2"; shift 2;;
    -X?*) method="${1#-X}"; shift;;
    --method) method="$2"; shift 2;;
    --method=*) method="${1#--method=}"; shift;;
    --input) body=1; if [[ "$2" == - ]]; then cat >/dev/null; fi; shift 2;;
    --input=*) body=1; if [[ "$1" == --input=- ]]; then cat >/dev/null; fi; shift;;
    -f|-F|--field|--raw-field) body=1; shift 2;;
    --field=*|--raw-field=*|-f?*|-F?*) body=1; shift;;
    --jq) jqf="$2"; shift 2;;
    --jq=*) jqf="${1#--jq=}"; shift;;
    # Fail closed: a flag the stub does not model (for example a combined -iXPOST) is counted as
    # a write, so a new call form can't slip past the dry-run check unnoticed.
    -*) echo "UNKNOWN-FLAG $1" >> "$GH_LOG.writes"; exit 2;;
    *) path="$1"; shift;;
  esac
done
# gh sends a POST when given a body and no explicit method; an explicit method always wins
# (an explicit -X GET with -f sends the fields as query parameters).
if [[ -z "$method" ]]; then if [[ -n "$body" ]]; then method=POST; else method=GET; fi; fi
[[ "$method" == GET ]] || echo "$method $path" >> "$GH_LOG.writes"
d=.github/settings
out() { if [[ -n "$jqf" ]]; then jq -r "$jqf"; else cat; fi; }
case "$method $path" in
  "GET repos/o/r") out < "$d/repository.json";;
  "GET repos/o/r/private-vulnerability-reporting") echo '{"enabled":true}' | out;;
  "GET repos/o/r/actions/permissions/fork-pr-contributor-approval") jq .fork_pr_contributor_approval "$d/actions.json";;
  "GET repos/o/r/actions/permissions/workflow") jq .workflow "$d/actions.json";;
  "GET repos/o/r/rulesets?"*) # STUB_EXISTING=1: every ruleset file is live, with id = its index
    if [[ -n "${STUB_EXISTING:-}" ]]; then
      n=0; for f in "$d"/rulesets/*.json; do n=$((n + 1)); jq --argjson id "$n" '{id: $id, name, source_type: "Repository"}' "$f"; done | jq -s .
    else echo '[]'; fi;;
  "POST repos/o/r/rulesets") echo '{"id":7}' | out;;
  "GET repos/o/r/rulesets/7") cat "$d/rulesets/main.json" | { if [[ -n "${STUB_NO_BYPASS:-}" ]]; then jq 'del(.bypass_actors)'; else cat; fi; };;
  "GET repos/o/r/rulesets/"*) n=0; for f in "$d"/rulesets/*.json; do n=$((n + 1)); if [[ "repos/o/r/rulesets/$n" == "$path" ]]; then if [[ -n "${STUB_NO_BYPASS:-}" ]]; then jq 'del(.bypass_actors)' "$f"; else cat "$f"; fi; fi; done;;
  *) echo '{}';;
esac
STUB
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" GH_LOG="$tmp/log"
cd "$root"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; fails=1; fi; }

: > "$GH_LOG"; : > "$GH_LOG.writes"
if "$here/apply-settings.sh" --dry-run o/r > "$tmp/report"; then rc=0; else rc=$?; fi
check "a dry run with missing rulesets reports drift (exit 1)" "$rc" 1
check "a dry run sends no write request" "$(grep -cE -- '-X (PATCH|PUT|POST|DELETE)' "$GH_LOG" || true)" 0
check "a dry run sends no write request, implicit POSTs included" "$(wc -l < "$GH_LOG.writes" | tr -d " ")" 0
check "a dry run says each missing ruleset would be created" "$(grep -c 'would be created' "$tmp/report")" "$(find .github/settings/rulesets -name '*.json' | wc -l | tr -d ' ')"

: > "$GH_LOG"; : > "$GH_LOG.writes"
"$here/apply-settings.sh" o/r > "$tmp/report" || true
check "an apply sends the repository PATCH" "$(grep -c -- '-X PATCH repos/o/r ' "$GH_LOG")" 1
check "an apply creates the missing rulesets" "$(grep -c -- '-X POST repos/o/r/rulesets' "$GH_LOG")" "$(find .github/settings/rulesets -name '*.json' | wc -l | tr -d ' ')"
# Every ruleset already live and matching: a dry run reports no drift and still writes nothing.
: > "$GH_LOG"; : > "$GH_LOG.writes"
if STUB_EXISTING=1 "$here/apply-settings.sh" --dry-run o/r > "$tmp/report"; then rc=0; else rc=$?; fi
check "a dry run with no drift passes (exit 0)" "$rc" 0
check "a dry run over existing rulesets sends no write request" "$(grep -cE -- '-X (PATCH|PUT|POST|DELETE)' "$GH_LOG" || true)" 0
check "a dry run over existing rulesets sends no implicit POST either" "$(wc -l < "$GH_LOG.writes" | tr -d " ")" 0
check "a dry run reports no drift" "$(grep -c 'No drift' "$tmp/report")" 1
: > "$GH_LOG"; : > "$GH_LOG.writes"
STUB_EXISTING=1 "$here/apply-settings.sh" o/r > /dev/null || true
check "an apply updates existing rulesets in place (PUT, no POST)" "$(grep -c -- '-X PUT repos/o/r/rulesets/' "$GH_LOG")/$(grep -c -- '-X POST' "$GH_LOG" || true)" "$(find .github/settings/rulesets -name '*.json' | wc -l | tr -d ' ')/0"

# A ruleset response without bypass_actors (a token that may not see them) must read as drift, not
# as a match: the file says "no bypass actors", and the live state cannot be confirmed.
: > "$GH_LOG"; : > "$GH_LOG.writes"
if STUB_EXISTING=1 STUB_NO_BYPASS=1 "$here/apply-settings.sh" --dry-run o/r > "$tmp/report"; then rc=0; else rc=$?; fi
check "a ruleset response without bypass_actors reports drift (exit 1)" "$rc" 1
check "a ruleset response without bypass_actors is not reported as a match" "$(grep -c 'No drift' "$tmp/report" || true)" 0
check "the missing bypass_actors dry run still writes nothing" "$(wc -l < "$GH_LOG.writes" | tr -d " ")" 0

# The stub itself must see every spelling of a non-GET method as a write, or the "no write" checks
# above would pass for the wrong reason.
for form in "-X PUT" "-XPUT" "-XPATCH" "-XDELETE" "--method PUT" "--method=PUT" "-X POST" "-XPOST" "--method=DELETE"; do
  : > "$GH_LOG.writes"
  # shellcheck disable=SC2086
  gh api $form repos/o/r/x > /dev/null
  check "the stub counts '$form' as a write" "$(wc -l < "$GH_LOG.writes" | tr -d " ")" 1
done
: > "$GH_LOG.writes"; gh api -X GET repos/o/r > /dev/null; gh api --method=GET repos/o/r > /dev/null
check "the stub does not count an explicit GET as a write" "$(wc -l < "$GH_LOG.writes" | tr -d " ")" 0
: > "$GH_LOG.writes"; gh api repos/o/r/x -f a=b > /dev/null
check "the stub counts an implicit POST (-f) as a write" "$(wc -l < "$GH_LOG.writes" | tr -d " ")" 1
for form in "-F a=b" "-fa=b" "-Fa=b" "--field=a=b" "--raw-field=a=b" "--field a=b" "--raw-field a=b" "--input /dev/null" "--input=/dev/null"; do
  : > "$GH_LOG.writes"
  # shellcheck disable=SC2086
  gh api repos/o/r/x $form > /dev/null
  check "the stub counts an implicit POST ('$form') as a write" "$(wc -l < "$GH_LOG.writes" | tr -d " ")" 1
done
: > "$GH_LOG.writes"; gh api -X GET repos/o/r/x -f a=b > /dev/null
check "the stub keeps an explicit GET with -f as a GET" "$(wc -l < "$GH_LOG.writes" | tr -d " ")" 0
for form in "-iXPOST" "-i" "--paginate"; do
  : > "$GH_LOG.writes"
  # shellcheck disable=SC2086
  if gh api $form repos/o/r/x > /dev/null; then rc=0; else rc=$?; fi
  check "the stub fails closed on an unmodelled flag ('$form')" "$rc/$(wc -l < "$GH_LOG.writes" | tr -d " ")" 2/1
done

if "$here/apply-settings.sh" o/r extra >/dev/null 2>&1; then check "extra arguments are refused" pass fail; else check "extra arguments are refused" fail fail; fi
exit "$fails"
