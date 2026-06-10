import {
  BASE_X,
  INFANTRY_DAMAGE,
  INFANTRY_FIRE_INTERVAL,
  INFANTRY_RANGE,
  LAUNCHER_FIRE_INTERVAL,
  LAUNCHER_RANGE,
  TANK_FIRE_INTERVAL,
  TANK_RANGE,
  TANK_SHELL_DAMAGE,
  TANK_SHELL_SPEED,
  UNIT_HP,
  UNIT_SPEED,
  VAN_WIN_DISTANCE,
  dirOf,
  enemyOf,
  type Side,
  type UnitType,
} from '../world/constants';
import type { Damageable } from '../world/types';
import { Projectile, createMissile } from './projectiles';
import type { World } from '../world/world';

const UNIT_SIZE: Record<UnitType, { w: number; h: number }> = {
  tank: { w: 36, h: 16 },
  missileLauncher: { w: 30, h: 14 },
  van: { w: 32, h: 16 },
  infantry: { w: 8, h: 14 },
};

export class GroundUnit implements Damageable {
  id: number;
  y = 0;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  dead = false;
  private fireCooldown = 0;

  constructor(
    public type: UnitType,
    public side: Side,
    public x: number,
    idSource: { nextId: () => number },
  ) {
    this.id = idSource.nextId();
    this.w = UNIT_SIZE[type].w;
    this.h = UNIT_SIZE[type].h;
    this.hp = this.maxHp = UNIT_HP[type];
  }

  update(world: World, dt: number): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    switch (this.type) {
      case 'tank':
        this.updateTank(world, dt);
        break;
      case 'infantry':
        this.updateInfantry(world, dt);
        break;
      case 'missileLauncher':
        this.updateLauncher(world, dt);
        break;
      case 'van':
        this.updateVan(world, dt);
        break;
    }
  }

  private advance(dt: number): void {
    const dir = dirOf(this.side);
    const limit = BASE_X[enemyOf(this.side)];
    this.x += dir * UNIT_SPEED[this.type] * dt;
    if (dir > 0) this.x = Math.min(this.x, limit);
    else this.x = Math.max(this.x, limit);
  }

  /** Nearest living enemy ground unit within `range`, ahead of or behind us. */
  private nearestGroundEnemy(world: World, range: number): GroundUnit | null {
    let best: GroundUnit | null = null;
    let bestDist = range;
    for (const u of world.units) {
      if (u.dead || u.side === this.side) continue;
      const d = Math.abs(u.x - this.x);
      if (d < bestDist) {
        bestDist = d;
        best = u;
      }
    }
    return best;
  }

  private updateTank(world: World, dt: number): void {
    const target = this.nearestGroundEnemy(world, TANK_RANGE);
    if (!target) {
      this.advance(dt);
      return;
    }
    if (this.fireCooldown <= 0) {
      this.fireCooldown = TANK_FIRE_INTERVAL;
      const dir = Math.sign(target.x - this.x) || dirOf(this.side);
      world.projectiles.push(
        new Projectile('shell', this.side, this.x + dir * 20, 10, dir * TANK_SHELL_SPEED, 0, TANK_SHELL_DAMAGE),
      );
    }
  }

  private updateInfantry(world: World, dt: number): void {
    const target = this.nearestGroundEnemy(world, INFANTRY_RANGE);
    if (!target) {
      this.advance(dt);
      return;
    }
    if (this.fireCooldown <= 0) {
      this.fireCooldown = INFANTRY_FIRE_INTERVAL;
      const dir = Math.sign(target.x - this.x) || dirOf(this.side);
      world.projectiles.push(new Projectile('bullet', this.side, this.x + dir * 6, 8, dir * 380, 0, INFANTRY_DAMAGE));
    }
  }

  private updateLauncher(world: World, dt: number): void {
    // anti-air only: stops to engage enemy helicopters in range
    const heli = world.helicopters.find(
      (h) => h.side !== this.side && !h.dead && h.y > 5 && Math.abs(h.x - this.x) < LAUNCHER_RANGE,
    );
    if (!heli) {
      this.advance(dt);
      return;
    }
    if (this.fireCooldown <= 0) {
      this.fireCooldown = LAUNCHER_FIRE_INTERVAL;
      world.projectiles.push(createMissile(this.side, this.x, this.h + 2, heli));
    }
  }

  private updateVan(world: World, dt: number): void {
    this.advance(dt);
    const goal = BASE_X[enemyOf(this.side)];
    if (Math.abs(this.x - goal) <= VAN_WIN_DISTANCE) {
      world.declareWinner(this.side);
    }
  }
}
