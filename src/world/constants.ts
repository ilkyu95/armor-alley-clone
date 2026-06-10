export const WORLD_WIDTH = 8000;
export const MAX_ALTITUDE = 420;
/** Logical units of ground strip drawn below the ground line. */
export const GROUND_STRIP = 60;
/** Total logical view height the camera fits to the canvas. */
export const VIEW_HEIGHT = MAX_ALTITUDE + 80 + GROUND_STRIP;

export type Side = 'left' | 'right';
/** Structures can be unowned; mobile units always belong to a side. */
export type StructureSide = Side | 'neutral';
export type UnitType = 'tank' | 'missileLauncher' | 'van' | 'infantry' | 'engineer';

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
  engineer: 2,
};
export const BUILD_TIME: Record<UnitType, number> = {
  tank: 5,
  missileLauncher: 4,
  van: 3,
  infantry: 0.7, // per soldier
  engineer: 0.8, // per engineer
};
export const INFANTRY_SQUAD_SIZE = 5;
export const ENGINEER_SQUAD_SIZE = 2;

// ground units
export const UNIT_SPEED: Record<UnitType, number> = {
  tank: 28,
  missileLauncher: 34,
  van: 34,
  infantry: 20,
  engineer: 20,
};
export const UNIT_HP: Record<UnitType, number> = {
  tank: 28,
  missileLauncher: 12,
  van: 16,
  infantry: 2,
  engineer: 2,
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

// structures
export const TURRET_HP = 18;
export const TURRET_RANGE = 330;
export const TURRET_FIRE_INTERVAL = 0.35;
export const TURRET_DAMAGE = 1;
export const TURRET_REPAIR_RATE = 6; // hp per second while an engineer works
export const BUNKER_HP = 40;
export const CAPTURE_RANGE = 14;
export const BALLOON_HP = 3;
export const BALLOON_ALT = 235; // altitude of balloon center
export const BALLOON_DAMAGE = 4;
export const BALLOON_RESPAWN = 25;
export const BALLOON_CONTACT_COOLDOWN = 1;
export const ENGINEER_SEARCH_RANGE = 4000;

/** Default battlefield: neutral bunkers (with balloons) and gun turrets. */
export const MAP_BUNKER_X = [2400, 3600, 4400, 5600];
export const MAP_TURRETS: Array<{ x: number; side: StructureSide; disabled: boolean }> = [
  { x: 1200, side: 'left', disabled: false },
  { x: 3500, side: 'neutral', disabled: true },
  { x: 4500, side: 'neutral', disabled: true },
  { x: 6800, side: 'right', disabled: false },
];

// difficulty
export type Difficulty = 'easy' | 'normal' | 'hard';
export interface DifficultyParams {
  /** Enemy fund accrual multiplier. */
  enemyFundsMult: number;
  /** Enemy commander decision interval bounds (seconds). */
  commanderMin: number;
  commanderMax: number;
  /** Enemy pilot re-plans every ~2x this; lower = sharper. */
  pilotReaction: number;
  /** Probability gate on the enemy pilot holding the trigger when aligned. */
  gunAccuracy: number;
  missileCooldown: number;
}
export const DIFFICULTY: Record<Difficulty, DifficultyParams> = {
  easy: {
    enemyFundsMult: 0.7,
    commanderMin: 4,
    commanderMax: 6.5,
    pilotReaction: 0.55,
    gunAccuracy: 0.45,
    missileCooldown: 13,
  },
  normal: {
    enemyFundsMult: 1,
    commanderMin: 2.5,
    commanderMax: 4.5,
    pilotReaction: 0.3,
    gunAccuracy: 0.7,
    missileCooldown: 8,
  },
  hard: {
    enemyFundsMult: 1.35,
    commanderMin: 1.8,
    commanderMax: 3.2,
    pilotReaction: 0.15,
    gunAccuracy: 0.92,
    missileCooldown: 5,
  },
};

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
