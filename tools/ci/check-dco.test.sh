#!/usr/bin/env bash
# Tests for check-dco.sh in a throwaway repository.
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/check-dco.sh"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
git init -q -b main
export GIT_AUTHOR_NAME=A GIT_AUTHOR_EMAIL=a@example.com GIT_COMMITTER_NAME=A GIT_COMMITTER_EMAIL=a@example.com
git commit -q --allow-empty -m base
base="$(git rev-parse HEAD)"
fails=0
expect() { # name want(pass|fail)
  if "$script" "$base" HEAD >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [[ "$got" == "$2" ]]; then echo "ok   $1"; else echo "FAIL $1: expected $2, got $got"; fails=1; fi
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
exit "$fails"
