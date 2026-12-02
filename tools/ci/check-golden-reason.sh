#!/usr/bin/env bash
# A pull request that adds, changes or removes a golden trace (lessons/*/golden/**) must explain
# why in a "Golden changes" section of its body (P0-42, docs/golden-traces.md). The section must
# hold real text: an empty section, only a template comment, or "None" / "N/A" does not count.
# Usage: PR_BODY="$body" tools/ci/check-golden-reason.sh <base-sha>
# Tests: tools/ci/check-golden-reason.test.sh
set -euo pipefail
base="$1"
body="${PR_BODY:-}"

indent() { while IFS= read -r l; do printf '  %s\n' "$l"; done; }

changed="$(git diff --name-only "$base"...HEAD -- 'lessons/*/golden/*')"
if [[ -z "$changed" ]]; then
  echo "no golden trace changed"
  exit 0
fi

# What a reviewer sees: the body without HTML comments and fenced code blocks (both anywhere,
# so neither can hide a heading or a reason). Then the text between a "Golden changes" heading
# (any level) and the next heading. Carriage returns (a body typed in a browser) are dropped.
reason="$(tr -d '\r' <<<"$body" | awk '
  BEGIN { on = 0; comment = 0; fence = "" }
  {
    line = $0
    t = line; sub(/^ +/, "", t); t = substr(t, 1, 3)
    isfence = (t == "```" || t == "~~~")
    if (fence != "") {                      # inside a fenced block: skip to its closing fence
      if (isfence && t == fence) fence = ""
      next
    }
    if (!comment && isfence) { fence = t; next }
    out = ""
    while (length(line) > 0) {              # strip HTML comments, which may span lines
      if (comment) {
        i = index(line, "-->")
        if (i == 0) { line = ""; break }
        line = substr(line, i + 3); comment = 0
      } else {
        i = index(line, "<!--")
        if (i == 0) { out = out line; line = ""; break }
        out = out substr(line, 1, i - 1); line = substr(line, i + 4); comment = 1
      }
    }
    if (out ~ /^#+[[:space:]]+Golden changes[[:space:]]*$/) { on = 1; next }
    if (out ~ /^#+[[:space:]]/) { on = 0 }
    if (on && out ~ /[^[:space:]]/) print out
  }')"

# Reject placeholders: none, n/a, tbd, or fewer than 20 characters in total.
squashed="$(tr -d '[:space:][:punct:]' <<<"$reason" | tr '[:upper:]' '[:lower:]')"
case "$squashed" in
  "" | none | na | tbd | todo | nothing)
    echo "::error::goldens changed but the pull request body has no reason under a \"Golden changes\" heading (docs/golden-traces.md)"
    echo "Changed goldens:"; indent <<<"$changed"
    exit 1 ;;
esac
if (( ${#squashed} < 20 )); then
  echo "::error::the \"Golden changes\" section is too short to be a reason (docs/golden-traces.md)"
  exit 1
fi
echo "golden changes explained:"; indent <<<"$changed"
