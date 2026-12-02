#!/usr/bin/env bash
# Serve a site-preview artefact locally (P0-40).
#
#   tools/preview/serve.sh <artefact-dir-or-zip> [port]
#
# Get the artefact from the pull request's run: `gh run download <run-id> -n site-preview -D out`
# (a directory), or the zip from the run page. The preview is built with base path "/", so it
# serves at http://127.0.0.1:<port>/. It listens on the loopback address only.
set -euo pipefail

src="${1:-}"
port="${2:-4321}"
[[ -n "$src" ]] || { echo "usage: $0 <artefact-dir-or-zip> [port]" >&2; exit 2; }
[[ "$port" =~ ^[0-9]+$ ]] || { echo "error: port must be a number" >&2; exit 2; }

dir="$src"
if [[ -f "$src" ]]; then
  command -v unzip >/dev/null || { echo "error: unzip is not installed" >&2; exit 1; }
  dir="$(mktemp -d)"
  trap 'rm -rf "$dir"' EXIT
  unzip -q "$src" -d "$dir"
fi
[[ -f "$dir/build.json" && -f "$dir/index.html" ]] || { echo "error: $dir is not a site-preview artefact" >&2; exit 1; }

echo "serving $dir (commit $(grep -o '"commit":"[0-9a-f]*"' "$dir/build.json")) on http://127.0.0.1:$port/"
exec python3 -m http.server "$port" --bind 127.0.0.1 --directory "$dir"
