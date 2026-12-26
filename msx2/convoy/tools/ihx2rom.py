#!/usr/bin/env python3
"""Convert an Intel HEX file from SDCC into a padded ROM image at 4000h."""
import sys

def main(src, dst, size):
    base, rom, top = 0x4000, bytearray(b"\xff" * size), 0
    for line in open(src):
        if not line.startswith(":"):
            continue
        raw = bytes.fromhex(line[1:].strip())
        n, addr, kind = raw[0], raw[1] << 8 | raw[2], raw[3]
        if kind != 0:
            continue
        off = addr - base
        if off < 0 or off + n > size:
            sys.exit(f"data at {addr:04X}h is outside the ROM (4000h..{base + size - 1:04X}h)")
        rom[off:off + n] = raw[4:4 + n]
        top = max(top, off + n)
    open(dst, "wb").write(rom)
    print(f"{dst}: {top} of {size} bytes used")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]))
