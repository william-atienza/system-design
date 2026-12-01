#!/usr/bin/env python3
"""Print the exports and imports of a WebAssembly module (P0-50 export gate).

Usage: wasm-exports.py MODULE.wasm
Prints `export <name>` and `import <module>.<name>` lines, sorted. Reads the binary format
directly (magic, version, then sections; imports are section 2 and exports section 7),
so the gate needs no extra tool. Exits 1 on a malformed module.
"""
import sys


def leb(data, pos):
    result = shift = 0
    while True:
        if pos >= len(data) or shift > 35:
            raise ValueError("bad LEB128")
        byte = data[pos]
        pos += 1
        result |= (byte & 0x7F) << shift
        shift += 7
        if not byte & 0x80:
            return result, pos


def name(data, p):
    length, p = leb(data, p)
    if p + length > len(data):
        raise ValueError("name runs past the end")
    return data[p : p + length].decode("utf-8"), p + length


def skip_import_desc(data, p):
    kind = data[p]
    p += 1
    if kind == 0:  # function: type index
        return leb(data, p)[1]
    if kind == 1:  # table: reftype, limits
        p += 1
    if kind in (1, 2):  # limits
        flags = data[p]
        p = leb(data, p + 1)[1]
        return leb(data, p)[1] if flags & 1 else p
    if kind == 3:  # global: valtype, mutability
        return p + 2
    if kind == 4:  # tag: attribute, type index
        return leb(data, p + 1)[1]
    raise ValueError(f"unknown import kind {kind}")


def entries(data):
    if data[:8] != b"\0asm\x01\0\0\0":
        raise ValueError("not a WebAssembly 1.0 module")
    pos, names = 8, []
    while pos < len(data):
        section = data[pos]
        size, pos = leb(data, pos + 1)
        end = pos + size
        if end > len(data):
            raise ValueError("section runs past the end")
        if section == 2:
            count, p = leb(data, pos)
            for _ in range(count):
                module, p = name(data, p)
                field, p = name(data, p)
                names.append(f"import {module}.{field}")
                p = skip_import_desc(data, p)
            if p != end:
                raise ValueError("import section size mismatch")
        if section == 7:
            count, p = leb(data, pos)
            for _ in range(count):
                export, p = name(data, p)
                names.append(f"export {export}")
                p += 1  # kind byte
                _, p = leb(data, p)  # index
            if p != end:
                raise ValueError("export section size mismatch")
        pos = end
    return names


if __name__ == "__main__":
    try:
        with open(sys.argv[1], "rb") as f:
            print("\n".join(sorted(entries(f.read()))))
    except (OSError, ValueError, IndexError, UnicodeDecodeError) as err:
        print(f"wasm-exports.py: {err}", file=sys.stderr)
        sys.exit(1)
