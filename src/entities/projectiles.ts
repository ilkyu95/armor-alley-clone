import {
  BOMB_SPLASH,
  GRAVITY,
  MAX_ALTITUDE,
  MISSILE_DAMAGE,
  MISSILE_LIFETIME,
  MISSILE_SPEED,
  MISSILE_TURN_RATE,
  PARATROOPER_FALL_SPEED,
  WORLD_WIDTH,
  type Side,
} from '../world/constants';
import { hitTest, type Damageable } from '../world/types';
import type { World } from '../world/world';

export type ProjectileKind = 'bullet' | 'shell' | 'bomb' | 'missile' | 'paratrooper';

export class Projectile {
  dead = false;
  life: number;
  /** Set when a paratrooper touches down; the world converts it into infantry. */
  landed = false;

  constructor(
    public kind: ProjectileKind,
    public side: Side,
    public x: number,
    public y: number,
    public vx: number,
    public vy: number,
    public damage: number,
    public targetId: number | null = null,
  ) {
    this.life =
      kind === 'missile' ? MISSILE_LIFETIME : kind === 'paratrooper' ? 30 : kind === 'bomb' ? 10 : 1.6;
  }

  update(world: World, dt: number): void {
    this.life -= dt;
    if (this.life <= 0) {
      if (this.kind === 'missile') world.addExplosion(this.x, this.y, 16);
      this.dead = true;
      return;
    }

    if (this.kind === 'bomb') {
      this.vy -= GRAVITY * dt;
    } else if (this.kind === 'paratrooper') {
      this.vx *= Math.max(0, 1 - 3 * dt); // chute kills horizontal momentum
      this.vy = -PARATROOPER_FALL_SPEED;
    } else if (this.kind === 'missile') {
      this.home(world, dt);
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (this.x < -50 || this.x > WORLD_WIDTH + 50 || this.y > MAX_ALTITUDE + 200) {
      this.dead = true;
      return;
    }

    if (this.y <= 0) {
      this.y = 0;
      if (this.kind === 'paratrooper') {
        this.landed = true; // world turns this into an infantry unit
      } else if (this.kind === 'bomb' || this.kind === 'missile') {
        this.explode(world);
      }
      this.dead = true;
      return;
    }

    if (this.kind === 'paratrooper') return;

    for (const target of world.hittablesFor(this.side)) {
      if (target.dead) continue;
      if (hitTest(target, this.x, this.y)) {
        if (this.kind === 'bomb' || this.kind === 'missile') {
          this.explode(world);
        } else {
          world.applyDamage(target, this.damage);
        }
        this.dead = true;
        return;
      }
    }
  }

  private home(world: World, dt: number): void {
    const target = world.findById(this.targetId);
    if (!target || target.dead) return; // fly straight until lifetime expires
    const tx = target.x;
    const ty = target.y + target.h / 2;
    const desired = Math.atan2(ty - this.y, tx - this.x);
    const current = Math.atan2(this.vy, this.vx);
    let diff = desired - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turn = Math.max(-MISSILE_TURN_RATE * dt, Math.min(MISSILE_TURN_RATE * dt, diff));
    const angle = current + turn;
    this.vx = Math.cos(angle) * MISSILE_SPEED;
    this.vy = Math.sin(angle) * MISSILE_SPEED;
  }

  private explode(world: World): void {
    world.addExplosion(this.x, this.y, this.kind === 'bomb' ? 26 : 20);
    const splash = this.kind === 'bomb' ? BOMB_SPLASH : 24;
    for (const target of world.hittablesFor(this.side)) {
      if (target.dead) continue;
      const dx = target.x - this.x;
      const dy = target.y + target.h / 2 - this.y;
      if (dx * dx + dy * dy <= splash * splash) {
        world.applyDamage(target, this.damage);
      }
    }
  }
}

/** Builds a homing missile aimed at `target`, launched in the direction it lies. */
export function createMissile(side: Side, x: number, y: number, target: Damageable): Projectile {
  const angle = Math.atan2(target.y + target.h / 2 - y, target.x - x);
  return new Projectile(
    'missile',
    side,
    x,
    y,
    Math.cos(angle) * MISSILE_SPEED,
    Math.sin(angle) * MISSILE_SPEED,
    MISSILE_DAMAGE,
    target.id,
  );
}
