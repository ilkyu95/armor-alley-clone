#!/bin/sh
# Headless smoke test. Screenshots + state log land in build/smoke/.
set -e
cd "$(dirname "$0")/.."
export SMOKE_OUT="$PWD/build/smoke"
rm -rf "$SMOKE_OUT"; mkdir -p "$SMOKE_OUT"
SDL_AUDIODRIVER=dummy xvfb-run -a openmsx -machine C-BIOS_MSX2 \
    -cart dist/convoy.rom -script "${1:-tools/smoke.tcl}" 2>&1 | grep -v -e ALSA -e sequencer -e cmos -e "Screen saved" || true
cat "$SMOKE_OUT/state.txt"
