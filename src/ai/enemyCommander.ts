import { PRICES, type Side, type UnitType } from '../world/constants';
import type { World } from '../world/world';

/**
 * Simple build-order AI for the CPU side: keeps tank parity, fields anti-air
 * against the player helicopter, and pushes a van when it has the advantage.
 */
export class EnemyCommander {
  private decisionTimer = 2;

  constructor(public side: Side) {}

  update(world: World, dt: number): void {
    this.decisionTimer -= dt;
    if (this.decisionTimer > 0) return;
    this.decisionTimer = world.rng.range(2.5, 4.5);

    const choice = this.choose(world);
    if (choice) world.order(this.side, choice);
  }

  private choose(world: World): UnitType | null {
    const funds = world.funds[this.side];
    const count = (side: Side, type: UnitType) =>
      world.units.filter((u) => u.side === side && u.type === type).length +
      world.queues[side].filter((o) => o.type === type).length;

    const enemy: Side = this.side === 'left' ? 'right' : 'left';
    const myTanks = count(this.side, 'tank');
    const theirTanks = count(enemy, 'tank');
    const myLaunchers = count(this.side, 'missileLauncher');
    const myVans = count(this.side, 'van');

    const enemyHeliFlying = world.helicopters.some((h) => h.side === enemy && !h.dead);

    if (enemyHeliFlying && myLaunchers < 2 && funds >= PRICES.missileLauncher) {
      return 'missileLauncher';
    }
    if (myTanks <= theirTanks && funds >= PRICES.tank) {
      return 'tank';
    }
    if (funds >= PRICES.infantry && world.rng.next() < 0.3) {
      return 'infantry';
    }
    if (myVans === 0 && myTanks > theirTanks && funds >= PRICES.van) {
      return 'van';
    }
    if (funds >= 10) {
      return 'van';
    }
    return null;
  }
}
