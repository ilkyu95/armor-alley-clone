import type { StructureSide } from './constants';

/** Anything projectiles can hit. y is the altitude of the bottom edge; h extends upward. */
export interface Damageable {
  id: number;
  side: StructureSide;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  dead: boolean;
}

export function hitTest(t: Damageable, px: number, py: number): boolean {
  return px >= t.x - t.w / 2 && px <= t.x + t.w / 2 && py >= t.y && py <= t.y + t.h;
}
