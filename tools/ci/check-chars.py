#!/usr/bin/env python3
"""Hidden-character check (ASP-58, issue #89): no bidirectional-control, zero-width, Unicode tag
or control characters in any tracked text file.

These characters hide or reorder text when a person reviews a diff ("Trojan Source"). The list
is the one in docs/trace-contract.md ("Forbidden characters"): control characters except tab,
line feed and carriage return; every Unicode format character (Cf); U+2028 and U+2029; and
noncharacters. U+200C and U+200D (which scripts such as Persian and Hindi need) are allowed in
lesson, knowledge-base and guide content (lessons/, kb/, guides/) and nowhere else.

Usage: check-chars.py [FILE...]   (no arguments: every file `git ls-files` lists)
Files that are not valid UTF-8 are binary and skipped. Exits 1 and prints file:line for each hit.
"""
import subprocess
import sys
import unicodedata

CONTENT = ("lessons/", "kb/", "guides/")
ALLOWED_IN_CONTENT = {0x200C, 0x200D}


def forbidden(cp: int) -> bool:
    if cp in (0x09, 0x0A, 0x0D):
        return False
    if (cp & 0xFFFE) == 0xFFFE or 0xFDD0 <= cp <= 0xFDEF:
        return True
    return unicodedata.category(chr(cp)) in ("Cc", "Cf", "Zl", "Zp")


def scan(path: str) -> list[str]:
    try:
        with open(path, "rb") as f:
            text = f.read().decode("utf-8")
    except (UnicodeDecodeError, IsADirectoryError, FileNotFoundError):
        return []
    content = path.startswith(CONTENT)
    hits = []
    for number, line in enumerate(text.split("\n"), 1):
        for ch in line:
            cp = ord(ch)
            if forbidden(cp) and not (content and cp in ALLOWED_IN_CONTENT):
                hits.append(f"{path}:{number}: forbidden character U+{cp:04X}")
                break
    return hits


def main(argv: list[str]) -> int:
    files = argv or [
        f
        for f in subprocess.check_output(["git", "ls-files", "-z"]).decode().split("\0")
        if f
    ]
    hits = [h for f in files for h in scan(f)]
    for h in hits:
        print(h)
    if hits:
        print(
            "hidden or control characters are not allowed (ASP-58); remove them, or write "
            "the character as an escape or as its name"
        )
        return 1
    print(f"no forbidden characters in {len(files)} files")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
