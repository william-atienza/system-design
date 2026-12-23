#!/usr/bin/env bash
# Renew the screenshot baselines (P0-43 slice 2, docs/visual-testing.md):
#
#   tools/visual/renew.sh             build the site, then renew the images that are different
#   tools/visual/renew.sh --no-build  use the site that is in packages/site/dist
#
# It states the system and the browser first, and stops if CI has different ones. It writes only the
# images whose pixels changed, adds the missing ones and deletes the ones that are not in the list.
# Then it compares each image with a new run. It commits nothing.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

case "${1:-}" in
  "" | --no-build) ;;
  *) echo "usage: $0 [--no-build]" >&2; exit 2 ;;
esac

node packages/site/e2e/support/check-browser.ts
[[ "${1:-}" == --no-build ]] || tools/preview/build-site.sh preview

visual() { pnpm --filter @sda/site exec playwright test e2e/visual --workers="${E2E_WORKERS:-2}" "$@"; }

# The list test fails here when an image is not in the list yet, and the tests that prove the
# comparison need a baseline. So this run renews the images only.
visual --update-snapshots=changed --grep ' px, '
node packages/site/e2e/support/shrink-baselines.ts
visual
git status --short -- packages/site/e2e/__screenshots__
