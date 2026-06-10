import { describe, expect, it } from 'vitest';
import { BALLOON_RESPAWN, TURRET_HP } from '../world/constants';
import { World } from '../world/world';
import { Helicopter } from './helicopter';
import { Projectile } from './projectiles';
import { Balloon, Bunker, Turret } from './structures';
import { GroundUnit } from './units';

const DT = 1 / 60;

function step(world: World, seconds: number): void {
  const ticks = Math.round(seconds / DT);
  for (let i = 0; i < ticks; i++) world.update(DT);
}

describe('turrets', () => {
  it('fires at enemy ground units in range', () => {
    const world = new World(1);
    const turret = new Turret(1000, 'left', false, world);
    world.turrets.push(turret);
    const tank = new GroundUnit('tank', 'right', 1150, world);
    world.units.push(tank);
    step(world, 2);
    expect(tank.hp).toBeLessThan(tank.maxHp);
  });

  it('fires at enemy helicopters in range', () => {
    const world = new World(1);
    world.turrets.push(new Turret(1000, 'right', false, world));
    const heli = new Helicopter('left', world);
    heli.x = 1100;
    heli.y = 150;
    heli.target = { x: 1100, y: 150 };
    world.helicopters.push(heli);
    step(world, 3);
    expect(heli.hp).toBeLessThan(heli.maxHp);
  });

  it('is disabled (not removed) at zero hp and stops firing', () => {
    const world = new World(1);
    const turret = new Turret(1000, 'right', false, world);
    world.turrets.push(turret);
    world.applyDamage(turret, TURRET_HP);
    expect(turret.dead).toBe(true);
    expect(world.turrets).toContain(turret);
    const tank = new GroundUnit('tank', 'left', 1100, world);
    world.units.push(tank);
    step(world, 2);
    expect(tank.hp).toBe(tank.maxHp);
  });

  it('is claimed and reactivated by an engineer', () => {
    const world = new World(1);
    const turret = new Turret(1000, 'neutral', true, world);
    world.turrets.push(turret);
    world.units.push(new GroundUnit('engineer', 'left', 900, world));
    step(world, 12); // walk + repair 18hp at 6/s
    expect(turret.dead).toBe(false);
    expect(turret.side).toBe('left');
    expect(turret.hp).toBe(turret.maxHp);
    // the engineer is consumed by the job
    expect(world.units.filter((u) => u.type === 'engineer')).toHaveLength(0);
  });
});

describe('bunkers', () => {
  it('is captured by infantry, consuming the soldier', () => {
    const world = new World(1);
    const bunker = new Bunker(1000, 'neutral', world);
    world.bunkers.push(bunker);
    world.units.push(new GroundUnit('infantry', 'left', 950, world));
    step(world, 4);
    expect(bunker.side).toBe('left');
    expect(world.units).toHaveLength(0);
  });

  it('can be destroyed by enemy fire once owned', () => {
    const world = new World(1);
    const bunker = new Bunker(1000, 'left', world);
    world.bunkers.push(bunker);
    world.units.push(new GroundUnit('tank', 'right', 1180, world));
    step(world, 30);
    expect(bunker.dead).toBe(true);
  });
});

describe('balloons', () => {
  function setupBalloon(side: 'left' | 'right' | 'neutral'): { world: World; balloon: Balloon } {
    const world = new World(1);
    const bunker = new Bunker(1000, side, world);
    world.bunkers.push(bunker);
    const balloon = new Balloon(bunker, world);
    world.balloons.push(balloon);
    return { world, balloon };
  }

  it('damages a helicopter on contact and bounces it away', () => {
    const { world, balloon } = setupBalloon('right');
    const heli = new Helicopter('left', world);
    heli.x = balloon.x;
    heli.y = balloon.y + 2;
    heli.target = { x: balloon.x, y: balloon.y + 2 };
    world.helicopters.push(heli);
    world.update(DT);
    expect(heli.hp).toBeLessThan(heli.maxHp);
  });

  it('does not harm friendly helicopters', () => {
    const { world, balloon } = setupBalloon('left');
    const heli = new Helicopter('left', world);
    heli.x = balloon.x;
    heli.y = balloon.y + 2;
    heli.target = { x: balloon.x, y: balloon.y + 2 };
    world.helicopters.push(heli);
    world.update(DT);
    expect(heli.hp).toBe(heli.maxHp);
  });

  it('pops when shot and respawns from a living bunker', () => {
    const { world, balloon } = setupBalloon('right');
    world.projectiles.push(
      new Projectile('bullet', 'left', balloon.x - 30, balloon.y + balloon.h / 2, 400, 0, 3),
    );
    step(world, 0.5);
    expect(balloon.dead).toBe(true);
    step(world, BALLOON_RESPAWN + 1);
    expect(balloon.dead).toBe(false);
    expect(balloon.hp).toBe(balloon.maxHp);
  });
});
