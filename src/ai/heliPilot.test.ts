import { describe, expect, it } from 'vitest';
import { Helicopter } from '../entities/helicopter';
import { GroundUnit } from '../entities/units';
import { DIFFICULTY, PAD_X } from '../world/constants';
import { World } from '../world/world';
import { HeliPilot } from './heliPilot';

const DT = 1 / 60;

function setup(): { world: World; heli: Helicopter; pilot: HeliPilot } {
  const world = new World(1);
  const heli = new Helicopter('right', world);
  world.helicopters.push(heli);
  const pilot = new HeliPilot(heli, DIFFICULTY.normal);
  return { world, heli, pilot };
}

function step(world: World, pilot: HeliPilot, seconds: number): void {
  const ticks = Math.round(seconds / DT);
  for (let i = 0; i < ticks; i++) {
    pilot.update(world, DT);
    world.update(DT);
  }
}

describe('enemy helicopter pilot', () => {
  it('returns to its pad to resupply when fuel runs low', () => {
    const { world, heli, pilot } = setup();
    heli.x = 4000;
    heli.y = 200;
    heli.fuel = 36; // below the return threshold, enough to make the trip home
    step(world, pilot, 1);
    expect(pilot.state).toBe('resupply');
    // poll: it must land on its own pad (without crashing) within 30s
    let reachedPad = false;
    for (let i = 0; i < 30 * 60 && !reachedPad; i++) {
      pilot.update(world, 1 / 60);
      world.update(1 / 60);
      if (heli.landed && !heli.dead && Math.abs(heli.x - PAD_X.right) < 60) reachedPad = true;
    }
    expect(reachedPad).toBe(true);
  });

  it('strikes advancing enemy ground units (vans prioritized)', () => {
    const { world, heli, pilot } = setup();
    heli.x = 5000;
    heli.y = 200;
    world.units.push(new GroundUnit('van', 'left', 4500, world));
    world.units.push(new GroundUnit('infantry', 'left', 4800, world));
    step(world, pilot, 1);
    expect(pilot.state).toBe('strike');
    const before = heli.bombs;
    step(world, pilot, 20);
    expect(heli.bombs).toBeLessThan(before); // it bombed something
  });

  it('dogfights the player helicopter when no ground targets exist', () => {
    const { world, heli, pilot } = setup();
    heli.x = 4000;
    heli.y = 150;
    heli.bombs = 0; // force it out of strike mode
    const playerHeli = new Helicopter('left', world);
    playerHeli.x = 3600;
    playerHeli.y = 150;
    playerHeli.target = { x: 3600, y: 150 };
    world.helicopters.push(playerHeli);
    step(world, pilot, 2);
    expect(pilot.state).toBe('dogfight');
    // poll: the player heli must take damage at some point (it may be
    // destroyed and respawn at full hp, so a final-state check is racy)
    let damaged = false;
    for (let i = 0; i < 10 * 60 && !damaged; i++) {
      pilot.update(world, 1 / 60);
      world.update(1 / 60);
      if (playerHeli.hp < playerHeli.maxHp || playerHeli.dead) damaged = true;
    }
    expect(damaged).toBe(true);
  });

  it('patrols when nothing is happening', () => {
    const { world, heli, pilot } = setup();
    heli.x = 6000;
    heli.y = 150;
    heli.bombs = 0;
    step(world, pilot, 1);
    expect(pilot.state).toBe('patrol');
  });
});

describe('difficulty', () => {
  it('scales enemy fund accrual', () => {
    const easy = new World(1, 'easy');
    const hard = new World(1, 'hard');
    for (let i = 0; i < 600; i++) {
      easy.update(DT);
      hard.update(DT);
    }
    expect(hard.funds.right).toBeGreaterThan(easy.funds.right);
    expect(hard.funds.left).toBe(easy.funds.left); // player side unaffected
  });
});
