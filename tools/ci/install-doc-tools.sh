#!/usr/bin/env bash
# Install the pinned lint binaries (docs/standards.md, Toolchain pins) into ~/.local/bin.
# Each release archive is checked against a sha256 pinned in this file, not against a
# checksum file from the same release, so a swapped release asset fails the build.
#
#   tools/ci/install-doc-tools.sh            Vale and lychee (docs job)
#   tools/ci/install-doc-tools.sh actionlint actionlint (ci-lint job)
#
# Update a pin through a dependency issue (P0-49): change version and sha256 together.
set -euo pipefail

dest="${HOME}/.local/bin"
mkdir -p "$dest"
tmp="$(mktemp -d)"
trap 'rm -r -- "$tmp"' EXIT

fetch() { # url sha256 file
  curl -fsSLo "$tmp/$3" "$1"
  echo "$2  $tmp/$3" | sha256sum -c --quiet -
}

install_vale() {
  local v=3.29.0 f="vale_3.29.0_Linux_64-bit.tar.gz"
  fetch "https://github.com/errata-ai/vale/releases/download/v${v}/${f}" \
    00356ae1bacd1160aa415664f3ed0d34ce9ef5319c61d31123a97366ea1a2f64 "$f"
  tar -xzf "$tmp/$f" -C "$dest" vale
}

install_lychee() {
  local v=0.24.2 f="lychee-x86_64-unknown-linux-gnu.tar.gz"
  fetch "https://github.com/lycheeverse/lychee/releases/download/lychee-v${v}/${f}" \
    1f4e0ef7f6554a6ed33dd7ac144fb2e1bbed98598e7af973042fc5cd43951c9a "$f"
  tar -xzf "$tmp/$f" -C "$dest" --strip-components=1 lychee-x86_64-unknown-linux-gnu/lychee
}

install_actionlint() {
  local v=1.7.12 f="actionlint_1.7.12_linux_amd64.tar.gz"
  fetch "https://github.com/rhysd/actionlint/releases/download/v${v}/${f}" \
    8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8 "$f"
  tar -xzf "$tmp/$f" -C "$dest" actionlint
}

tools=("$@")
[[ ${#tools[@]} -gt 0 ]] || tools=(vale lychee)
for t in "${tools[@]}"; do
  case "$t" in
    vale) install_vale ;;
    lychee) install_lychee ;;
    actionlint) install_actionlint ;;
    *)
      echo "unknown tool: $t" >&2
      exit 2
      ;;
  esac
  "$dest/$t" --version
done
echo "$dest" >> "${GITHUB_PATH:-/dev/null}"
