#!/usr/bin/env bash
# Tests for check-golden-reason.sh (P0-42), in a scratch git repo.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
chk="$here/check-golden-reason.sh"
tmp="$(mktemp -d)"
trap 'rm -r -- "$tmp"' EXIT
fail=0
expect() { # description, expected exit code, command...
  local what="$1" want="$2"; shift 2
  local got=0
  "$@" >"$tmp/out" 2>&1 || got=$?
  if [[ "$got" == "$want" ]]; then echo "ok   $what"; else echo "FAIL $what (exit $got, want $want)"; sed 's/^/     /' "$tmp/out"; fail=1; fi
}

repo="$tmp/repo"
git init -q "$repo"
cd "$repo"
git config user.email t@example.invalid
git config user.name t
mkdir -p lessons/toy/golden crates
echo '{"a":1}' > lessons/toy/golden/x.snap.json
echo base > crates/a.txt
git add -A && git commit -qm base && base="$(git rev-parse HEAD)"

echo more > crates/a.txt && git commit -qam code
expect "no golden change needs no section" 0 env PR_BODY= "$chk" "$base"

echo '{"a":2}' > lessons/toy/golden/x.snap.json && git commit -qam golden
expect "changed golden, empty body fails" 1 env PR_BODY= "$chk" "$base"
expect "section with only a template comment fails" 1 env PR_BODY=$'### Golden changes\n\n<!-- why -->\n\n### Out of scope\ntext' "$chk" "$base"
expect "section with a multi-line comment fails" 1 env PR_BODY=$'### Golden changes\n<!-- why\nit changed -->\n### Next' "$chk" "$base"
expect "section saying None fails" 1 env PR_BODY=$'### Golden changes\nNone.\n' "$chk" "$base"
expect "a reason in another section does not count" 1 env PR_BODY=$'### Outcome\nThe retry key changed the trace for good reasons.\n### Golden changes\n' "$chk" "$base"
expect "a real reason passes" 0 env PR_BODY=$'### Golden changes\n\nThe reply is now retried after 2 s, so the retry event moves.\n\n### Out of scope\n' "$chk" "$base"
expect "a real reason with CRLF passes" 0 env PR_BODY=$'## Golden changes\r\n\r\nThe reply is now retried after 2 s, so the retry event moves.\r\n' "$chk" "$base"
expect "a heading and reason inside an HTML comment fails" 1 env PR_BODY=$'### Golden changes\n<!-- The reply is now retried after 2 s, so the retry event moves. -->\n' "$chk" "$base"
expect "a commented-out heading with text below fails" 1 env PR_BODY=$'<!-- ### Golden changes -->\nThe reply is now retried after 2 s, so the retry event moves.\n' "$chk" "$base"
expect "a heading inside a code fence fails" 1 env PR_BODY=$'```\n### Golden changes\nThe reply is now retried after 2 s, so the retry event moves.\n```\n' "$chk" "$base"
expect "a fenced heading with an empty real section fails" 1 env PR_BODY=$'```\n### Golden changes\nThe reply is now retried after 2 s, so the retry event moves.\n```\n### Golden changes\n\n### Gates\n' "$chk" "$base"
expect "a fenced heading then a real section passes" 0 env PR_BODY=$'~~~\n### Golden changes\n~~~\n### Golden changes\nThe reply is now retried after 2 s, so the retry event moves.\n' "$chk" "$base"
expect "4-backtick fence is not closed by 3 backticks" 1 env PR_BODY=$'````\n```\n### Golden changes\nThe reply is now retried after 2 s, so the retry event moves.\n```\n````\n### Golden changes\n\n### Gates\n' "$chk" "$base"
expect "4-tilde fence is not closed by 3 tildes" 1 env PR_BODY=$'~~~~\n~~~\n### Golden changes\nThe reply is now retried after 2 s, so the retry event moves.\n~~~\n~~~~\n### Golden changes\n\n### Gates\n' "$chk" "$base"
expect "a closer with trailing text keeps the fence open" 1 env PR_BODY=$'```\n``` not a closer\n### Golden changes\nThe reply is now retried after 2 s, so the retry event moves.\n' "$chk" "$base"
expect "a closer indented by 4 spaces keeps the fence open" 1 env PR_BODY=$'```\n    ```\n### Golden changes\nThe reply is now retried after 2 s, so the retry event moves.\n' "$chk" "$base"
expect "a longer closer closes the fence" 0 env PR_BODY=$'```\ncode\n`````\n### Golden changes\nThe reply is now retried after 2 s, so the retry event moves.\n' "$chk" "$base"
expect "a closer indented by 3 spaces closes the fence" 0 env PR_BODY=$'```\ncode\n   ```\n### Golden changes\nThe reply is now retried after 2 s, so the retry event moves.\n' "$chk" "$base"
expect "a short reason fails" 1 env PR_BODY=$'### Golden changes\nfix\n' "$chk" "$base"

git reset -q --hard "$base"
mkdir -p lessons/toy/golden && echo '{}' > lessons/toy/golden/new.snap.json && git add -A && git commit -qm add
expect "an added golden needs a reason" 1 env PR_BODY= "$chk" "$base"
git reset -q --hard "$base"
git rm -q lessons/toy/golden/x.snap.json && git commit -qm rm
expect "a removed golden needs a reason" 1 env PR_BODY= "$chk" "$base"

exit "$fail"
