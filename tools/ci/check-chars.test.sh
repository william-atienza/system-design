#!/usr/bin/env bash
# Tests for check-chars.py (ASP-58). The hidden characters are built at run time, so this file
# stays clean.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
mkdir -p "$dir/lessons" "$dir/src"
fail=0
expect() { # expect <0|1> <label> <file>
  local want=$1 label=$2 file=$3 got=0
  (cd "$dir" && python3 "$here/check-chars.py" "$file" >/dev/null) || got=1
  if [[ "$got" == "$want" ]]; then echo "ok   $label"; else echo "FAIL $label"; fail=1; fi
}
w() { printf "%b" "$2" >"$dir/$1"; }
w src/clean.txt 'plain text \303\251 \346\227\245\n'
w src/rlo.txt 'a\342\200\256b\n'          # U+202E
w src/lri.txt 'a\342\201\246b\n'          # U+2066
w src/zwsp.txt 'a\342\200\213b\n'         # U+200B
w src/bom.txt '\357\273\277a\n'           # U+FEFF
w src/tag.txt 'a\363\240\201\201b\n'      # U+E0041
w src/esc.txt 'a\033b\n'                  # ESC
w src/nel.txt 'a\302\205b\n'              # U+0085
w src/ls.txt 'a\342\200\250b\n'           # U+2028
w src/zwj.txt 'a\342\200\215b\n'          # U+200D outside content
w lessons/zwj.md 'a\342\200\215b \342\200\214\n'   # U+200D, U+200C in content
w lessons/rlo.md 'a\342\200\256b\n'
w src/binary.bin '\377\376\000\001'
expect 0 "clean text passes" "src/clean.txt"
expect 1 "RLO is refused" "src/rlo.txt"
expect 1 "LRI is refused" "src/lri.txt"
expect 1 "ZWSP is refused" "src/zwsp.txt"
expect 1 "BOM in the middle or start is refused" "src/bom.txt"
expect 1 "tag character is refused" "src/tag.txt"
expect 1 "control character is refused" "src/esc.txt"
expect 1 "C1 control is refused" "src/nel.txt"
expect 1 "line separator is refused" "src/ls.txt"
expect 1 "ZWJ outside content is refused" "src/zwj.txt"
expect 0 "ZWJ and ZWNJ in lesson content pass" "lessons/zwj.md"
expect 1 "RLO in lesson content is refused" "lessons/rlo.md"
expect 0 "binary files are skipped" "src/binary.bin"
exit "$fail"
