import type {
  CoreState,
  EnemyState,
  EnemyType,
  GamePhase,
  PlayerState,
  ProjectileState,
  RelayState,
  SimEvent,
  SimulationInput,
  UpgradeDefinition,
  UpgradeId,
  Vec2,
} from './types';

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;

export const UPGRADES: UpgradeDefinition[] = [
  {
    id: 'amplifier',
    name: 'Amplificador',
    description: '+6 de dano por pulso.',
    glyph: '◆',
  },
  {
    id: 'rapidPulse',
    name: 'Pulso rápido',
    description: '+18% de cadência de disparo.',
    glyph: '✦',
  },
  {
    id: 'thrusters',
    name: 'Propulsores',
    description: '+10% de velocidade de movimento.',
    glyph: '➤',
  },
  {
    id: 'reinforcedHull',
    name: 'Casco reforçado',
    description: '+1 de integridade e reparo imediato.',
    glyph: '⬡',
  },
  {
    id: 'phaseDrive',
    name: 'Motor de fase',
    description: 'Esquiva recarrega 22% mais rápido.',
    glyph: '↯',
  },
  {
    id: 'deepCell',
    name: 'Célula profunda',
    description: '+25 de energia máxima.',
    glyph: '◉',
  },
];

const DISTRICT_LAYOUTS: Vec2[][] = [
  [
    { x: 300, y: 210 },
    { x: 980, y: 210 },
    { x: 640, y: 550 },
  ],
  [
    { x: 210, y: 370 },
    { x: 650, y: 145 },
    { x: 1060, y: 470 },
  ],
  [
    { x: 275, y: 175 },
    { x: 1000, y: 175 },
    { x: 930, y: 555 },
  ],
];

const CORE_POSITION = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 };
const ZERO_INPUT: SimulationInput = {
  moveX: 0,
  moveY: 0,
  aimX: CORE_POSITION.x + 1,
  aimY: CORE_POSITION.y,
  fire: false,
  interact: false,
  interactPressed: false,
  dashPressed: false,
  overchargePressed: false,
};

interface PersistentStats {
  maxHp: number;
  maxEnergy: number;
  speed: number;
  shotDamage: number;
  shotInterval: number;
  dashRecharge: number;
}

export class GameSimulation {
  readonly width = WORLD_WIDTH;
  readonly height = WORLD_HEIGHT;

  phase: GamePhase = 'connecting';
  district = 1;
  salvage = 0;
  kills = 0;
  overchargeTimer = 0;
  overchargeDone = false;
  elapsed = 0;

  player!: PlayerState;
  core!: CoreState;
  relays: RelayState[] = [];
  enemies: EnemyState[] = [];
  projectiles: ProjectileState[] = [];

  private stats!: PersistentStats;
  private spawnTimer = 0;
  private nextEntityId = 1;
  private events: SimEvent[] = [];
  private dashDirection: Vec2 = { x: 1, y: 0 };

  constructor() {
    this.startNewRun();
  }

  startNewRun(): void {
    this.stats = {
      maxHp: 3,
      maxEnergy: 100,
      speed: 225,
      shotDamage: 12,
      shotInterval: 0.24,
      dashRecharge: 1.7,
    };
    this.district = 1;
    this.salvage = 0;
    this.kills = 0;
    this.nextEntityId = 1;
    this.startDistrict(1, true);
  }

  startDistrict(district: number, freshRun = false): void {
    const previousHp = freshRun || !this.player ? this.stats.maxHp : this.player.hp;
    this.district = district;
    this.phase = 'connecting';
    this.overchargeTimer = 0;
    this.overchargeDone = false;
    this.elapsed = 0;
    // A primeira onda respeita o tempo de leitura do HUD e de localização dos relés.
    this.spawnTimer = district === 1 ? 5.2 : 2.4;
    this.enemies = [];
    this.projectiles = [];
    this.events = [];

    this.player = {
      x: CORE_POSITION.x,
      y: CORE_POSITION.y + 92,
      radius: 16,
      hp: freshRun ? this.stats.maxHp : Math.min(this.stats.maxHp, previousHp + 1),
      maxHp: this.stats.maxHp,
      energy: this.stats.maxEnergy,
      maxEnergy: this.stats.maxEnergy,
      speed: this.stats.speed,
      shotDamage: this.stats.shotDamage,
      shotInterval: this.stats.shotInterval,
      shotCooldown: 0,
      dashCooldown: 0,
      dashTimer: 0,
      dashRecharge: this.stats.dashRecharge,
      invulnerability: 0,
      aimX: CORE_POSITION.x + 100,
      aimY: CORE_POSITION.y,
    };

    this.core = {
      ...CORE_POSITION,
      radius: 38,
      hp: 100,
      maxHp: 100,
    };

    const layout = DISTRICT_LAYOUTS[(district - 1) % DISTRICT_LAYOUTS.length];
    this.relays = layout.map((position, index) => ({
      ...position,
      id: index + 1,
      active: false,
      hp: 60,
      maxHp: 60,
      activation: 0,
    }));
  }

  update(dt: number, input: SimulationInput = ZERO_INPUT): void {
    if (this.phase === 'complete' || this.phase === 'gameover' || this.phase === 'victory') {
      return;
    }

    this.elapsed += dt;
    this.updatePlayer(dt, input);
    this.updateRelayInteraction(dt, input);
    this.updateProjectiles(dt);
    this.updateEnemies(dt);
    this.updateSpawning(dt);
    this.updatePhase(dt, input);
  }

  consumeEvents(): SimEvent[] {
    const pending = this.events;
    this.events = [];
    return pending;
  }

  applyUpgrade(id: UpgradeId): void {
    switch (id) {
      case 'amplifier':
        this.stats.shotDamage += 6;
        this.player.shotDamage = this.stats.shotDamage;
        break;
      case 'rapidPulse':
        this.stats.shotInterval = Math.max(0.105, this.stats.shotInterval * 0.82);
        this.player.shotInterval = this.stats.shotInterval;
        break;
      case 'thrusters':
        this.stats.speed *= 1.1;
        this.player.speed = this.stats.speed;
        break;
      case 'reinforcedHull':
        this.stats.maxHp += 1;
        this.player.maxHp = this.stats.maxHp;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 1);
        break;
      case 'phaseDrive':
        this.stats.dashRecharge *= 0.78;
        this.player.dashRecharge = this.stats.dashRecharge;
        break;
      case 'deepCell':
        this.stats.maxEnergy += 25;
        this.player.maxEnergy = this.stats.maxEnergy;
        this.player.energy = this.player.maxEnergy;
        break;
    }
  }

  getUpgradeChoices(count = 3): UpgradeDefinition[] {
    const pool = [...UPGRADES];
    for (let index = pool.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [pool[index], pool[swapIndex]] = [pool[swapIndex], pool[index]];
    }
    return pool.slice(0, count);
  }

  getActiveRelayCount(): number {
    return this.relays.filter((relay) => relay.active).length;
  }

  getNearestEnemy(position: Vec2 = this.player): EnemyState | undefined {
    let nearest: EnemyState | undefined;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const enemy of this.enemies) {
      const candidate = distanceSquared(position, enemy);
      if (candidate < bestDistance) {
        bestDistance = candidate;
        nearest = enemy;
      }
    }
    return nearest;
  }

  isPowered(position: Vec2): boolean {
    if (distanceSquared(position, this.core) <= 108 * 108) {
      return true;
    }
    for (const relay of this.relays) {
      if (!relay.active) continue;
      if (distanceSquared(position, relay) <= 82 * 82) return true;
      if (distanceToSegment(position, this.core, relay) <= 32) return true;
    }
    return false;
  }

  getInteractionHint(): string {
    const nearbyRelay = this.relays.find(
      (relay) => !relay.active && distanceSquared(this.player, relay) < 72 * 72,
    );
    if (nearbyRelay) {
      return 'SEGURE E PARA RECONECTAR';
    }

    const nearCore = distanceSquared(this.player, this.core) < 92 * 92;
    if (nearCore && this.phase === 'ready') {
      return this.overchargeDone
        ? 'E EXTRAIR  •  SOBRECARGA CONCLUÍDA'
        : 'E EXTRAIR  •  Q ARRISCAR SOBRECARGA';
    }
    if (this.phase === 'overcharge') {
      return `MANTENHA A REDE — ${Math.ceil(this.overchargeTimer)}s`;
    }
    return '';
  }

  private updatePlayer(dt: number, input: SimulationInput): void {
    const player = this.player;
    player.shotCooldown = Math.max(0, player.shotCooldown - dt);
    player.invulnerability = Math.max(0, player.invulnerability - dt);
    player.dashTimer = Math.max(0, player.dashTimer - dt);

    const movement = normalize(input.moveX, input.moveY);
    const aim = normalize(input.aimX - player.x, input.aimY - player.y);
    if (aim.length > 0) {
      player.aimX = aim.x;
      player.aimY = aim.y;
    }

    const powered = this.isPowered(player);
    player.dashCooldown = Math.max(0, player.dashCooldown - dt * (powered ? 1.7 : 1));
    player.energy = clamp(
      player.energy + dt * (powered ? 30 : 9),
      0,
      player.maxEnergy,
    );

    if (input.dashPressed && player.dashCooldown <= 0) {
      const direction = movement.length > 0 ? movement : normalize(player.aimX, player.aimY);
      this.dashDirection = { x: direction.x || 1, y: direction.y };
      player.dashTimer = 0.17;
      player.dashCooldown = player.dashRecharge;
      player.invulnerability = Math.max(player.invulnerability, 0.24);
    }

    const moveDirection = player.dashTimer > 0 ? this.dashDirection : movement;
    const speed = player.dashTimer > 0 ? 720 : player.speed;
    player.x = clamp(player.x + moveDirection.x * speed * dt, 28, this.width - 28);
    player.y = clamp(player.y + moveDirection.y * speed * dt, 28, this.height - 28);

    if (input.fire && player.shotCooldown <= 0 && player.energy >= 6 && aim.length > 0) {
      player.energy -= 6;
      player.shotCooldown = player.shotInterval;
      this.projectiles.push({
        id: this.nextEntityId++,
        x: player.x + aim.x * 24,
        y: player.y + aim.y * 24,
        vx: aim.x * 690,
        vy: aim.y * 690,
        radius: 5,
        damage: player.shotDamage,
        ttl: 1.2,
      });
      this.events.push({ type: 'shot', x: player.x, y: player.y });
    }
  }

  private updateRelayInteraction(dt: number, input: SimulationInput): void {
    let interactingRelay: RelayState | undefined;
    for (const relay of this.relays) {
      if (!relay.active && distanceSquared(this.player, relay) < 72 * 72) {
        interactingRelay = relay;
        break;
      }
    }

    for (const relay of this.relays) {
      if (relay === interactingRelay && input.interact) {
        relay.activation = clamp(relay.activation + dt / 1.05, 0, 1);
        if (relay.activation >= 1) {
          relay.active = true;
          relay.hp = relay.maxHp;
          this.events.push({
            type: 'relayActivated',
            x: relay.x,
            y: relay.y,
            relayId: relay.id,
          });
        }
      } else if (!relay.active) {
        relay.activation = Math.max(0, relay.activation - dt * 0.35);
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let index = this.projectiles.length - 1; index >= 0; index -= 1) {
      const projectile = this.projectiles[index];
      projectile.x += projectile.vx * dt;
      projectile.y += projectile.vy * dt;
      projectile.ttl -= dt;

      let consumed =
        projectile.ttl <= 0 ||
        projectile.x < -20 ||
        projectile.x > this.width + 20 ||
        projectile.y < -20 ||
        projectile.y > this.height + 20;

      if (!consumed) {
        for (let enemyIndex = this.enemies.length - 1; enemyIndex >= 0; enemyIndex -= 1) {
          const enemy = this.enemies[enemyIndex];
          const hitRadius = projectile.radius + enemy.radius;
          if (distanceSquared(projectile, enemy) <= hitRadius * hitRadius) {
            consumed = true;
            enemy.hp -= projectile.damage;
            enemy.flash = 0.09;
            this.events.push({ type: 'enemyHit', x: enemy.x, y: enemy.y });
            if (enemy.hp <= 0) {
              this.destroyEnemy(enemyIndex);
            }
            break;
          }
        }
      }

      if (consumed) this.projectiles.splice(index, 1);
    }
  }

  private updateEnemies(dt: number): void {
    for (const enemy of this.enemies) {
      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
      enemy.flash = Math.max(0, enemy.flash - dt);

      let target: Vec2 = this.player;
      let targetRelay: RelayState | undefined;
      if (enemy.type === 'cutter') {
        targetRelay = this.findNearestActiveRelay(enemy);
        target = targetRelay ?? this.player;
      } else if (enemy.type === 'leech') {
        target = this.core;
      }

      const direction = normalize(target.x - enemy.x, target.y - enemy.y);
      enemy.x += direction.x * enemy.speed * dt;
      enemy.y += direction.y * enemy.speed * dt;

      if (enemy.attackCooldown > 0) continue;

      if (enemy.type === 'hunter') {
        const hitRadius = enemy.radius + this.player.radius + 2;
        if (distanceSquared(enemy, this.player) <= hitRadius * hitRadius) {
          enemy.attackCooldown = 0.8;
          this.damagePlayer();
        }
      } else if (enemy.type === 'cutter' && targetRelay?.active) {
        const hitRadius = enemy.radius + 28;
        if (distanceSquared(enemy, targetRelay) <= hitRadius * hitRadius) {
          enemy.attackCooldown = 0.58;
          targetRelay.hp = Math.max(0, targetRelay.hp - 14);
          if (targetRelay.hp <= 0) {
            targetRelay.active = false;
            targetRelay.activation = 0;
            this.events.push({
              type: 'relayBroken',
              x: targetRelay.x,
              y: targetRelay.y,
              relayId: targetRelay.id,
            });
          }
        }
      } else if (enemy.type === 'leech') {
        const hitRadius = enemy.radius + this.core.radius;
        if (distanceSquared(enemy, this.core) <= hitRadius * hitRadius) {
          enemy.attackCooldown = 0.72;
          this.core.hp = Math.max(0, this.core.hp - 9);
          this.events.push({ type: 'coreHit', x: this.core.x, y: this.core.y });
          if (this.core.hp <= 0) this.endRun(false);
        }
      }
    }
  }

  private updateSpawning(dt: number): void {
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0 || this.enemies.length >= 28) return;

    const isOvercharge = this.phase === 'overcharge';
    const interval = isOvercharge ? 0.52 : Math.max(0.95, 2.35 - this.district * 0.28);
    this.spawnTimer = interval * (0.82 + Math.random() * 0.36);
    this.spawnEnemy(this.chooseEnemyType(isOvercharge));
  }

  private updatePhase(dt: number, input: SimulationInput): void {
    const allRelaysActive = this.relays.every((relay) => relay.active);

    if (this.phase === 'connecting' && allRelaysActive) {
      this.phase = 'ready';
    } else if (this.phase === 'ready' && !allRelaysActive) {
      this.phase = 'connecting';
    }

    const nearCore = distanceSquared(this.player, this.core) < 92 * 92;
    if (this.phase === 'ready' && nearCore && input.overchargePressed && !this.overchargeDone) {
      this.phase = 'overcharge';
      this.overchargeTimer = 10;
      this.spawnTimer = 0.05;
      this.events.push({ type: 'overchargeStarted' });
    } else if (this.phase === 'ready' && nearCore && input.interactPressed) {
      if (this.district >= DISTRICT_LAYOUTS.length) {
        this.endRun(true);
      } else {
        this.phase = 'complete';
        this.events.push({ type: 'districtComplete', bonus: this.overchargeDone });
      }
    }

    if (this.phase === 'overcharge') {
      this.overchargeTimer = Math.max(0, this.overchargeTimer - dt);
      if (this.overchargeTimer <= 0) {
        this.phase = allRelaysActive ? 'ready' : 'connecting';
        this.overchargeDone = true;
        this.salvage += 100;
        this.events.push({ type: 'overchargeCompleted' });
      }
    }
  }

  private damagePlayer(): void {
    if (this.player.invulnerability > 0 || this.phase === 'gameover') return;
    this.player.hp = Math.max(0, this.player.hp - 1);
    this.player.invulnerability = 1;
    this.events.push({ type: 'playerHit', x: this.player.x, y: this.player.y });
    if (this.player.hp <= 0) this.endRun(false);
  }

  private endRun(victory: boolean): void {
    if (this.phase === 'gameover' || this.phase === 'victory') return;
    this.phase = victory ? 'victory' : 'gameover';
    this.events.push({ type: victory ? 'victory' : 'gameOver' });
  }

  private destroyEnemy(index: number): void {
    const [enemy] = this.enemies.splice(index, 1);
    this.kills += 1;
    this.salvage += enemy.type === 'hunter' ? 10 : enemy.type === 'cutter' ? 15 : 20;
    this.events.push({
      type: 'enemyDestroyed',
      x: enemy.x,
      y: enemy.y,
      enemyType: enemy.type,
    });
  }

  private findNearestActiveRelay(position: Vec2): RelayState | undefined {
    let nearest: RelayState | undefined;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const relay of this.relays) {
      if (!relay.active) continue;
      const candidate = distanceSquared(position, relay);
      if (candidate < nearestDistance) {
        nearest = relay;
        nearestDistance = candidate;
      }
    }
    return nearest;
  }

  private chooseEnemyType(overcharge: boolean): EnemyType {
    const roll = Math.random();
    if (overcharge && roll > 0.72) return this.district >= 2 ? 'leech' : 'cutter';
    if (roll < 0.57) return 'hunter';
    if (roll < 0.88 || this.district === 1) return 'cutter';
    return 'leech';
  }

  private spawnEnemy(type: EnemyType): void {
    const margin = 26;
    const edge = Math.floor(Math.random() * 4);
    let x = margin;
    let y = margin;
    if (edge === 0) {
      x = Math.random() * this.width;
      y = margin;
    } else if (edge === 1) {
      x = this.width - margin;
      y = Math.random() * this.height;
    } else if (edge === 2) {
      x = Math.random() * this.width;
      y = this.height - margin;
    } else {
      x = margin;
      y = Math.random() * this.height;
    }

    const districtBoost = 1 + (this.district - 1) * 0.17;
    const base =
      type === 'hunter'
        ? { hp: 22, speed: 104, radius: 15 }
        : type === 'cutter'
          ? { hp: 34, speed: 78, radius: 17 }
          : { hp: 42, speed: 64, radius: 19 };

    this.enemies.push({
      id: this.nextEntityId++,
      type,
      x,
      y,
      radius: base.radius,
      hp: Math.round(base.hp * districtBoost),
      maxHp: Math.round(base.hp * districtBoost),
      speed: base.speed * (1 + (this.district - 1) * 0.07),
      attackCooldown: 0,
      flash: 0,
    });
  }
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function normalize(x: number, y: number): Vec2 & { length: number } {
  const length = Math.hypot(x, y);
  if (length < 0.0001) return { x: 0, y: 0, length: 0 };
  return { x: x / length, y: y / length, length };
}

function distanceSquared(a: Vec2, b: Vec2): number {
  const x = a.x - b.x;
  const y = a.y - b.y;
  return x * x + y * y;
}

function distanceToSegment(point: Vec2, start: Vec2, end: Vec2): number {
  const segmentX = end.x - start.x;
  const segmentY = end.y - start.y;
  const lengthSquared = segmentX * segmentX + segmentY * segmentY;
  if (lengthSquared === 0) return Math.sqrt(distanceSquared(point, start));
  const projection = clamp(
    ((point.x - start.x) * segmentX + (point.y - start.y) * segmentY) / lengthSquared,
    0,
    1,
  );
  const closest = {
    x: start.x + projection * segmentX,
    y: start.y + projection * segmentY,
  };
  return Math.sqrt(distanceSquared(point, closest));
}
