#!/usr/bin/env python3
"""Hidden-character check (ASP-58, issue #89): no bidirectional-control, zero-width, Unicode tag
or control characters in any tracked text file.

These characters hide or reorder text when a person reviews a diff ("Trojan Source"). The list
is the one in docs/trace-contract.md ("Forbidden characters"): control characters except tab,
line feed and carriage return; every Unicode format character (Cf); U+2028 and U+2029; and
noncharacters. U+200C and U+200D (which scripts such as Persian and Hindi need) are allowed in
lesson, knowledge-base and guide content (lessons/, kb/, guides/) and nowhere else.

Usage: check-chars.py [FILE...]   (no arguments: every file `git ls-files` lists)
Every file whose bytes are valid UTF-8 is scanned, whatever its name or attributes say: a NUL
byte is a control character and is refused, so a file cannot hide text by looking binary. Only a
file that does NOT decode is checked against the binary rules, a known binary extension or the
`binary` attribute in `.gitattributes`, read from the base commit and not from the pull request's
own checkout (so a pull request cannot exempt its own files); any other file that does not decode
is a failure ("not valid UTF-8"). The base is `$CHECK_CHARS_BASE`, default `origin/main`; if it
cannot be read, only the extension rule applies.
Explicit file arguments are normalised like the paths `git ls-files` prints (relative to the
repository root), so `./lessons/x.md` and an absolute path get the same content exemption.
Exits 1 and prints file:line for each hit.
"""
import fnmatch
import os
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


BINARY_EXTENSIONS = {
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".avif", ".woff", ".woff2", ".ttf",
    ".otf", ".eot", ".pdf", ".zip", ".gz", ".tgz", ".wasm", ".mp3", ".mp4", ".webm",
}  # fmt: skip


def binary_patterns(root: str) -> list[str]:
    """Patterns of .gitattributes lines with the `binary` attribute, from the base commit."""
    base = os.environ.get("CHECK_CHARS_BASE", "origin/main")
    try:
        text = subprocess.check_output(
            ["git", "show", f"{base}:.gitattributes"], cwd=root, stderr=subprocess.DEVNULL
        ).decode("utf-8")
    except (subprocess.CalledProcessError, FileNotFoundError, UnicodeDecodeError):
        return []
    out = []
    for line in text.splitlines():
        parts = line.split()
        if len(parts) > 1 and not parts[0].startswith("#") and "binary" in parts[1:]:
            out.append(parts[0])
    return out


def normalise(path: str, root: str) -> str:
    """The path as `git ls-files` prints it: relative to the repository root, `/` separators."""
    full = os.path.abspath(path)
    rel = os.path.relpath(full, root) if full.startswith(root + os.sep) else path
    return os.path.normpath(rel).replace(os.sep, "/")


def is_binary(path: str, patterns: list[str]) -> bool:
    """Whether a file that does not decode is binary by an explicit rule (never by its content)."""
    if os.path.splitext(path)[1].lower() in BINARY_EXTENSIONS:
        return True
    return any(
        fnmatch.fnmatch(path, p.lstrip("/")) or fnmatch.fnmatch(os.path.basename(path), p)
        for p in patterns
    )


def scan(path: str, root: str = "", patterns: list[str] | None = None) -> list[str]:
    root = root or os.getcwd()
    path = normalise(path, root)
    try:
        with open(os.path.join(root, path), "rb") as f:
            data = f.read()
    except (IsADirectoryError, FileNotFoundError):
        return []
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError as e:
        if is_binary(path, patterns or []):
            return []
        return [f"{path}: not valid UTF-8 (byte offset {e.start}); fix the encoding or add it to the binary rules"]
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
    try:
        root = subprocess.check_output(
            ["git", "rev-parse", "--show-toplevel"], stderr=subprocess.DEVNULL
        ).decode().strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        root = ""  # not in a repository (the tests): paths are relative to the current directory
    root = os.path.realpath(root or os.getcwd())
    if argv:
        files = argv
    else:
        listed = subprocess.check_output(["git", "ls-files", "-z"], cwd=root).decode()
        files = [f for f in listed.split("\0") if f]
    patterns = binary_patterns(root)
    hits = [h for f in files for h in scan(f, root, patterns)]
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
