import { clamp } from '../core/math';
import type { Helicopter } from '../entities/helicopter';
import {
  HELI_AMMO,
  HELI_FUEL,
  HELI_FUEL_BURN,
  HELI_MAX_VX,
  MAX_ALTITUDE,
  PAD_X,
  WORLD_WIDTH,
  dirOf,
  type DifficultyParams,
} from '../world/constants';
import type { World } from '../world/world';

type PilotState = 'resupply' | 'strike' | 'dogfight' | 'patrol';

/**
 * CPU helicopter pilot: resupply when low, bomb enemy ground pushes
 * (vans first), dogfight the player helicopter, otherwise patrol the front.
 */
export class HeliPilot {
  state: PilotState = 'patrol';
  private decisionTimer = 0;
  private missileCooldown = 3;
  private strikeTargetId: number | null = null;

  constructor(
    private heli: Helicopter,
    private params: DifficultyParams,
  ) {}

  update(world: World, dt: number): void {
    const h = this.heli;
    if (h.dead) return;
    this.missileCooldown = Math.max(0, this.missileCooldown - dt);
    this.decisionTimer -= dt;
    if (this.decisionTimer <= 0) {
      this.decisionTimer = this.params.pilotReaction * 2 + world.rng.range(0, 0.4);
      this.think(world);
    }
    this.act(world);
  }

  private think(world: World): void {
    const h = this.heli;

    if (this.state === 'resupply') {
      // keep refueling until topped off
      if (h.landed && h.fuel > HELI_FUEL * 0.95 && h.ammo > HELI_AMMO * 0.8) {
        this.state = 'patrol';
      }
      return;
    }

    // enough fuel to reach the pad, with margin — don't flame out mid-map
    const fuelToPad =
      (Math.abs(h.x - PAD_X[h.side]) / HELI_MAX_VX) * HELI_FUEL_BURN * 1.6 + 10;
    if (h.fuel < Math.max(30, fuelToPad) || h.hp <= 8 || (h.ammo < 6 && h.bombs < 1 && h.missiles < 1)) {
      this.state = 'resupply';
      return;
    }

    // bomb the most threatening enemy ground unit (vans above all)
    if (h.bombs >= 1) {
      const target = this.pickStrikeTarget(world);
      if (target) {
        this.state = 'strike';
        this.strikeTargetId = target.id;
        return;
      }
    }

    const foe = world.helicopters.find((o) => o.side !== h.side && !o.dead);
    if (foe && Math.abs(foe.x - h.x) < 1400 && h.ammo >= 6) {
      this.state = 'dogfight';
      return;
    }

    this.state = 'patrol';
  }

  private pickStrikeTarget(world: World): { id: number; x: number } | null {
    const h = this.heli;
    let best: { id: number; x: number } | null = null;
    let bestScore = -Infinity;
    for (const u of world.units) {
      if (u.side === h.side || u.dead) continue;
      const weight = u.type === 'van' ? 3 : u.type === 'tank' ? 2 : 1;
      // prefer high-value units that have pushed deep toward our base
      const progress = dirOf(u.side) > 0 ? u.x / WORLD_WIDTH : 1 - u.x / WORLD_WIDTH;
      const score = weight * (0.5 + progress) - Math.abs(u.x - h.x) / 4000;
      if (score > bestScore) {
        bestScore = score;
        best = u;
      }
    }
    return best;
  }

  private act(world: World): void {
    const h = this.heli;
    h.firingGun = false;
    h.droppingBomb = false;

    switch (this.state) {
      case 'resupply': {
        const pad = PAD_X[h.side];
        const close = Math.abs(h.x - pad) < 30;
        h.target = { x: pad, y: close ? 0 : 120 };
        break;
      }
      case 'strike': {
        const target = world.findById(this.strikeTargetId);
        if (!target || target.dead) {
          this.state = 'patrol';
          break;
        }
        h.target = { x: target.x, y: 150 };
        if (Math.abs(h.x - target.x) < 28 && h.bombs >= 1) {
          h.droppingBomb = true;
        }
        break;
      }
      case 'dogfight': {
        const foe = world.helicopters.find((o) => o.side !== h.side && !o.dead);
        if (!foe) {
          this.state = 'patrol';
          break;
        }
        h.target = {
          x: foe.x + Math.sign(h.x - foe.x) * 180, // hold standoff distance
          y: clamp(foe.y, 40, MAX_ALTITUDE),
        };
        const aligned = Math.abs(foe.y - h.y) < 26 && Math.abs(foe.x - h.x) < 380;
        const facingFoe = Math.sign(foe.x - h.x) === h.facing;
        if (aligned && facingFoe && world.rng.next() < this.params.gunAccuracy) {
          h.firingGun = true;
        }
        if (
          this.missileCooldown <= 0 &&
          h.missiles >= 1 &&
          Math.abs(foe.x - h.x) < 800 &&
          !foe.landed
        ) {
          h.requestMissile = true;
          this.missileCooldown = this.params.missileCooldown;
        }
        break;
      }
      case 'patrol': {
        // hover behind our most advanced unit (or mid map)
        let front = WORLD_WIDTH / 2;
        for (const u of world.units) {
          if (u.side !== h.side) continue;
          if (dirOf(h.side) > 0 ? u.x > front : u.x < front) front = u.x;
        }
        const standoff = front + dirOf(h.side) * -120;
        h.target = {
          x: clamp(standoff, 200, WORLD_WIDTH - 200),
          y: 170 + Math.sin(world.time * 0.8) * 25,
        };
        break;
      }
    }
  }
}
