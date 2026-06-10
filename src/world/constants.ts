export const WORLD_WIDTH = 8000;
export const MAX_ALTITUDE = 420;
/** Logical units of ground strip drawn below the ground line. */
export const GROUND_STRIP = 60;
/** Total logical view height the camera fits to the canvas. */
export const VIEW_HEIGHT = MAX_ALTITUDE + 80 + GROUND_STRIP;

export type Side = 'left' | 'right';
export type UnitType = 'tank' | 'missileLauncher' | 'van' | 'infantry';

export function enemyOf(side: Side): Side {
  return side === 'left' ? 'right' : 'left';
}

/** +1 if the side advances rightward, -1 leftward. */
export function dirOf(side: Side): number {
  return side === 'left' ? 1 : -1;
}

export const BASE_X: Record<Side, number> = { left: 128, right: WORLD_WIDTH - 128 };
export const PAD_X: Record<Side, number> = { left: 360, right: WORLD_WIDTH - 360 };
export const PAD_HALF_WIDTH = 50;
export const UNIT_SPAWN_X: Record<Side, number> = { left: 220, right: WORLD_WIDTH - 220 };
/** A friendly van at/past this point of the ENEMY base wins the game. */
export const VAN_WIN_DISTANCE = 60;

// economy (prices follow the original game: tank 4, launcher 3, van 2, infantry 5)
export const STARTING_FUNDS = 8;
export const FUND_INTERVAL = 1.6; // seconds per +1 fund
export const PRICES: Record<UnitType, number> = {
  tank: 4,
  missileLauncher: 3,
  van: 2,
  infantry: 5,
};
export const BUILD_TIME: Record<UnitType, number> = {
  tank: 5,
  missileLauncher: 4,
  van: 3,
  infantry: 0.7, // per soldier
};
export const INFANTRY_SQUAD_SIZE = 5;

// ground units
export const UNIT_SPEED: Record<UnitType, number> = {
  tank: 28,
  missileLauncher: 34,
  van: 34,
  infantry: 20,
};
export const UNIT_HP: Record<UnitType, number> = {
  tank: 28,
  missileLauncher: 12,
  van: 16,
  infantry: 2,
};
export const TANK_RANGE = 260;
export const TANK_FIRE_INTERVAL = 1.6;
export const TANK_SHELL_SPEED = 240;
export const TANK_SHELL_DAMAGE = 8;
export const INFANTRY_RANGE = 130;
export const INFANTRY_FIRE_INTERVAL = 0.8;
export const INFANTRY_DAMAGE = 1;
export const LAUNCHER_RANGE = 340; // horizontal range vs helicopters
export const LAUNCHER_FIRE_INTERVAL = 4.5;

// helicopter
export const HELI_MAX_VX = 280;
export const HELI_MAX_VY = 170;
export const HELI_HP = 20;
export const HELI_FUEL = 100;
export const HELI_FUEL_BURN = 1.4; // per second airborne
export const HELI_AMMO = 64;
export const HELI_BOMBS = 10;
export const HELI_MISSILES = 2;
export const HELI_MEN = 5;
export const HELI_GUN_INTERVAL = 0.1;
export const HELI_BOMB_INTERVAL = 0.35;
export const HELI_GUN_DAMAGE = 1;
export const HELI_RESPAWN_DELAY = 3;
export const HELI_CRASH_VY = -130; // descending faster than this on touchdown = crash
export const RESUPPLY_RATE = 25; // fuel (and proportional ammo) per second on pad

// projectiles
export const GRAVITY = 320;
export const BULLET_SPEED = 460;
export const BOMB_DAMAGE = 14;
export const BOMB_SPLASH = 42;
export const MISSILE_DAMAGE = 12;
export const MISSILE_SPEED = 300;
export const MISSILE_TURN_RATE = 3.2; // rad/s
export const MISSILE_LIFETIME = 6;
export const MISSILE_LOCK_RANGE = 1000;
export const PARATROOPER_FALL_SPEED = 45;
