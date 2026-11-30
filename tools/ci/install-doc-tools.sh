#!/usr/bin/env bash
# Install Vale and lychee at the versions pinned in docs/standards.md (Toolchain pins).
set -euo pipefail
vale_version=3.29.0
lychee_version=0.24.2
dest="${HOME}/.local/bin"
mkdir -p "$dest"
tmp="$(mktemp -d)"
base="https://github.com/errata-ai/vale/releases/download/v${vale_version}"
file="vale_${vale_version}_Linux_64-bit.tar.gz"
curl -fsSLo "$tmp/$file" "$base/$file"
curl -fsSLo "$tmp/sums" "$base/vale_${vale_version}_checksums.txt"
(cd "$tmp" && grep " ${file}\$" sums | sha256sum -c -)
tar -xzf "$tmp/$file" -C "$dest" vale
cargo install --locked --root "${HOME}/.local" "lychee@${lychee_version}"
echo "$dest" >> "${GITHUB_PATH:-/dev/null}"
"$dest/vale" --version
"$dest/lychee" --version
