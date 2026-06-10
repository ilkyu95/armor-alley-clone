import { describe, expect, it } from 'vitest';
import { HELI_FUEL, MAX_ALTITUDE, PAD_X } from '../world/constants';
import { World } from '../world/world';
import { Helicopter } from './helicopter';
import { GroundUnit } from './units';

const DT = 1 / 60;

function setup(): { world: World; heli: Helicopter } {
  const world = new World(1);
  const heli = new Helicopter('left', world);
  world.helicopters.push(heli);
  return { world, heli };
}

function step(world: World, seconds: number): void {
  const ticks = Math.round(seconds / DT);
  for (let i = 0; i < ticks; i++) world.update(DT);
}

describe('helicopter flight', () => {
  it('flies toward the mouse target', () => {
    const { world, heli } = setup();
    heli.target = { x: heli.x + 600, y: 200 };
    step(world, 3);
    expect(heli.x).toBeGreaterThan(PAD_X.left + 200);
    expect(heli.y).toBeGreaterThan(100);
    expect(heli.facing).toBe(1);
  });

  it('burns fuel while airborne and refuels on the pad', () => {
    const { world, heli } = setup();
    heli.target = { x: heli.x, y: 300 };
    step(world, 5);
    const burned = heli.fuel;
    expect(burned).toBeLessThan(HELI_FUEL);

    heli.target = { x: PAD_X.left, y: 0 };
    step(world, 8); // descend, land, sit on pad
    expect(heli.landed).toBe(true);
    expect(heli.fuel).toBeGreaterThan(burned);
  });

  it('clamps altitude to the ceiling', () => {
    const { world, heli } = setup();
    heli.target = { x: heli.x, y: MAX_ALTITUDE * 5 };
    step(world, 10);
    expect(heli.y).toBeLessThanOrEqual(MAX_ALTITUDE);
  });

  it('crashes when destroyed and respawns with full supplies', () => {
    const { world, heli } = setup();
    heli.target = { x: 2000, y: 200 };
    step(world, 2);
    heli.ammo = 3;
    world.applyDamage(heli, 999);
    expect(heli.dead).toBe(true);
    step(world, 3.5);
    expect(heli.dead).toBe(false);
    expect(heli.x).toBe(PAD_X.left);
    expect(heli.ammo).toBe(64);
    expect(heli.hp).toBe(heli.maxHp);
  });
});

describe('helicopter weapons', () => {
  it('fires the gun while airborne, consuming ammo', () => {
    const { world, heli } = setup();
    heli.target = { x: heli.x, y: 150 };
    step(world, 2);
    heli.firingGun = true;
    step(world, 1);
    expect(heli.ammo).toBeLessThan(64);
    expect(world.projectiles.some((p) => p.kind === 'bullet')).toBe(true);
  });

  it('is engaged by enemy missile launchers in range', () => {
    const { world, heli } = setup();
    heli.target = { x: 3000, y: 200 };
    step(world, 12); // fly into launcher range and loiter
    world.units.push(new GroundUnit('missileLauncher', 'right', heli.x + 200, world));
    step(world, 4);
    expect(heli.hp < heli.maxHp || heli.dead).toBe(true);
  });

  it('reports failure when firing a missile with no target', () => {
    const { world, heli } = setup();
    heli.target = { x: heli.x, y: 150 };
    step(world, 2);
    heli.requestMissile = true;
    world.update(DT);
    expect(heli.missileFailed).toBe(true);
    expect(heli.missiles).toBe(2);
  });

  it('locks onto a nearby enemy and the missile damages it', () => {
    const { world, heli } = setup();
    heli.target = { x: 1000, y: 150 };
    step(world, 6);
    const tank = new GroundUnit('tank', 'right', heli.x + 400, world);
    world.units.push(tank);
    heli.requestMissile = true;
    world.update(DT);
    expect(heli.missiles).toBe(1);
    step(world, 5);
    expect(tank.hp < tank.maxHp || tank.dead).toBe(true);
  });

  it('drops a paratrooper that lands as friendly infantry', () => {
    const { world, heli } = setup();
    heli.target = { x: 1500, y: 250 };
    step(world, 8);
    expect(heli.y).toBeGreaterThan(40);
    heli.requestTrooper = true;
    world.update(DT);
    expect(heli.men).toBe(4);
    expect(world.projectiles.some((p) => p.kind === 'paratrooper')).toBe(true);
    step(world, 10);
    const infantry = world.units.filter((u) => u.type === 'infantry' && u.side === 'left');
    expect(infantry).toHaveLength(1);
  });
});
