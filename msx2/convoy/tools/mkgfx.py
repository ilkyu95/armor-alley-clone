#!/usr/bin/env python3
"""Build src-generated graphics (build/gfx.c, build/gfx.h) for IRON CONVOY.

Sprites: 16x16 ASCII art, one colour per row (V9938 sprite mode 2).
  '.' transparent, hex digit = palette index, 'T' = team colour.
  A "mirror" flag also emits the horizontally flipped pattern (NAME + 4).
Blocks: SCREEN 5 bitmaps for structures, drawn here with rectangles.
  Team-coloured pixels are stored as nibble 0 and replaced at upload time.
"""
import sys

TEAM = 0xFF          # colour-table marker for "team colour"
BG = 4               # hill colour behind every structure
T = 0                # team placeholder nibble in blocks

def load_sprites(path):
    sprites, name, flags, rows = [], None, [], []
    for raw in open(path, encoding="ascii"):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("@"):
            if name:
                sprites.append((name, flags, rows))
            parts = line[1:].split()
            name, flags, rows = parts[0], parts[1:], []
        else:
            rows.append(line)
    sprites.append((name, flags, rows))
    return sprites

def pattern(rows):
    left, right = [], []
    for r in rows:
        bits = int("".join("0" if c == "." else "1" for c in r), 2)
        left.append(bits >> 8)
        right.append(bits & 0xFF)
    return left + right

def colours(name, rows):
    out = []
    for y, r in enumerate(rows):
        used = set(r) - {"."}
        if len(used) > 1:
            sys.exit(f"{name} row {y}: more than one colour in a row")
        c = used.pop() if used else None
        out.append(None if c is None else TEAM if c == "T" else int(c, 16))
    prev = next((c for c in out if c is not None), 15)
    for y in range(16):
        if out[y] is None:
            out[y] = prev
        prev = out[y]
    return out

class Block:
    def __init__(self, name, w, h):
        self.name, self.w, self.h = name, w, h
        self.px = [[BG] * w for _ in range(h)]
    def rect(self, x0, y0, x1, y1, c):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.px[y][x] = c
    def data(self):
        out = []
        for row in self.px:
            for x in range(0, self.w, 2):
                out.append(row[x] << 4 | row[x + 1])
        return out

def make_blocks():
    """All blocks carry an 8 px margin of background on both sides."""
    blocks = []

    b = Block("BUNKER", 48, 16)
    b.rect(8, 7, 39, 15, 14)
    b.rect(10, 6, 37, 6, 12)
    b.rect(8, 7, 39, 7, 12)
    b.rect(13, 10, 34, 11, 1)        # firing slit
    b.rect(8, 15, 39, 15, 1)
    b.rect(23, 0, 23, 5, 15)         # flag pole
    b.rect(24, 0, 30, 3, T)          # flag
    blocks.append(b)

    b = Block("RUBBLE", 48, 16)
    b.rect(9, 13, 38, 15, 14)
    b.rect(12, 11, 20, 12, 14)
    b.rect(26, 10, 33, 12, 14)
    b.rect(15, 12, 17, 12, 1)
    b.rect(28, 11, 30, 11, 1)
    blocks.append(b)

    b = Block("TURRET", 32, 16)
    b.rect(11, 11, 20, 15, 14)       # pedestal
    b.rect(11, 11, 20, 11, 12)
    b.rect(10, 6, 21, 10, T)         # gun housing
    b.rect(12, 5, 19, 5, T)
    b.rect(14, 2, 17, 4, 12)         # twin barrels
    b.rect(15, 0, 16, 1, 12)
    blocks.append(b)

    b = Block("BASE", 48, 24)
    b.rect(8, 6, 39, 23, 14)
    b.rect(8, 4, 39, 6, T)           # roof stripe
    b.rect(8, 7, 39, 7, 12)
    for wx in (11, 18, 25, 32):
        b.rect(wx, 10, wx + 3, 13, 13)   # lit windows
    b.rect(20, 16, 27, 23, 1)        # hangar door
    b.rect(30, 0, 30, 3, 15)         # antenna
    blocks.append(b)

    b = Block("PAD", 48, 8)
    b.rect(8, 5, 39, 7, 12)
    b.rect(8, 4, 39, 4, T)
    b.rect(8, 7, 39, 7, 14)
    for lx in (10, 23, 36):
        b.rect(lx, 2, lx + 1, 3, 13)     # landing lights
    blocks.append(b)
    return blocks

# ---- MSX1 (TMS9918) -------------------------------------------------------
# our palette index -> TMS9918 colour; "T" stays symbolic until the variant
TMS = {0: 1, 1: 1, 2: 4, 3: 5, 4: 4, 5: 6, 12: 15, 13: 11, 14: 14, 15: 15}
TMS_TEAM = (3, 9, 14)            # left, right, neutral
TMS_BG = 4                       # the hills' dark blue behind the structures

def mono_colour(cols):
    """One TMS colour for a whole sprite: the team colour if it has any."""
    if TEAM in cols:
        return TEAM
    best = max(set(cols), key=cols.count)
    return {10: 3, 11: 9}.get(best, TMS.get(best, 15))

def strip_data(block, team):
    """Pre-shifted SCREEN 2 data for a structure without its 8 px margins:
    4 shifts (0, 2, 4, 6 px), (w - 16)/8 + 1 tile columns, h bytes per
    column. Each 8x1 cell gets its two most common colours; anything else
    is drawn in the foreground one."""
    pats, cols = [], []
    ncol = (block.w - 16) // 8 + 1
    for shift in (0, 2, 4, 6):
        rows = [[BG] * shift + r[8:-8] + [BG] * (8 - shift) for r in block.px]
        for c in range(ncol):
            for r in rows:
                cell = r[c * 8:c * 8 + 8]
                kinds = sorted(set(cell), key=lambda k: (-cell.count(k), k))
                # keep the hill colour as background whenever the cell allows it
                bg = BG if BG in kinds or len(kinds) < 2 else kinds[1]
                fg = next(k for k in kinds + [15] if k != bg)
                pats.append(int("".join("0" if k == bg else "1" for k in cell), 2))
                tms = lambda k: TMS_BG if k == BG else TMS_TEAM[team] if k == T else TMS[k]
                cols.append(tms(fg) << 4 | tms(bg))
    return pats, cols

def carray(values, per=16):
    lines = []
    for i in range(0, len(values), per):
        lines.append("\t" + ",".join(f"0x{v:02X}" for v in values[i:i + per]) + ",")
    return "\n".join(lines)

def main(src, out_c, out_h):
    sprites = load_sprites(src)
    h = ["/* generated by tools/mkgfx.py - do not edit */", "#ifndef GFX_H", "#define GFX_H",
         '#include "hw.h"', ""]
    c = ["/* generated by tools/mkgfx.py - do not edit */", '#include "gfx.h"', ""]
    pats, cols, n = [], [], 0
    for ci, (name, flags, rows) in enumerate(sprites):
        if len(rows) != 16 or any(len(r) != 16 for r in rows):
            sys.exit(f"{name}: sprite must be 16x16")
        h.append(f"#define P_{name} {n * 4}")
        h.append(f"#define C_{name} {ci}")
        pats += pattern(rows)
        n += 1
        if "mirror" in flags:
            pats += pattern([r[::-1] for r in rows])
            n += 1
        cols += colours(name, rows)
    if n > 64:
        sys.exit("more than 64 sprite patterns")
    h += ["", f"#define SPR_BYTES {len(pats)}", "extern const u8 spr_patterns[];",
          "extern const u8 spr_colors[][16];", "extern const u8 spr_col1[];", ""]
    c += ["const u8 spr_patterns[] = {", carray(pats), "};", "",
          f"const u8 spr_colors[][16] = {{"]
    for i in range(0, len(cols), 16):
        c.append("\t{" + ",".join(f"0x{v:02X}" for v in cols[i:i + 16]) + "},")
    c += ["};", ""]
    mono = [mono_colour(cols[i:i + 16]) for i in range(0, len(cols), 16)]
    c[-1:] = ["", "#if TARGET == 1", "const u8 spr_col1[] = {" +
              ",".join(f"0x{v:02X}" for v in mono) + "};", "#endif", ""]

    blocks = make_blocks()
    data, table = [], []
    for i, b in enumerate(blocks):
        h.append(f"#define B_{b.name} {i}")
        table.append(f"\t{{{len(data)}, {b.w // 2}, {b.h}}},")
        data += b.data()
    h += ["", "typedef struct { u16 offset; u8 wbytes, h; } Blk;",
          "extern const Blk blks[];", "extern const u8 blk_data[];", "",
          "/* MSX1: pre-shifted tile data, one entry per (block, team) */",
          "typedef struct { u16 pat, col; u8 ncol, h; } Strip;",
          "extern const Strip strips[];", "extern const u8 strip_bytes[];"]
    # every block for the left, right and neutral team: strip index = block * 3 + team
    sbytes, stable = [], []
    for b in blocks:
        pat_at = None
        for team in range(3):
            p1, c1 = strip_data(b, team)
            if pat_at is None:
                pat_at = len(sbytes)
                sbytes += p1
            col_at = len(sbytes)
            if team and c1 == prev_c:
                col_at = prev_at
            else:
                sbytes += c1
            prev_c, prev_at = c1, col_at
            stable.append(f"\t{{{pat_at}, {col_at}, {(b.w - 16) // 8 + 1}, {b.h}}},")
    h += ["", "#endif"]
    c += ["#if TARGET == 1", "const Strip strips[] = {"] + stable + ["};", "",
          "const u8 strip_bytes[] = {", carray(sbytes), "};", "#else",
          "const Blk blks[] = {"] + table + ["};", "",
          "const u8 blk_data[] = {", carray(data), "};", "#endif"]
    open(out_c, "w").write("\n".join(c) + "\n")
    open(out_h, "w").write("\n".join(h) + "\n")

if __name__ == "__main__":
    main(*sys.argv[1:4])
