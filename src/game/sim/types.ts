export type Vec2 = { x: number; y: number };

export type GamePhase =
  | 'connecting'
  | 'ready'
  | 'overcharge'
  | 'complete'
  | 'gameover'
  | 'victory';

export type EnemyType = 'hunter' | 'cutter' | 'leech';

export type UpgradeId =
  | 'amplifier'
  | 'rapidPulse'
  | 'thrusters'
  | 'reinforcedHull'
  | 'phaseDrive'
  | 'deepCell';

export interface PlayerState extends Vec2 {
  radius: number;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  speed: number;
  shotDamage: number;
  shotInterval: number;
  shotCooldown: number;
  dashCooldown: number;
  dashTimer: number;
  dashRecharge: number;
  invulnerability: number;
  aimX: number;
  aimY: number;
}

export interface RelayState extends Vec2 {
  id: number;
  active: boolean;
  hp: number;
  maxHp: number;
  activation: number;
}

export interface EnemyState extends Vec2 {
  id: number;
  type: EnemyType;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  attackCooldown: number;
  flash: number;
}

export interface ProjectileState extends Vec2 {
  id: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  ttl: number;
}

export interface CoreState extends Vec2 {
  radius: number;
  hp: number;
  maxHp: number;
}

export interface SimulationInput {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  fire: boolean;
  interact: boolean;
  interactPressed: boolean;
  dashPressed: boolean;
  overchargePressed: boolean;
}

export type SimEvent =
  | { type: 'shot'; x: number; y: number }
  | { type: 'enemyHit'; x: number; y: number }
  | { type: 'enemyDestroyed'; x: number; y: number; enemyType: EnemyType }
  | { type: 'playerHit'; x: number; y: number }
  | { type: 'coreHit'; x: number; y: number }
  | { type: 'relayActivated'; x: number; y: number; relayId: number }
  | { type: 'relayBroken'; x: number; y: number; relayId: number }
  | { type: 'overchargeStarted' }
  | { type: 'overchargeCompleted' }
  | { type: 'districtComplete'; bonus: boolean }
  | { type: 'gameOver' }
  | { type: 'victory' };

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  description: string;
  glyph: string;
}
