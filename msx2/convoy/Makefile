# IRON CONVOY - three 32K ROMs from one source:
#   dist/convoy-msx1.rom   MSX1  (TMS9918, SCREEN 2)
#   dist/convoy.rom        MSX2  (V9938, SCREEN 5)
#   dist/convoy-msx2p.rom  MSX2+ (V9958 hardware scroll, FM music)
# Needs: sdcc (sdasz80), python3. Optional for `make test`: openmsx, xvfb.
CFLAGS = -mz80 --std-c11 --opt-code-speed -Isrc
ROMS = dist/convoy-msx1.rom dist/convoy.rom dist/convoy-msx2p.rom
SRC = src/game.c src/hw.h src/vid_msx1.h src/vid_msx2.h src/vid_msx2p.h

all: $(ROMS)

dist/convoy-msx1.rom: T = 1
dist/convoy.rom: T = 2
dist/convoy-msx2p.rom: T = 3

# $(1) = target number
define BUILD
build/t$(1)/gfx.c: src/sprites.txt tools/mkgfx.py
	@mkdir -p build/t$(1)
	python3 tools/mkgfx.py src/sprites.txt build/t$(1)/gfx.c build/t$(1)/gfx.h

build/t$(1)/music.c: src/music.txt tools/mkmusic.py
	@mkdir -p build/t$(1)
	python3 tools/mkmusic.py src/music.txt build/t$(1)/music.c build/t$(1)/music.h

build/t$(1)/lib.rel: src/lib.s
	@mkdir -p build/t$(1)
	(echo "TARGET = $(1)"; cat src/lib.s) > build/t$(1)/lib.s
	sdasz80 -g -l -o $$@ build/t$(1)/lib.s

build/t$(1)/crt0.rel: src/crt0.s
	@mkdir -p build/t$(1)
	sdasz80 -g -l -o $$@ $$<

build/t$(1)/game.rel: $(SRC) build/t$(1)/gfx.c build/t$(1)/music.c
	sdcc $(CFLAGS) -DTARGET=$(1) -Ibuild/t$(1) -c -o $$@ src/game.c

build/t$(1)/gfx.rel: build/t$(1)/gfx.c src/hw.h
	sdcc $(CFLAGS) -DTARGET=$(1) -Ibuild/t$(1) -c -o $$@ $$<

build/t$(1)/music.rel: build/t$(1)/music.c src/hw.h
	sdcc $(CFLAGS) -DTARGET=$(1) -Ibuild/t$(1) -c -o $$@ $$<

build/t$(1)/convoy.ihx: build/t$(1)/crt0.rel build/t$(1)/lib.rel build/t$(1)/game.rel build/t$(1)/gfx.rel build/t$(1)/music.rel
	sdcc -mz80 --no-std-crt0 -Wl-u --code-loc 0x4100 --data-loc 0xC000 -o $$@ $$^
endef
$(foreach t,1 2 3,$(eval $(call BUILD,$(t))))

$(ROMS): tools/ihx2rom.py
dist/convoy-msx1.rom: build/t1/convoy.ihx
dist/convoy.rom: build/t2/convoy.ihx
dist/convoy-msx2p.rom: build/t3/convoy.ihx
$(ROMS):
	@mkdir -p dist
	python3 tools/ihx2rom.py build/t$(T)/convoy.ihx $@ 32768

run: dist/convoy.rom
	openmsx -machine C-BIOS_MSX2 -cart dist/convoy.rom
run1: dist/convoy-msx1.rom
	openmsx -machine C-BIOS_MSX1 -cart dist/convoy-msx1.rom
run2p: dist/convoy-msx2p.rom
	openmsx -machine C-BIOS_MSX2+ -cart dist/convoy-msx2p.rom

test: $(ROMS)
	tools/smoke.sh 1
	tools/smoke.sh 2
	tools/smoke.sh 3

clean:
	rm -rf build

.PHONY: all run run1 run2p test clean
