#!/bin/sh
# Headless smoke test. Screenshots + state dump land in build/smoke/.
set -e
cd "$(dirname "$0")/.."
export SMOKE_OUT="$PWD/build/smoke"
rm -rf "$SMOKE_OUT"; mkdir -p "$SMOKE_OUT"
SDL_AUDIODRIVER=dummy xvfb-run -a openmsx -machine C-BIOS_MSX2 \
    -cart dist/nightrotor.rom -script tools/smoke.tcl
cat "$SMOKE_OUT/state.txt"
ls "$SMOKE_OUT"
