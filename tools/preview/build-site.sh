#!/usr/bin/env bash
# Build the static site the way CI and the deploy workflow do (P0-40), and leave it in
# packages/site/dist. One script, so the preview artefact and the deployed site share every input.
#
#   tools/preview/build-site.sh preview   base path "/", for tools/preview/serve.sh and e2e
#   tools/preview/build-site.sh deploy    base path and site URL of the Pages site
#
# Deploy values come from SITE_URL and BASE_PATH when set (the custom domain of P0-76 sets them
# as repository variables), else from GITHUB_REPOSITORY: https://<owner>.github.io/<repo>/.
# The commit comes from GITHUB_SHA, else from git, and is written to build.json before the build,
# so the CSP manifest (P0-51) lists it. build.json holds no secret and no timestamp.
set -euo pipefail

mode="${1:-}"
case "$mode" in preview | deploy) ;; *) echo "usage: $0 preview|deploy" >&2; exit 2 ;; esac

cd "$(git rev-parse --show-toplevel)"

commit="${GITHUB_SHA:-$(git rev-parse HEAD)}"
if ! [[ "$commit" =~ ^[0-9a-f]{40}$ ]]; then
  echo "error: commit '$commit' is not a 40-digit SHA" >&2; exit 1
fi

if [[ "$mode" == preview ]]; then
  site_url="http://localhost:4321"
  base_path="/"
else
  repository="${GITHUB_REPOSITORY:-}"
  owner="${repository%%/*}"
  name="${repository#*/}"
  site_url="${SITE_URL:-}"
  base_path="${BASE_PATH:-}"
  if [[ -z "$site_url" || -z "$base_path" ]]; then
    [[ "$repository" == */* ]] || { echo "error: set SITE_URL and BASE_PATH, or GITHUB_REPOSITORY" >&2; exit 1; }
    site_url="${site_url:-https://${owner}.github.io}"
    base_path="${base_path:-/${name}/}"
  fi
fi
[[ "$base_path" == */ ]] || base_path="${base_path}/"
[[ "$base_path" == /* ]] || { echo "error: BASE_PATH must start with /" >&2; exit 1; }

# Values below are validated, so they need no JSON escaping.
for v in "$site_url" "$base_path" "${GITHUB_RUN_ID:-local}" "${GITHUB_RUN_ATTEMPT:-0}"; do
  [[ "$v" =~ ^[A-Za-z0-9:/._-]+$ ]] || { echo "error: unexpected character in '$v'" >&2; exit 1; }
done

printf '{"schema":1,"commit":"%s","build":"%s","attempt":"%s","mode":"%s","base":"%s"}\n' \
  "$commit" "${GITHUB_RUN_ID:-local}" "${GITHUB_RUN_ATTEMPT:-0}" "$mode" "$base_path" \
  > packages/site/public/build.json

pnpm install --frozen-lockfile
# The lesson page mounts the player, whose types are generated before the site build ("prebuild"
# in packages/site/package.json); the lesson types come from the lesson-schema crate, so the
# pinned Rust toolchain must be present, as in the CI web job.
rustup show active-toolchain >/dev/null || rustup toolchain install
# Compile the lessons first. The site reads target/sdc/lessons when it exists and the toy fixture
# otherwise (astro.config.mjs), so without this step a published lesson such as B1 has no page.
cargo run --quiet --locked -p sdc -- build
SITE_URL="$site_url" BASE_PATH="$base_path" pnpm --filter site build

# Fixture sites (preview only, never the deploy): each packages/site/fixtures/<name>/lessons folder
# is a compiled lesson that uses a feature no published lesson uses yet (schema 1.2 companions,
# P1-144). It is built as a site of its own, under the base path <base>_fixtures/<name>/, and placed
# in dist/_fixtures/<name>/, so the e2e job, which has the artefact and no Rust, can drive the
# feature on a real page. The Pages deployment never carries them.
#
# One more fixture, cloud-old, is not a file in the repository. It is lesson E2 compiled with a day
# that is after the limit of each check date (ADR-017 rule 9), so its cloud pages show the General names.
if [[ "$mode" == preview ]]; then
  old="$(mktemp -d)"
  cargo run --quiet --locked -p sdc -- build --out "$old/all" --today 2099-01-01
  mkdir -p "$old/cloud-old/lessons" "$old/cloud-old/traces"
  cp -r "$old/all/lessons/e2" "$old/cloud-old/lessons/"
  cp -r "$old/all/traces/e2" "$old/cloud-old/traces/"
  for lessons in packages/site/fixtures/*/lessons "$old/cloud-old/lessons"; do
    [[ -d "$lessons" ]] || continue
    lessons="$(cd "$lessons" && pwd)"
    name="$(basename "$(dirname "$lessons")")"
    [[ "$name" =~ ^[a-z][a-z0-9-]*$ ]] || { echo "error: fixture name '$name' is not a slug" >&2; exit 1; }
    wasm="$(mktemp -d)"
    fixture_base="${base_path}_fixtures/$name/"
    ASTRO_TELEMETRY_DISABLED=1 SDA_LESSONS_DIR="$lessons/" SDA_WASM_DIR="$wasm" SITE_URL="$site_url" BASE_PATH="$fixture_base" \
      pnpm --filter site exec astro build --outDir "$PWD/packages/site/dist/_fixtures/$name"
    BASE_PATH="$fixture_base" node tools/csp-check/check.mjs "$PWD/packages/site/dist/_fixtures/$name"
    rm -rf "$wasm"
  done
  rm -rf "$old"
fi

# The CSP step writes _headers for hosts that can set headers; Pages ignores it. Fail if it is missing.
for f in build.json _headers index.html; do
  [[ -f "packages/site/dist/$f" ]] || { echo "error: dist/$f is missing" >&2; exit 1; }
done
echo "built packages/site/dist ($mode, commit ${commit:0:12}, base $base_path)"
