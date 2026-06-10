import {
  BASE_X,
  CAPTURE_RANGE,
  ENGINEER_SEARCH_RANGE,
  INFANTRY_DAMAGE,
  INFANTRY_FIRE_INTERVAL,
  INFANTRY_RANGE,
  LAUNCHER_FIRE_INTERVAL,
  LAUNCHER_RANGE,
  TANK_FIRE_INTERVAL,
  TANK_RANGE,
  TANK_SHELL_DAMAGE,
  TANK_SHELL_SPEED,
  TURRET_REPAIR_RATE,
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
import type { Turret } from './structures';
import type { World } from '../world/world';

const UNIT_SIZE: Record<UnitType, { w: number; h: number }> = {
  tank: { w: 36, h: 16 },
  missileLauncher: { w: 30, h: 14 },
  van: { w: 32, h: 16 },
  infantry: { w: 8, h: 14 },
  engineer: { w: 8, h: 14 },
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
      case 'engineer':
        this.updateEngineer(world, dt);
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

  /** Nearest living target within `range` from the given candidates. */
  private nearest<T extends Damageable>(candidates: Iterable<T>, range: number): T | null {
    let best: T | null = null;
    let bestDist = range;
    for (const c of candidates) {
      if (c.dead) continue;
      const d = Math.abs(c.x - this.x);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
  }

  private *groundEnemies(world: World): Iterable<Damageable> {
    for (const u of world.units) if (u.side !== this.side) yield u;
  }

  /** Enemy-owned structures a tank should destroy. */
  private *hostileStructures(world: World): Iterable<Damageable> {
    const hostile = enemyOf(this.side);
    for (const t of world.turrets) if (t.side === hostile && !t.dead) yield t;
    for (const b of world.bunkers) if (b.side === hostile && !b.dead) yield b;
  }

  private updateTank(world: World, dt: number): void {
    const unit = this.nearest(this.groundEnemies(world), TANK_RANGE);
    const structure = this.nearest(this.hostileStructures(world), TANK_RANGE);
    const target =
      unit && structure
        ? Math.abs(unit.x - this.x) <= Math.abs(structure.x - this.x)
          ? unit
          : structure
        : (unit ?? structure);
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
      world.events.push({ type: 'gun', x: this.x, y: 10 });
    }
  }

  private updateInfantry(world: World, dt: number): void {
    // capture an unowned/enemy bunker we are standing next to
    for (const b of world.bunkers) {
      if (!b.dead && b.side !== this.side && Math.abs(b.x - this.x) <= CAPTURE_RANGE) {
        b.side = this.side;
        this.dead = true; // the soldier mans the bunker
        world.events.push({ type: 'capture', x: b.x, y: 0 });
        return;
      }
    }

    const target = this.nearest(this.groundEnemies(world), INFANTRY_RANGE);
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

  private updateEngineer(world: World, dt: number): void {
    const job = this.findEngineerJob(world);
    if (!job) {
      this.advance(dt);
      return;
    }
    if (Math.abs(job.x - this.x) > CAPTURE_RANGE) {
      // walk toward the job site (may be behind us)
      const dir = Math.sign(job.x - this.x);
      this.x += dir * UNIT_SPEED.engineer * dt;
      return;
    }
    // repair: claiming a disabled turret or fixing a friendly one
    job.hp = Math.min(job.maxHp, job.hp + TURRET_REPAIR_RATE * dt);
    if (job.hp >= job.maxHp) {
      if (job.dead) {
        job.dead = false;
        job.side = this.side;
        world.events.push({ type: 'repair', x: job.x, y: 0 });
      }
      this.dead = true; // engineer stays with the repaired turret
    }
  }

  private findEngineerJob(world: World): Turret | null {
    let best: Turret | null = null;
    let bestDist = ENGINEER_SEARCH_RANGE;
    for (const t of world.turrets) {
      const claimable = t.dead; // any disabled turret can be rebuilt and claimed
      const repairable = !t.dead && t.side === this.side && t.hp < t.maxHp;
      if (!claimable && !repairable) continue;
      const d = Math.abs(t.x - this.x);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best;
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
      world.events.push({ type: 'missile', x: this.x, y: this.h });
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
