# NIGHT ROTOR - MSX2 test game
# Needs: pasmo, python3. Optional for `make test`: openmsx (with C-BIOS), xvfb.
ROM = dist/nightrotor.rom

all: $(ROM)

build/sprites.inc: assets/sprites.txt tools/mkgfx.py
	@mkdir -p build
	python3 tools/mkgfx.py $< $@

$(ROM): src/main.asm build/sprites.inc
	@mkdir -p dist
	cd src && pasmo main.asm ../$(ROM) ../build/main.sym

run: $(ROM)
	openmsx -machine C-BIOS_MSX2 -cart $(ROM)

test: $(ROM)
	tools/smoke.sh

clean:
	rm -rf build

.PHONY: all run test clean
