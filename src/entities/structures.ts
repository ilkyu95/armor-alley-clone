import {
  BALLOON_ALT,
  BALLOON_HP,
  BALLOON_RESPAWN,
  BUNKER_HP,
  TURRET_DAMAGE,
  TURRET_FIRE_INTERVAL,
  TURRET_HP,
  TURRET_RANGE,
  type StructureSide,
} from '../world/constants';
import type { Damageable } from '../world/types';
import { Projectile } from './projectiles';
import type { World } from '../world/world';

/** Capturable bunker. Infantry flip it to their side; tanks/bombs destroy it. */
export class Bunker implements Damageable {
  id: number;
  y = 0;
  w = 42;
  h = 22;
  hp = BUNKER_HP;
  maxHp = BUNKER_HP;
  dead = false;

  constructor(
    public x: number,
    public side: StructureSide,
    idSource: { nextId: () => number },
  ) {
    this.id = idSource.nextId();
  }
}

/**
 * Automatic gun turret. At 0 hp it is disabled (stays on the map);
 * an engineer can repair a disabled turret and claim it for their side.
 */
export class Turret implements Damageable {
  id: number;
  y = 0;
  w = 22;
  h = 24;
  hp: number;
  maxHp = TURRET_HP;
  dead: boolean;
  private fireCooldown = 0;

  constructor(
    public x: number,
    public side: StructureSide,
    disabled: boolean,
    idSource: { nextId: () => number },
  ) {
    this.id = idSource.nextId();
    this.dead = disabled;
    this.hp = disabled ? 0 : TURRET_HP;
  }

  update(world: World, dt: number): void {
    if (this.dead || this.side === 'neutral') return;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.fireCooldown > 0) return;

    let best: Damageable | null = null;
    let bestDist = TURRET_RANGE;
    for (const e of world.enemiesOf(this.side)) {
      const d = Math.hypot(e.x - this.x, e.y + e.h / 2 - this.h);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    if (!best) return;

    this.fireCooldown = TURRET_FIRE_INTERVAL;
    const angle = Math.atan2(best.y + best.h / 2 - this.h, best.x - this.x);
    world.projectiles.push(
      new Projectile(
        'bullet',
        this.side as 'left' | 'right',
        this.x + Math.cos(angle) * 14,
        this.h + Math.sin(angle) * 14,
        Math.cos(angle) * 420,
        Math.sin(angle) * 420,
        TURRET_DAMAGE,
      ),
    );
    world.events.push({ type: 'gun', x: this.x, y: this.h });
  }
}

/** Barrage balloon tethered to a bunker. Blocks enemy helicopters; respawns. */
export class Balloon implements Damageable {
  id: number;
  x: number;
  y = BALLOON_ALT - 13;
  w = 26;
  h = 26;
  hp = BALLOON_HP;
  maxHp = BALLOON_HP;
  dead = false;
  side: StructureSide;
  respawnTimer = 0;
  contactCooldown = 0;

  constructor(
    public bunker: Bunker,
    idSource: { nextId: () => number },
  ) {
    this.id = idSource.nextId();
    this.x = bunker.x;
    this.side = bunker.side;
  }

  update(world: World, dt: number): void {
    this.contactCooldown = Math.max(0, this.contactCooldown - dt);
    this.side = this.bunker.side; // tether follows bunker ownership
    if (this.dead) {
      if (this.bunker.dead) return; // no bunker, no new balloon
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.dead = false;
        this.hp = this.maxHp;
        world.events.push({ type: 'build', x: this.x, y: this.y });
      }
    }
  }

  pop(): void {
    this.dead = true;
    this.respawnTimer = BALLOON_RESPAWN;
  }
}
