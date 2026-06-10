import { Rng } from '../core/rng';
import { Helicopter } from '../entities/helicopter';
import { Projectile } from '../entities/projectiles';
import { Balloon, Bunker, Turret } from '../entities/structures';
import { GroundUnit } from '../entities/units';
import {
  BALLOON_CONTACT_COOLDOWN,
  BALLOON_DAMAGE,
  BUILD_TIME,
  DIFFICULTY,
  ENGINEER_SQUAD_SIZE,
  FUND_INTERVAL,
  INFANTRY_SQUAD_SIZE,
  MAP_BUNKER_X,
  MAP_TURRETS,
  PRICES,
  STARTING_FUNDS,
  UNIT_SPAWN_X,
  enemyOf,
  type Difficulty,
  type DifficultyParams,
  type Side,
  type UnitType,
} from './constants';
import type { Damageable } from './types';

export interface BuildOrder {
  type: UnitType;
  /** Units still to spawn from this order (squads spawn one man at a time). */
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

export type GameEventType =
  | 'explosion'
  | 'gun'
  | 'bomb'
  | 'missile'
  | 'pop'
  | 'capture'
  | 'repair'
  | 'build'
  | 'win';

export interface GameEvent {
  type: GameEventType;
  x: number;
  y: number;
}

export class World {
  rng: Rng;
  time = 0;
  status: GameStatus = 'playing';
  difficulty: DifficultyParams;

  funds: Record<Side, number> = { left: STARTING_FUNDS, right: STARTING_FUNDS };
  private fundTimer: Record<Side, number> = { left: 0, right: 0 };
  queues: Record<Side, BuildOrder[]> = { left: [], right: [] };

  units: GroundUnit[] = [];
  projectiles: Projectile[] = [];
  helicopters: Helicopter[] = [];
  bunkers: Bunker[] = [];
  turrets: Turret[] = [];
  balloons: Balloon[] = [];
  explosions: Explosion[] = [];
  events: GameEvent[] = [];

  private idCounter = 1;

  constructor(seed: number, difficulty: Difficulty = 'normal') {
    this.rng = new Rng(seed);
    this.difficulty = DIFFICULTY[difficulty];
  }

  /** Places the default battlefield structures. Tests may skip this. */
  loadMap(): void {
    for (const x of MAP_BUNKER_X) {
      const bunker = new Bunker(x, 'neutral', this);
      this.bunkers.push(bunker);
      this.balloons.push(new Balloon(bunker, this));
    }
    for (const t of MAP_TURRETS) {
      this.turrets.push(new Turret(t.x, t.side, t.disabled, this));
    }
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
    const count =
      type === 'infantry' ? INFANTRY_SQUAD_SIZE : type === 'engineer' ? ENGINEER_SQUAD_SIZE : 1;
    this.queues[side].push({ type, count, timeLeft: BUILD_TIME[type] });
    return true;
  }

  update(dt: number): void {
    if (this.status !== 'playing') return;
    this.time += dt;

    for (const side of ['left', 'right'] as Side[]) {
      const rate = side === 'right' ? this.difficulty.enemyFundsMult : 1;
      this.fundTimer[side] += dt * rate;
      while (this.fundTimer[side] >= FUND_INTERVAL) {
        this.fundTimer[side] -= FUND_INTERVAL;
        this.funds[side]++;
      }
      this.updateQueue(side, dt);
    }

    for (const u of this.units) u.update(this, dt);
    for (const h of this.helicopters) h.update(this, dt);
    for (const t of this.turrets) t.update(this, dt);
    for (const b of this.balloons) b.update(this, dt);
    this.checkBalloonContacts();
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
    this.events.push({ type: 'build', x: UNIT_SPAWN_X[side], y: 0 });
    order.count--;
    if (order.count <= 0) queue.shift();
    else order.timeLeft = BUILD_TIME[order.type];
  }

  /** Helicopters tangling with hostile balloons take damage and bounce off. */
  private checkBalloonContacts(): void {
    for (const h of this.helicopters) {
      if (h.dead) continue;
      for (const b of this.balloons) {
        if (b.dead || b.side === h.side || b.contactCooldown > 0) continue;
        const overlapX = Math.abs(b.x - h.x) < (b.w + h.w) / 2;
        const overlapY = h.y < b.y + b.h && h.y + h.h > b.y;
        if (overlapX && overlapY) {
          b.contactCooldown = BALLOON_CONTACT_COOLDOWN;
          this.applyDamage(h, BALLOON_DAMAGE);
          h.vx = -h.vx * 0.9 + Math.sign(h.x - b.x) * 40; // bounce away
          h.vy = Math.min(h.vy, -30);
          this.addExplosion(h.x, h.y + h.h / 2, 10);
        }
      }
    }
  }

  /** All living mobile combat targets opposing `side` (for AI and missile lock). */
  enemiesOf(side: Side | 'neutral'): Damageable[] {
    const result: Damageable[] = [];
    for (const u of this.units) if (u.side !== side && !u.dead) result.push(u);
    for (const h of this.helicopters) if (h.side !== side && !h.dead) result.push(h);
    return result;
  }

  /** Everything a projectile fired by `side` can collide with. */
  hittablesFor(side: Side): Damageable[] {
    const result = this.enemiesOf(side);
    const hostile = enemyOf(side);
    for (const t of this.turrets) if (t.side === hostile && !t.dead) result.push(t);
    for (const b of this.bunkers) if (b.side === hostile && !b.dead) result.push(b);
    for (const bl of this.balloons) if (bl.side !== side && !bl.dead) result.push(bl);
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
    if (target.hp > 0) return;
    target.hp = 0;
    if (target instanceof Helicopter) {
      target.crash(this);
    } else if (target instanceof Balloon) {
      target.pop();
      this.events.push({ type: 'pop', x: target.x, y: target.y });
    } else if (target instanceof Turret) {
      target.dead = true; // disabled, repairable by engineers
      this.addExplosion(target.x, target.h / 2, 18);
    } else {
      target.dead = true;
      this.addExplosion(target.x, target.y + target.h / 2, 22);
    }
  }

  addExplosion(x: number, y: number, radius: number): void {
    this.explosions.push({ x, y, radius, age: 0, duration: 0.5 });
    this.events.push({ type: 'explosion', x, y });
  }

  declareWinner(side: Side): void {
    if (this.status === 'playing') {
      this.status = side === 'left' ? 'leftWins' : 'rightWins';
      this.events.push({ type: 'win', x: 0, y: 0 });
    }
  }

  drainEvents(): GameEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }
}
