import { describe, expect, it } from 'vitest';
import { GroundUnit } from '../entities/units';
import { BASE_X, BUILD_TIME, INFANTRY_SQUAD_SIZE, PRICES, STARTING_FUNDS } from './constants';
import { World } from './world';

const DT = 1 / 60;

function step(world: World, seconds: number): void {
  const ticks = Math.round(seconds / DT);
  for (let i = 0; i < ticks; i++) world.update(DT);
}

describe('economy and build queue', () => {
  it('charges funds when ordering and rejects insufficient funds', () => {
    const world = new World(1);
    expect(world.order('left', 'tank')).toBe(true);
    expect(world.funds.left).toBe(STARTING_FUNDS - PRICES.tank);
    expect(world.order('left', 'infantry')).toBe(false); // 4 left, infantry costs 5
    expect(world.funds.left).toBe(STARTING_FUNDS - PRICES.tank);
  });

  it('spawns a tank after its build time', () => {
    const world = new World(1);
    world.order('left', 'tank');
    step(world, BUILD_TIME.tank - 0.2);
    expect(world.units).toHaveLength(0);
    step(world, 0.4);
    expect(world.units).toHaveLength(1);
    expect(world.units[0].type).toBe('tank');
    expect(world.units[0].side).toBe('left');
  });

  it('spawns a full infantry squad one soldier at a time', () => {
    const world = new World(1);
    world.order('left', 'infantry');
    step(world, BUILD_TIME.infantry * INFANTRY_SQUAD_SIZE + 0.5);
    expect(world.units.filter((u) => u.type === 'infantry')).toHaveLength(INFANTRY_SQUAD_SIZE);
  });

  it('accrues funds over time for both sides', () => {
    const world = new World(1);
    step(world, 3.3); // two FUND_INTERVALs (1.6s)
    expect(world.funds.left).toBe(STARTING_FUNDS + 2);
    expect(world.funds.right).toBe(STARTING_FUNDS + 2);
  });
});

describe('win condition', () => {
  it('left wins when its van reaches the enemy base', () => {
    const world = new World(1);
    world.units.push(new GroundUnit('van', 'left', BASE_X.right - 100, world));
    step(world, 2);
    expect(world.status).toBe('leftWins');
  });

  it('right wins when its van reaches the player base', () => {
    const world = new World(1);
    world.units.push(new GroundUnit('van', 'right', BASE_X.left + 100, world));
    step(world, 2);
    expect(world.status).toBe('rightWins');
  });

  it('freezes the world after a winner is declared', () => {
    const world = new World(1);
    world.units.push(new GroundUnit('van', 'left', BASE_X.right - 70, world));
    step(world, 1);
    expect(world.status).toBe('leftWins');
    const t = world.time;
    step(world, 1);
    expect(world.time).toBe(t);
  });
});

describe('ground combat', () => {
  it('tanks in range stop and exchange fire', () => {
    const world = new World(1);
    const left = new GroundUnit('tank', 'left', 1000, world);
    const right = new GroundUnit('tank', 'right', 1200, world);
    world.units.push(left, right);
    step(world, 3);
    // both stopped (positions barely moved) and at least one shell has landed
    expect(Math.abs(left.x - 1000)).toBeLessThan(5);
    expect(Math.abs(right.x - 1200)).toBeLessThan(5);
    expect(left.hp < left.maxHp || right.hp < right.maxHp).toBe(true);
  });

  it('a tank duel eventually destroys a unit', () => {
    const world = new World(1);
    world.units.push(new GroundUnit('tank', 'left', 1000, world));
    world.units.push(new GroundUnit('tank', 'right', 1200, world));
    step(world, 15);
    expect(world.units.length).toBeLessThan(2);
  });

  it('vans do not fight and keep advancing', () => {
    const world = new World(1);
    const van = new GroundUnit('van', 'left', 4000, world);
    world.units.push(van);
    world.units.push(new GroundUnit('tank', 'right', 4100, world));
    step(world, 1);
    expect(van.x).toBeGreaterThan(4000);
  });
});
