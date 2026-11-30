#!/usr/bin/env bash
# A pull request that adds a package (a name not present at the base) to Cargo.lock or
# pnpm-lock.yaml must link a dependency issue in its body ("Dependency issue: #123").
# Version bumps of packages that already exist pass (P0-49). Tests: check-dependency-issue.test.sh
set -euo pipefail
base="$1"

# Package names in a lockfile read from stdin. $1 is cargo or pnpm.
names() {
  case "$1" in
    # Cargo: only packages with a `source =` (registry or git). Workspace and path crates have
    # none; they are this repository's own code (check-unsafe.sh keeps path crates in crates/).
    cargo) awk '
        /^\[\[package\]\]/ { if (name != "" && src) print name; name = ""; src = 0; next }
        /^name = "/ { name = $0; sub(/^name = "/, "", name); sub(/"$/, "", name); next }
        /^source = "/ { src = 1 }
        END { if (name != "" && src) print name }' ;;
    # pnpm v9: keys under packages: and snapshots: at two spaces, quoted or not,
    # "name@version" or "@scope/name@version(peer@x)". Drop quotes, then the version.
    pnpm) awk '
        /^(packages|snapshots):/ { on = 1; next }
        /^[^ ]/ { on = 0 }
        on && /^  [^ ].*:[[:space:]]*(\{.*\})?$/ {
          key = $0; sub(/^  /, "", key); sub(/:[[:space:]]*(\{.*\})?$/, "", key)
          gsub(/^\047|\047$/, "", key); gsub(/^"|"$/, "", key)
          at = index(substr(key, 2), "@"); if (at > 0) key = substr(key, 1, at)
          print key
        }' ;;
  esac | sort -u
}

new=""
for lock in Cargo.lock:cargo pnpm-lock.yaml:pnpm; do
  file="${lock%%:*}" kind="${lock##*:}"
  [[ -f "$file" ]] || continue
  before="$(git show "$base:$file" 2>/dev/null | names "$kind" || true)"
  after="$(names "$kind" < "$file")"
  new+="$(comm -13 <(printf '%s\n' "$before") <(printf '%s\n' "$after") | sed '/^$/d')"$'\n'
done
new="$(sed '/^$/d' <<<"$new")"
if [[ -z "$new" ]]; then echo "no new packages"; exit 0; fi
echo "new packages:"; printf '%s\n' "$new"
if grep -qiE 'Dependency issue:\s*#[0-9]+' <<<"${PR_BODY:-}"; then
  echo "dependency issue linked"; exit 0
fi
echo "::error::New dependencies need a dependency issue. Add 'Dependency issue: #<n>' to the pull request body."
exit 1
