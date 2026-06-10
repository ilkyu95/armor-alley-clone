import { describe, expect, it } from 'vitest';
import { EnemyCommander } from './ai/enemyCommander';
import { HeliPilot } from './ai/heliPilot';
import { Helicopter } from './entities/helicopter';
import { World } from './world/world';

const DT = 1 / 60;

/**
 * AI-vs-AI soak: both sides run a commander and a pilot on the full map.
 * Catches crashes, runaway entity counts, and stalled simulations that
 * per-feature unit tests cannot see.
 */
describe('full game simulation', () => {
  it('runs an AI vs AI match for up to 20 sim-minutes without breaking', { timeout: 60_000 }, () => {
    const world = new World(7, 'normal');
    world.loadMap();
    const leftHeli = new Helicopter('left', world);
    const rightHeli = new Helicopter('right', world);
    world.helicopters.push(leftHeli, rightHeli);
    const actors = [
      new EnemyCommander('left'),
      new EnemyCommander('right'),
      new HeliPilot(leftHeli, world.difficulty),
      new HeliPilot(rightHeli, world.difficulty),
    ];

    const maxTicks = 20 * 60 * 60;
    let ticks = 0;
    while (world.status === 'playing' && ticks < maxTicks) {
      for (const a of actors) a.update(world, DT);
      world.update(DT);
      world.drainEvents(); // keep the event queue from growing unbounded
      ticks++;
      // sanity: nothing leaks without bound (plain checks — expect() per tick is slow)
      if (world.projectiles.length >= 500) throw new Error(`projectile leak at t=${world.time}`);
      if (world.units.length >= 300) throw new Error(`unit leak at t=${world.time}`);
    }

    // the match must actually progress: either someone won, or after 20
    // minutes both economies have clearly been spending (units were built)
    if (world.status === 'playing') {
      expect(world.units.length).toBeGreaterThan(0);
    }
    expect(world.time).toBeGreaterThan(60);
  });
});
