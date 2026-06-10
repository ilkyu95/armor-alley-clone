# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A web-based side-scrolling strategy/action game modeled on Armor Alley (1990). The player flies a helicopter and purchases ground units; the game is won when a friendly van reaches the enemy base. **PLAN.md is the authoritative implementation plan** — read it before starting work. It defines the game mechanics, milestones (M0–M8), and which milestone is current. Work proceeds milestone by milestone; commit per milestone (or smaller coherent steps).

## Commands

```
npm install          # install dependencies
npm run dev          # Vite dev server (manual playtesting)
npm run build        # typecheck (tsc --noEmit) + production build
npm test             # run all tests once (vitest run)
npx vitest run src/core/math.test.ts   # run a single test file
npm run typecheck    # tsc --noEmit only
node scripts/smoke.mjs      # headless browser smoke test (needs `npm run dev` on :5173 + Edge installed)
node scripts/check-dist.mjs # verifies the built dist/index.html works via file://
```

`npm run build` emits a single self-contained `dist/index.html` (vite-plugin-singlefile, `base: './'`).

Tests live next to their source as `*.test.ts`.

## Architecture

Vanilla TypeScript + Canvas 2D, no game engine or runtime dependencies. Key structural rules (see PLAN.md §3 for the full layout under `src/core`, `render/`, `world/`, `entities/`, `ai/`, `ui/`, `audio/`):

- **Fixed timestep**: game logic updates at 60 Hz via an accumulator loop in `src/main.ts`; rendering happens once per `requestAnimationFrame`. Never tie logic to frame rate.
- **Logic/render separation**: entities hold state and `update(dt)` only; all drawing reads world state from the render layer. This keeps game logic DOM-free so it can be unit-tested with Vitest (no jsdom needed for logic tests).
- **Coordinates**: world x runs 0–8000 (friendly base left, enemy base right); the camera converts world→screen and clamps to battlefield bounds.
- **Entity model**: a simple shared base + per-type arrays. Do not introduce a full ECS framework.
- **Randomness**: use the seedable RNG (planned in `src/core`) rather than `Math.random()` so simulations are reproducible in tests.
