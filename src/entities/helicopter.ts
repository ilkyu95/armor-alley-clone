import { clamp } from '../core/math';
import {
  BOMB_DAMAGE,
  BULLET_SPEED,
  HELI_AMMO,
  HELI_BOMBS,
  HELI_BOMB_INTERVAL,
  HELI_CRASH_VY,
  HELI_FUEL,
  HELI_FUEL_BURN,
  HELI_GUN_DAMAGE,
  HELI_GUN_INTERVAL,
  HELI_HP,
  HELI_MAX_VX,
  HELI_MAX_VY,
  HELI_MEN,
  HELI_MISSILES,
  HELI_RESPAWN_DELAY,
  MAX_ALTITUDE,
  MISSILE_LOCK_RANGE,
  PAD_HALF_WIDTH,
  PAD_X,
  RESUPPLY_RATE,
  WORLD_WIDTH,
  type Side,
} from '../world/constants';
import type { Damageable } from '../world/types';
import { Projectile, createMissile } from './projectiles';
import type { World } from '../world/world';

export class Helicopter implements Damageable {
  id: number;
  x: number;
  y = 0;
  vx = 0;
  vy = 0;
  w = 44;
  h = 18;
  hp = HELI_HP;
  maxHp = HELI_HP;
  dead = false;
  facing: 1 | -1;
  autoFlip = true;

  fuel = HELI_FUEL;
  ammo = HELI_AMMO;
  bombs = HELI_BOMBS;
  missiles = HELI_MISSILES;
  men = HELI_MEN;

  landed = true;
  respawnTimer = 0;

  /** Control intents, set externally (player input or AI) before world.update(). */
  target = { x: 0, y: 0 };
  firingGun = false;
  droppingBomb = false;
  requestMissile = false;
  requestTrooper = false;
  /** Set for one tick when X is pressed with no lockable target (HUD feedback). */
  missileFailed = false;

  private gunCooldown = 0;
  private bombCooldown = 0;

  constructor(
    public side: Side,
    idSource: { nextId: () => number },
  ) {
    this.id = idSource.nextId();
    this.x = PAD_X[side];
    this.facing = side === 'left' ? 1 : -1;
    this.target = { x: this.x, y: 0 };
  }

  update(world: World, dt: number): void {
    this.missileFailed = false;
    if (this.dead) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) this.respawn();
      this.clearIntents();
      return;
    }

    this.gunCooldown = Math.max(0, this.gunCooldown - dt);
    this.bombCooldown = Math.max(0, this.bombCooldown - dt);

    this.fly(world, dt);
    if (this.dead) return; // crashed during fly()

    if (this.landed && Math.abs(this.x - PAD_X[this.side]) <= PAD_HALF_WIDTH) {
      this.resupply(dt);
    }

    this.handleWeapons(world);
    this.clearIntents();
  }

  private fly(world: World, dt: number): void {
    const outOfFuel = this.fuel <= 0;
    let desiredVx = clamp((this.target.x - this.x) * 2.2, -HELI_MAX_VX, HELI_MAX_VX);
    let desiredVy = clamp((this.target.y - this.y) * 2.2, -HELI_MAX_VY, HELI_MAX_VY);
    if (outOfFuel) {
      desiredVx = 0;
      desiredVy = -160; // engine out: autorotate down
    }
    const blend = Math.min(1, 4 * dt);
    this.vx += (desiredVx - this.vx) * blend;
    this.vy += (desiredVy - this.vy) * blend;

    this.x = clamp(this.x + this.vx * dt, 20, WORLD_WIDTH - 20);
    this.y += this.vy * dt;

    if (this.y > 2) {
      this.landed = false;
      this.fuel = Math.max(0, this.fuel - HELI_FUEL_BURN * dt);
    }
    this.y = Math.min(this.y, MAX_ALTITUDE);

    if (this.y <= 0) {
      const crashed = this.vy < HELI_CRASH_VY || (outOfFuel && !this.landed && this.vy < -40);
      this.y = 0;
      this.vy = 0;
      this.vx *= 0.8;
      if (crashed) {
        this.crash(world);
        return;
      }
      this.landed = true;
      if (outOfFuel) this.crash(world); // stranded without fuel: treat as loss of airframe
    }

    if (this.autoFlip) {
      if (this.vx > 20) this.facing = 1;
      else if (this.vx < -20) this.facing = -1;
    }
  }

  private handleWeapons(world: World): void {
    if (this.firingGun && this.ammo >= 1 && this.gunCooldown <= 0 && !this.landed) {
      this.gunCooldown = HELI_GUN_INTERVAL;
      this.ammo--;
      world.projectiles.push(
        new Projectile(
          'bullet',
          this.side,
          this.x + this.facing * 26,
          this.y + this.h / 2,
          this.facing * BULLET_SPEED + this.vx,
          this.vy * 0.2,
          HELI_GUN_DAMAGE,
        ),
      );
      world.events.push({ type: 'gun', x: this.x, y: this.y });
    }

    if (this.droppingBomb && this.bombs >= 1 && this.bombCooldown <= 0 && this.y > 20) {
      this.bombCooldown = HELI_BOMB_INTERVAL;
      this.bombs--;
      world.projectiles.push(
        new Projectile('bomb', this.side, this.x, this.y - 4, this.vx, Math.min(this.vy, 0), BOMB_DAMAGE),
      );
      world.events.push({ type: 'bomb', x: this.x, y: this.y });
    }

    if (this.requestMissile) {
      if (this.missiles >= 1) {
        const target = this.findMissileTarget(world);
        if (target) {
          this.missiles--;
          world.projectiles.push(createMissile(this.side, this.x, this.y + this.h / 2, target));
          world.events.push({ type: 'missile', x: this.x, y: this.y });
        } else {
          this.missileFailed = true;
        }
      } else {
        this.missileFailed = true;
      }
    }

    if (this.requestTrooper && this.men >= 1 && this.y > 40) {
      this.men--;
      world.projectiles.push(new Projectile('paratrooper', this.side, this.x, this.y, this.vx * 0.5, 0, 0));
    }
  }

  private findMissileTarget(world: World): Damageable | null {
    let best: Damageable | null = null;
    let bestDist = MISSILE_LOCK_RANGE;
    for (const e of world.enemiesOf(this.side)) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - this.x, e.y - this.y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  private resupply(dt: number): void {
    this.fuel = Math.min(HELI_FUEL, this.fuel + RESUPPLY_RATE * dt);
    this.ammo = Math.min(HELI_AMMO, this.ammo + 12 * dt);
    this.bombs = Math.min(HELI_BOMBS, this.bombs + 2 * dt);
    this.missiles = Math.min(HELI_MISSILES, this.missiles + 0.5 * dt);
    this.men = Math.min(HELI_MEN, this.men + 1 * dt);
    this.hp = Math.min(this.maxHp, this.hp + 3 * dt);
  }

  crash(world: World): void {
    if (this.dead) return;
    this.dead = true;
    this.respawnTimer = HELI_RESPAWN_DELAY;
    world.addExplosion(this.x, Math.max(this.y, 6), 34);
  }

  private respawn(): void {
    this.dead = false;
    this.x = PAD_X[this.side];
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.hp = this.maxHp;
    this.fuel = HELI_FUEL;
    this.ammo = HELI_AMMO;
    this.bombs = HELI_BOMBS;
    this.missiles = HELI_MISSILES;
    this.men = HELI_MEN;
    this.landed = true;
    this.facing = this.side === 'left' ? 1 : -1;
    this.target = { x: this.x, y: 0 };
  }

  private clearIntents(): void {
    this.requestMissile = false;
    this.requestTrooper = false;
  }
}
