#!/bin/sh
# Headless smoke test: tools/smoke.sh [1|2|3] [script.tcl]
# 1 = MSX1, 2 = MSX2 (default), 3 = MSX2+. Screenshots and a state log land
# in build/smoke<target>/.
set -e
cd "$(dirname "$0")/.."
T="${1:-2}"
case "$T" in
    1) MACHINE=C-BIOS_MSX1; ROM=dist/convoy-msx1.rom ;;
    2) MACHINE=C-BIOS_MSX2; ROM=dist/convoy.rom ;;
    3) MACHINE=C-BIOS_MSX2+; ROM=dist/convoy-msx2p.rom ;;
    *) echo "usage: $0 [1|2|3] [script.tcl]"; exit 1 ;;
esac
export SMOKE_OUT="$PWD/build/smoke$T"
rm -rf "$SMOKE_OUT"; mkdir -p "$SMOKE_OUT"
SDL_AUDIODRIVER=dummy xvfb-run -a openmsx -machine "$MACHINE" \
    -cart "$ROM" -script "${2:-tools/smoke.tcl}" 2>&1 | grep -v -e ALSA -e sequencer -e cmos -e "Screen saved" || true
cat "$SMOKE_OUT/state.txt"
