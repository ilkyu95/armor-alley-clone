import { Rng } from '../core/rng';
import { Helicopter } from '../entities/helicopter';
import { Projectile } from '../entities/projectiles';
import { GroundUnit } from '../entities/units';
import {
  BUILD_TIME,
  FUND_INTERVAL,
  INFANTRY_SQUAD_SIZE,
  PRICES,
  STARTING_FUNDS,
  UNIT_SPAWN_X,
  type Side,
  type UnitType,
} from './constants';
import type { Damageable } from './types';

export interface BuildOrder {
  type: UnitType;
  /** Units still to spawn from this order (infantry squads spawn one man at a time). */
  count: number;
  timeLeft: number;
}

export interface Explosion {
  x: number;
  y: number;
  radius: number;
  age: number;
  duration: number;
}

export type GameStatus = 'playing' | 'leftWins' | 'rightWins';

export class World {
  rng: Rng;
  time = 0;
  status: GameStatus = 'playing';

  funds: Record<Side, number> = { left: STARTING_FUNDS, right: STARTING_FUNDS };
  private fundTimer: Record<Side, number> = { left: 0, right: 0 };
  queues: Record<Side, BuildOrder[]> = { left: [], right: [] };

  units: GroundUnit[] = [];
  projectiles: Projectile[] = [];
  helicopters: Helicopter[] = [];
  explosions: Explosion[] = [];

  private idCounter = 1;

  constructor(seed: number) {
    this.rng = new Rng(seed);
  }

  nextId(): number {
    return this.idCounter++;
  }

  /** Queues a unit order. Returns false (and charges nothing) if funds are short. */
  order(side: Side, type: UnitType): boolean {
    if (this.status !== 'playing') return false;
    const price = PRICES[type];
    if (this.funds[side] < price) return false;
    this.funds[side] -= price;
    this.queues[side].push({
      type,
      count: type === 'infantry' ? INFANTRY_SQUAD_SIZE : 1,
      timeLeft: BUILD_TIME[type],
    });
    return true;
  }

  update(dt: number): void {
    if (this.status !== 'playing') return;
    this.time += dt;

    for (const side of ['left', 'right'] as Side[]) {
      this.fundTimer[side] += dt;
      while (this.fundTimer[side] >= FUND_INTERVAL) {
        this.fundTimer[side] -= FUND_INTERVAL;
        this.funds[side]++;
      }
      this.updateQueue(side, dt);
    }

    for (const u of this.units) u.update(this, dt);
    for (const h of this.helicopters) h.update(this, dt);
    for (const p of this.projectiles) {
      p.update(this, dt);
      if (p.landed) {
        this.units.push(new GroundUnit('infantry', p.side, p.x, this));
      }
    }

    for (const e of this.explosions) e.age += dt;

    this.units = this.units.filter((u) => !u.dead);
    this.projectiles = this.projectiles.filter((p) => !p.dead);
    this.explosions = this.explosions.filter((e) => e.age < e.duration);
  }

  private updateQueue(side: Side, dt: number): void {
    const queue = this.queues[side];
    if (queue.length === 0) return;
    const order = queue[0];
    order.timeLeft -= dt;
    if (order.timeLeft > 0) return;
    this.units.push(new GroundUnit(order.type, side, UNIT_SPAWN_X[side] + this.rng.range(-8, 8), this));
    order.count--;
    if (order.count <= 0) queue.shift();
    else order.timeLeft = BUILD_TIME[order.type];
  }

  /** All living damageable entities opposing `side`. */
  enemiesOf(side: Side): Damageable[] {
    const result: Damageable[] = [];
    for (const u of this.units) if (u.side !== side && !u.dead) result.push(u);
    for (const h of this.helicopters) if (h.side !== side && !h.dead) result.push(h);
    return result;
  }

  findById(id: number | null): Damageable | null {
    if (id === null) return null;
    return (
      this.units.find((u) => u.id === id) ?? this.helicopters.find((h) => h.id === id) ?? null
    );
  }

  applyDamage(target: Damageable, amount: number): void {
    if (target.dead) return;
    target.hp -= amount;
    if (target.hp <= 0) {
      if (target instanceof Helicopter) {
        target.crash(this);
      } else {
        target.dead = true;
        this.addExplosion(target.x, target.y + target.h / 2, 22);
      }
    }
  }

  addExplosion(x: number, y: number, radius: number): void {
    this.explosions.push({ x, y, radius, age: 0, duration: 0.5 });
  }

  declareWinner(side: Side): void {
    if (this.status === 'playing') {
      this.status = side === 'left' ? 'leftWins' : 'rightWins';
    }
  }
}
