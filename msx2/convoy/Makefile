# IRON CONVOY - MSX2 port (32K ROM)
# Needs: sdcc (sdasz80), python3. Optional for `make test`: openmsx, xvfb.
ROM = dist/convoy.rom
CFLAGS = -mz80 --std-c11 --opt-code-speed -Isrc -Ibuild
OBJS = build/crt0.rel build/lib.rel build/game.rel build/gfx.rel build/music.rel

all: $(ROM)

build/gfx.c build/gfx.h: src/sprites.txt tools/mkgfx.py
	@mkdir -p build
	python3 tools/mkgfx.py src/sprites.txt build/gfx.c build/gfx.h

build/music.c build/music.h: src/music.txt tools/mkmusic.py
	@mkdir -p build
	python3 tools/mkmusic.py src/music.txt build/music.c build/music.h

build/%.rel: src/%.s
	@mkdir -p build
	sdasz80 -g -l -o $@ $<

build/game.rel: src/game.c src/hw.h build/gfx.h build/music.h
	sdcc $(CFLAGS) -c -o $@ $<

build/gfx.rel: build/gfx.c src/hw.h
	sdcc $(CFLAGS) -c -o $@ $<

build/music.rel: build/music.c src/hw.h
	sdcc $(CFLAGS) -c -o $@ $<

$(ROM): $(OBJS) tools/ihx2rom.py
	@mkdir -p dist
	sdcc -mz80 --no-std-crt0 -Wl-u --code-loc 0x4100 --data-loc 0xC000 -o build/convoy.ihx $(OBJS)
	python3 tools/ihx2rom.py build/convoy.ihx $(ROM) 32768

run: $(ROM)
	openmsx -machine C-BIOS_MSX2 -cart $(ROM)

test: $(ROM)
	tools/smoke.sh

clean:
	rm -rf build

.PHONY: all run test clean
