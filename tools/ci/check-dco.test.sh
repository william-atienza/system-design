#!/usr/bin/env bash
# Tests for check-dco.sh in a throwaway repository.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
script="$here/check-dco.sh"
filter="$here/dco-exempt.jq"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
git init -q -b main
export GIT_AUTHOR_NAME=A GIT_AUTHOR_EMAIL=a@example.com GIT_COMMITTER_NAME=A GIT_COMMITTER_EMAIL=a@example.com
git commit -q --allow-empty -m base
base="$(git rev-parse HEAD)"
fails=0
to_api() { # the range as the pulls/{n}/commits API returns it (only the fields the check reads)
  git rev-list "$base..HEAD" | while IFS= read -r sha; do
    jq -n --arg sha "$sha" --arg email "$(git log -1 --format=%ae "$sha")" --arg msg "$(git log -1 --format=%B "$sha")" \
      '{sha: $sha, commit: {author: {email: $email}, message: $msg}}'
  done | jq -s .
}
expect() { # name want(pass|fail): the git mode and the --api mode must both give it (parity)
  if "$script" "$base" HEAD >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [[ "$got" == "$2" ]]; then echo "ok   $1"; else echo "FAIL $1: expected $2, got $got"; fails=1; fi
  to_api > api.json
  if "$script" --api api.json >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [[ "$got" == "$2" ]]; then echo "ok   $1 (--api)"; else echo "FAIL $1 (--api): expected $2, got $got"; fails=1; fi
}
git commit -q --allow-empty -s -m "signed"; expect "signed commit passes" pass
git commit -q --allow-empty -m "unsigned"; expect "unsigned commit fails" fail
git reset -q --hard HEAD~1
git commit -q --allow-empty -m "wrong" -m "Signed-off-by: B <b@example.com>"; expect "sign-off by someone else fails" fail
git reset -q --hard HEAD~1
git commit -q --allow-empty -m "case" -m "Signed-off-by: A <A@Example.com>"; expect "email match ignores case" pass
git checkout -q -b side "$base"; git commit -q --allow-empty -s -m side
git checkout -q main; git merge -q --no-ff --no-edit side; expect "unsigned merge commit fails" fail
git reset -q --hard HEAD~1; git merge -q --no-ff -s ort -m "merge side" -m "Signed-off-by: A <a@example.com>" side; expect "signed merge commit passes" pass
git reset -q --hard HEAD~1
GIT_AUTHOR_NAME='dependabot[bot]' GIT_AUTHOR_EMAIL='49699333+dependabot[bot]@users.noreply.github.com' \
  git commit -q --allow-empty -m "bump" -m "Signed-off-by: dependabot[bot] <support@github.com>"
expect "a bot-looking commit that is not in the exempt list fails" fail
git rev-parse HEAD > exempt.txt
if "$script" "$base" HEAD exempt.txt >/dev/null 2>&1; then echo "ok   a commit in the exempt list passes"; else echo "FAIL exempt list"; fails=1; fi
to_api > api.json
if "$script" --api api.json exempt.txt >/dev/null 2>&1; then echo "ok   a commit in the exempt list passes (--api)"; else echo "FAIL exempt list (--api)"; fails=1; fi
git reset -q --hard HEAD~1
if "$script" HEAD HEAD >/dev/null 2>&1; then echo "FAIL empty range passes"; fails=1; else echo "ok   an empty range fails"; fi
if "$script" "" HEAD >/dev/null 2>&1; then echo "FAIL empty BASE passes"; fails=1; else echo "ok   an empty BASE fails"; fi
if "$script" "$base" nosuchref >/dev/null 2>&1; then echo "FAIL bad HEAD passes"; fails=1; else echo "ok   a HEAD that is not a commit fails"; fi
GIT_AUTHOR_EMAIL='' git commit -q --allow-empty -m "no email" -m "Signed-off-by: A <>" 2>/dev/null && expect "an empty author email fails" fail
git reset -q --hard "$(git rev-list -1 --author=a@example.com HEAD)"
git commit -q --allow-empty -m "forgot"; forgot="$(git rev-parse HEAD)"
git commit -q --allow-empty -s -m "DCO remediation" -m "I, A <a@example.com>, hereby add my Signed-off-by to this commit: $forgot"
expect "remediation commit by the author fixes an unsigned commit" pass
git reset -q --hard HEAD~1
GIT_AUTHOR_NAME=B GIT_AUTHOR_EMAIL=b@example.com git commit -q --allow-empty -m "DCO remediation" \
  -m "I, A <a@example.com>, hereby add my Signed-off-by to this commit: $forgot" -m "Signed-off-by: B <b@example.com>"
expect "remediation by another author does not count" fail

# --api mode inputs that must fail closed.
neg() { if "$script" --api "$2" >/dev/null 2>&1; then echo "FAIL $1 passes"; fails=1; else echo "ok   $1 fails"; fi; }
echo '[]' > empty.json; neg "an empty commit list" empty.json
echo '{"message":"Not Found"}' > notlist.json; neg "an API error object" notlist.json
echo '[{"sha":"x; rm -rf /","commit":{"author":{"email":"a@example.com"},"message":"m"}}]' > badsha.json; neg "a malformed sha" badsha.json
git commit -q --allow-empty -s -m "one"; to_api > api.json
jq '[range(250) as $i | .[0] | .sha = ((.sha[0:37]) + ($i | tostring | ("000" + .)[-3:]))]' api.json > many.json
neg "250 commits (the API's cap, so possibly truncated)" many.json
git reset -q --hard HEAD~1

# dco-exempt.jq against commits-API fixtures.
c() { # sha author_login committer_login committer_email verified reason
  printf '{"sha":"%s","author":{"login":"%s"},"committer":{"login":"%s"},"commit":{"committer":{"email":"%s"},"verification":{"verified":%s,"reason":"%s"}}}' "$@"
}
api="[$(c a1 'dependabot[bot]' web-flow noreply@github.com true valid),$(c a2 'dependabot[bot]' mallory mallory@example.com true valid),$(c a3 'dependabot[bot]' web-flow noreply@github.com false unsigned),$(c a4 'dependabot[bot]' web-flow noreply@github.com true unknown_key),$(c a5 mallory web-flow noreply@github.com true valid)]"
exempt_of() { jq -r --arg pr_author "$1" -f "$filter" <<<"$api" | tr '\n' ' '; }
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; fails=1; fi; }
check "only the web-flow-signed bot commit in a bot's PR is exempt" "$(exempt_of 'dependabot[bot]')" "a1 "
check "nothing is exempt in a PR opened by a person" "$(exempt_of mallory)" ""
check "a PR author outside the bot list exempts nothing" "$(exempt_of 'evil[bot]')" ""
exit "$fails"
