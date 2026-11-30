#!/usr/bin/env python3
"""Lint tables for tools/ci/check-unsafe.sh (P0-50). Usage: check-lints.py SHIM_DIR... < MANIFESTS

Reads workspace member manifest paths (relative to the repository root), one per line, on stdin.
The manifests are parsed as TOML, the way Cargo reads them, so text tricks such as a
`lints.workspace = true` key under [package.metadata] or inside a string do not count.
- The root Cargo.toml forbids unsafe_code in [workspace.lints.rust].
- Every member except the shim crates has exactly `[lints] workspace = true`.
- A shim crate (under a SHIM_DIR) has its own [lints] table: a copy of the workspace lints that may
  differ only in rust.unsafe_code = "deny" and clippy.undocumented_unsafe_blocks = "deny".
Prints one line per problem and exits 1 if there is any.
"""
import sys
import tomllib


def load(path):
    with open(path, "rb") as f:
        return tomllib.load(f)


def main():
    shims = [d.rstrip("/") + "/" for d in sys.argv[1:]]
    problems = []
    root = load("Cargo.toml")
    want = root.get("workspace", {}).get("lints")
    if not isinstance(want, dict) or want.get("rust", {}).get("unsafe_code") != "forbid":
        problems.append('Cargo.toml: [workspace.lints.rust] must set unsafe_code = "forbid"')
        want = {}
    expected_shim = {k: dict(v) for k, v in want.items()}
    expected_shim.setdefault("rust", {})["unsafe_code"] = "deny"
    expected_shim.setdefault("clippy", {})["undocumented_unsafe_blocks"] = "deny"
    manifests = [line.strip() for line in sys.stdin if line.strip()]
    if not manifests:
        problems.append("no workspace members given")
    for manifest in manifests:
        try:
            lints = load(manifest).get("lints")
        except (OSError, tomllib.TOMLDecodeError) as err:
            problems.append(f"{manifest}: cannot parse: {err}")
            continue
        if any(manifest.startswith(s) for s in shims):
            if lints != expected_shim:
                problems.append(
                    f"{manifest}: [lints] must copy [workspace.lints] exactly, with only "
                    'rust.unsafe_code = "deny" and clippy.undocumented_unsafe_blocks = "deny" added'
                )
        elif lints != {"workspace": True}:
            problems.append(
                f"{manifest}: a workspace member must have [lints] workspace = true and nothing else "
                "there (docs/standards.md, Adding a crate)"
            )
    for p in problems:
        print(p)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
