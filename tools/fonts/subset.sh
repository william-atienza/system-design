#!/usr/bin/env bash
# Builds packages/tokens/fonts/*.woff2 from the pinned IBM Plex releases (P0-09).
#
# Inputs are pinned by npm tarball and SHA-512, so the same bytes go in every time:
#   @ibm/plex-sans 2.0.0 and @ibm/plex-mono 2.5.0 (SIL Open Font License 1.1).
# The subsetter is fontTools 4.69.1 with brotli 1.2.1; the script refuses any other version.
#   pip install 'fonttools==4.69.1' 'brotli==1.2.1'
# Output is deterministic: running this twice gives identical files (`--check` compares them
# with the committed ones and writes nothing).
#
# Three files only (design-language TYP-3): Sans 400, Sans 600 and Mono 400, Latin.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
out="$root/packages/tokens/fonts"
check=0
[ "${1:-}" = "--check" ] && check=1

sans_url="https://registry.npmjs.org/@ibm/plex-sans/-/plex-sans-2.0.0.tgz"
sans_sri="sha512-iGvuyYd1nBw5ojlspC+uMKvQNd1rlbPR4LX9bzn6KsnXULPemANYmHyZPlrDGDBWaJb84crU/A4rNoH5dl3/Wg=="
mono_url="https://registry.npmjs.org/@ibm/plex-mono/-/plex-mono-2.5.0.tgz"
mono_sri="sha512-STBJIPxPomOYPmBMO7z5TKPJUotAF9u3gAUumTqVgwgrAO+K4FRNh0MlhsoJjKhJKsMbBJR10/bk4inkj/wc1w=="

# Latin: Basic Latin, Latin-1, the Latin Extended-A letters the Latin-1 languages need, general
# punctuation, currency (euro), the minus sign, the division slash and the four arrows.
unicodes="U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2190-2193,U+2212,U+2215,U+FEFF,U+FFFD"
# Plex has no tnum feature; its default digits are tabular (checked below). lnum, onum and zero
# keep the figure styles a design may choose.
features="kern,liga,ccmp,locl,mark,mkmk,lnum,onum,zero,case"

versions="$(python3 -c 'import fontTools, brotli; print(fontTools.version, getattr(brotli, "__version__", ""))')"
if [ "$versions" != "4.69.1 1.2.1" ]; then
  echo "error: need fonttools 4.69.1 and brotli 1.2.1, found: $versions" >&2
  exit 1
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

fetch() { # url sri dir
  local tgz="$work/$3.tgz" got
  curl --fail --silent --show-error --location "$1" --output "$tgz"
  got="sha512-$(openssl dgst -sha512 -binary "$tgz" | base64 -w0)"
  if [ "$got" != "$2" ]; then
    echo "error: $1 does not match its pinned SHA-512 (got $got)" >&2
    exit 1
  fi
  mkdir "$work/$3"
  tar -xzf "$tgz" -C "$work/$3"
}

fetch "$sans_url" "$sans_sri" sans
fetch "$mono_url" "$mono_sri" mono

subset() { # source name old new (name is the output file name without extension)
  local src="$1" name="$2" old="$3" new="$4"
  pyftsubset "$src" --unicodes="$unicodes" --layout-features="$features" --hinting \
    --notdef-outline --flavor=woff2 --output-file="$work/$name.woff2"
  # The OFL reserves the name "Plex". A subset is a Modified Version, so it is released as "SDA
  # Sans" and "SDA Mono": the family, full, PostScript and typographic names change, and so do the
  # CSS family names and the file names. The copyright and licence records stay as they are.
  python3 - "$work/$name.woff2" "$old" "$new" <<'PY'
import sys
from fontTools.ttLib import TTFont
path, old, new = sys.argv[1:4]
font = TTFont(path, recalcTimestamp=False)
for record in font["name"].names:
    if record.nameID in (1, 3, 4, 6, 16, 17, 21, 22):
        text = record.toUnicode()
        text = text.replace("IBM Plex " + old, "SDA " + new).replace("IBMPlex" + old, "SDA" + new)
        record.string = text
# Amounts align on the decimal point (TYP-5) because every digit has one advance width. IBM Plex
# has no tnum feature (its default figures are tabular), so the script checks the widths instead.
cmap, hmtx = font.getBestCmap(), font["hmtx"]
widths = {hmtx[cmap[ord(d)]][0] for d in "0123456789"}
if len(widths) != 1:
    sys.exit("error: digits of %s differ in width: %s" % (path, sorted(widths)))
font.flavor = "woff2"
font.save(path)
PY
}

p="package/fonts/complete/woff2"
subset "$work/sans/$p/IBMPlexSans-Regular.woff2" SDASans-Regular Sans Sans
subset "$work/sans/$p/IBMPlexSans-SemiBold.woff2" SDASans-SemiBold Sans Sans
subset "$work/mono/$p/IBMPlexMono-Regular.woff2" SDAMono-Regular Mono Mono

for f in SDASans-Regular SDASans-SemiBold SDAMono-Regular; do
  if [ "$check" = 1 ]; then
    cmp "$work/$f.woff2" "$out/$f.woff2" || { echo "error: $f.woff2 differs from the committed file" >&2; exit 1; }
  else
    install -m 0644 "$work/$f.woff2" "$out/$f.woff2"
  fi
done
echo "fonts: ok ($(cat "$work"/*.woff2 | wc -c) bytes)"
