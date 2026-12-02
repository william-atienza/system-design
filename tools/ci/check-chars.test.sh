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
w src/bad-utf8-rlo.ts 'const x = 1; // \377 a\342\200\256b\n'
w src/bad-utf8-rlo.sh '#!/bin/sh\n# \377 \342\200\256\n'
w src/cesu.ts 'a \355\240\200 b \342\200\256 c\n'   # encoded surrogate, then RLO
w src/bad-utf8-only.txt 'plain \377 text\n'
w src/nul.dat 'abc\000def\n'
w src/nul-rlo.ts 'a\000b \342\200\256 c\n'
w src/valid.ts 'x \342\200\256 y\n'
w src/pic.png '\211PNG\377\000'
w lessons/content.md 'x\n'
w src/marked.dat 'a\377b\n'
# The binary rules come from the base commit, never from the checkout under test: build a
# throwaway repository whose base has one rule, and whose working tree adds another.
( cd "$dir" && git init -q . && git config user.email t@example.org && git config user.name t \
  && printf 'src/marked.dat binary\n' >.gitattributes && git add .gitattributes \
  && git commit -q -m base && git branch -q base ) >/dev/null
printf 'src/marked.dat binary\nsrc/valid.ts binary\nsrc/nul-rlo.ts binary\n' >"$dir/.gitattributes"
export CHECK_CHARS_BASE=base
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
expect 1 "an undecodable file with no binary rule fails" "src/binary.bin"
expect 1 "invalid UTF-8 plus RLO in a .ts file fails" "src/bad-utf8-rlo.ts"
expect 1 "invalid UTF-8 plus RLO in a .sh file fails" "src/bad-utf8-rlo.sh"
expect 1 "an encoded surrogate plus RLO fails" "src/cesu.ts"
expect 1 "invalid UTF-8 alone fails (not valid UTF-8)" "src/bad-utf8-only.txt"
expect 1 "a NUL byte is a control character: no longer a way to look binary" "src/nul.dat"
expect 1 "NUL plus RLO in a .ts file fails" "src/nul-rlo.ts"
expect 1 "a binary line added by the change does not exempt a valid UTF-8 .ts file" "src/valid.ts"
expect 0 "a binary extension is skipped" "src/pic.png"
expect 0 "the binary attribute from the base commit is respected for a file that does not decode" "src/marked.dat"
expect 0 "./ and absolute paths get the content exemption too" "./lessons/zwj.md"
expect 0 "an absolute path to content passes" "$dir/lessons/zwj.md"
expect 1 "RLO in content fails by absolute path" "$dir/lessons/rlo.md"
exit "$fail"
