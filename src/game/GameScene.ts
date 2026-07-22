import Phaser from 'phaser';
import { GameSimulation, WORLD_HEIGHT, WORLD_WIDTH } from './sim/GameSimulation';
import type { EnemyState, SimEvent, SimulationInput } from './sim/types';
import type { GameUI } from '../ui/GameUI';

interface RelayView {
  body: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.Text;
}

interface EnemyView {
  container: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Graphics;
  health: Phaser.GameObjects.Graphics;
}

export class GameScene extends Phaser.Scene {
  private readonly ui: GameUI;
  private readonly sim = new GameSimulation();

  private running = false;
  private paused = false;
  private accumulator = 0;
  private audioContext?: AudioContext;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: {
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
    interact: Phaser.Input.Keyboard.Key;
    dash: Phaser.Input.Keyboard.Key;
    overcharge: Phaser.Input.Keyboard.Key;
    pause: Phaser.Input.Keyboard.Key;
    one: Phaser.Input.Keyboard.Key;
    two: Phaser.Input.Keyboard.Key;
    three: Phaser.Input.Keyboard.Key;
  };

  private background!: Phaser.GameObjects.Graphics;
  private networkGraphics!: Phaser.GameObjects.Graphics;
  private cableGraphics!: Phaser.GameObjects.Graphics;
  private coreView!: Phaser.GameObjects.Container;
  private coreBody!: Phaser.GameObjects.Graphics;
  private playerView!: Phaser.GameObjects.Container;
  private playerBody!: Phaser.GameObjects.Graphics;
  private relayViews = new Map<number, RelayView>();
  private enemyViews = new Map<number, EnemyView>();
  private projectileViews = new Map<number, Phaser.GameObjects.Arc>();

  constructor(ui: GameUI) {
    super('lumen-relay');
    this.ui = ui;
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#050b14');
    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.createBackground();
    this.networkGraphics = this.add.graphics().setDepth(1);
    this.cableGraphics = this.add.graphics().setDepth(2);
    this.createCore();
    this.createPlayer();
    this.rebuildDistrictViews();
    this.setupInput();

    this.ui.setCallbacks({
      onStart: () => {
        this.running = true;
        this.resumeAudio();
        this.ui.showToast('ENCONTRE E RECONECTE OS TRÊS RELÉS', 'signal');
      },
      onRestart: () => this.restartRun(),
      onPause: () => this.setPaused(true),
      onResume: () => this.setPaused(false),
    });
    this.ui.update(this.sim);

    this.game.events.on(Phaser.Core.Events.BLUR, () => {
      if (this.running && !this.paused && this.sim.phase !== 'complete') this.setPaused(true);
    });
  }

  update(_time: number, deltaMs: number): void {
    this.handleMenuKeys();
    if (!this.running || this.paused) return;

    const input = this.readInput();
    this.accumulator = Math.min(this.accumulator + deltaMs / 1000, 0.1);
    let firstStep = true;

    while (this.accumulator >= 1 / 60) {
      this.sim.update(1 / 60, {
        ...input,
        interactPressed: firstStep && input.interactPressed,
        dashPressed: firstStep && input.dashPressed,
        overchargePressed: firstStep && input.overchargePressed,
      });
      this.processEvents(this.sim.consumeEvents());
      this.accumulator -= 1 / 60;
      firstStep = false;
    }

    this.renderSimulation();
    this.ui.update(this.sim);
  }

  private setupInput(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error('Teclado indisponível neste navegador.');
    this.cursors = keyboard.createCursorKeys();
    this.keys = {
      up: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      left: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      interact: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      dash: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      overcharge: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.Q),
      pause: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC),
      one: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ONE),
      two: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.TWO),
      three: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.THREE),
    };
  }

  private readInput(): SimulationInput {
    const touch = this.ui.touch;
    const left = this.keys.left.isDown || this.cursors.left.isDown || touch.left;
    const right = this.keys.right.isDown || this.cursors.right.isDown || touch.right;
    const up = this.keys.up.isDown || this.cursors.up.isDown || touch.up;
    const down = this.keys.down.isDown || this.cursors.down.isDown || touch.down;

    let aimX = this.input.activePointer.worldX;
    let aimY = this.input.activePointer.worldY;
    if (this.ui.usingTouch && touch.fire) {
      const target = this.sim.getNearestEnemy();
      if (target) {
        aimX = target.x;
        aimY = target.y;
      } else {
        aimX = this.sim.player.x + this.sim.player.aimX * 100;
        aimY = this.sim.player.y + this.sim.player.aimY * 100;
      }
    }

    return {
      moveX: Number(right) - Number(left),
      moveY: Number(down) - Number(up),
      aimX,
      aimY,
      fire: this.input.activePointer.isDown || touch.fire,
      interact: this.keys.interact.isDown || touch.interact,
      interactPressed: Phaser.Input.Keyboard.JustDown(this.keys.interact),
      dashPressed: Phaser.Input.Keyboard.JustDown(this.keys.dash) || this.ui.consumeDash(),
      overchargePressed:
        Phaser.Input.Keyboard.JustDown(this.keys.overcharge) || this.ui.consumeOvercharge(),
    };
  }

  private handleMenuKeys(): void {
    if (!this.keys) return;
    if (Phaser.Input.Keyboard.JustDown(this.keys.pause) && this.running && this.sim.phase !== 'complete') {
      this.setPaused(!this.paused);
    }
    if (this.sim.phase === 'complete') {
      if (Phaser.Input.Keyboard.JustDown(this.keys.one)) this.ui.selectUpgradeByIndex(0);
      if (Phaser.Input.Keyboard.JustDown(this.keys.two)) this.ui.selectUpgradeByIndex(1);
      if (Phaser.Input.Keyboard.JustDown(this.keys.three)) this.ui.selectUpgradeByIndex(2);
    }
  }

  private processEvents(events: SimEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'shot':
          this.playTone(210, 0.025, 'square', 0.018);
          break;
        case 'enemyHit':
          this.spawnBurst(event.x, event.y, 0x8df6ff, 4, 18);
          this.playTone(120, 0.03, 'sawtooth', 0.014);
          break;
        case 'enemyDestroyed':
          this.spawnBurst(
            event.x,
            event.y,
            event.enemyType === 'hunter' ? 0xff577f : event.enemyType === 'cutter' ? 0xffad42 : 0xc27aff,
            10,
            44,
          );
          this.playTone(event.enemyType === 'leech' ? 90 : 145, 0.09, 'sawtooth', 0.035);
          break;
        case 'playerHit':
          this.cameras.main.shake(130, 0.007);
          this.flashScreen(0xff315d);
          this.playTone(72, 0.18, 'square', 0.08);
          break;
        case 'coreHit':
          this.cameras.main.shake(90, 0.004);
          this.spawnRing(event.x, event.y, 0xff315d, 90);
          break;
        case 'relayActivated':
          this.spawnRing(event.x, event.y, 0x68f6d2, 130);
          this.ui.showToast(`RELÉ 0${event.relayId} CONECTADO`, 'signal');
          this.playChord([240, 360, 480], 0.22);
          break;
        case 'relayBroken':
          this.spawnRing(event.x, event.y, 0xff315d, 105);
          this.ui.showToast(`RELÉ 0${event.relayId} ROMPIDO — RECONECTE`, 'danger');
          this.playTone(64, 0.28, 'sawtooth', 0.06);
          break;
        case 'overchargeStarted':
          this.ui.showToast('SOBRECARGA INICIADA — SEGURE A REDE', 'danger');
          this.cameras.main.flash(180, 104, 246, 210, false);
          this.playChord([110, 165, 220], 0.4);
          break;
        case 'overchargeCompleted':
          this.ui.showToast('SOBRECARGA CONCLUÍDA · +100 SUCATA', 'reward');
          this.playChord([260, 390, 520], 0.5);
          break;
        case 'districtComplete':
          this.running = false;
          this.ui.showUpgrade(this.sim.getUpgradeChoices(), event.bonus, (upgrade) => {
            this.sim.applyUpgrade(upgrade);
            this.sim.startDistrict(this.sim.district + 1);
            this.rebuildDistrictViews();
            this.running = true;
            this.ui.showToast(`DISTRITO 0${this.sim.district} — SINAL INSTÁVEL`, 'signal');
          });
          break;
        case 'gameOver':
          this.running = false;
          this.ui.showEnd(false, this.sim);
          this.playTone(54, 0.8, 'sawtooth', 0.07);
          break;
        case 'victory':
          this.running = false;
          this.ui.showEnd(true, this.sim);
          this.playChord([220, 277, 330, 440], 0.9);
          break;
      }
    }
  }

  private createBackground(): void {
    this.background = this.add.graphics().setDepth(0);
    this.background.fillStyle(0x07111f, 1);
    this.background.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    this.background.lineStyle(1, 0x18304a, 0.28);
    for (let x = 0; x <= WORLD_WIDTH; x += 40) {
      this.background.lineBetween(x, 0, x, WORLD_HEIGHT);
    }
    for (let y = 0; y <= WORLD_HEIGHT; y += 40) {
      this.background.lineBetween(0, y, WORLD_WIDTH, y);
    }

    this.background.lineStyle(1, 0x244664, 0.45);
    this.background.strokeRoundedRect(18, 18, WORLD_WIDTH - 36, WORLD_HEIGHT - 36, 18);
    this.background.fillStyle(0x7dfbe0, 0.38);
    for (let index = 0; index < 55; index += 1) {
      const x = 28 + Math.random() * (WORLD_WIDTH - 56);
      const y = 28 + Math.random() * (WORLD_HEIGHT - 56);
      const size = Math.random() > 0.84 ? 2 : 1;
      this.background.fillCircle(x, y, size);
    }

    this.background.lineStyle(2, 0x2a526f, 0.35);
    this.background.lineBetween(80, 78, 220, 78);
    this.background.lineBetween(WORLD_WIDTH - 220, WORLD_HEIGHT - 78, WORLD_WIDTH - 80, WORLD_HEIGHT - 78);
  }

  private createCore(): void {
    const aura = this.add.circle(0, 0, 86, 0x35e6cf, 0.055).setStrokeStyle(1, 0x68f6d2, 0.2);
    this.coreBody = this.add.graphics();
    this.drawCore();
    this.coreView = this.add.container(this.sim.core.x, this.sim.core.y, [aura, this.coreBody]).setDepth(4);
  }

  private drawCore(): void {
    const graphics = this.coreBody;
    graphics.clear();
    graphics.lineStyle(2, 0x68f6d2, 0.8);
    graphics.strokeCircle(0, 0, 42);
    graphics.lineStyle(1, 0x68f6d2, 0.28);
    graphics.strokeCircle(0, 0, 55);
    graphics.fillStyle(0x0c2430, 1);
    graphics.fillCircle(0, 0, 31);
    graphics.fillStyle(0x68f6d2, 0.88);
    graphics.fillPoints([
      new Phaser.Geom.Point(0, -21),
      new Phaser.Geom.Point(18, -10),
      new Phaser.Geom.Point(18, 11),
      new Phaser.Geom.Point(0, 21),
      new Phaser.Geom.Point(-18, 11),
      new Phaser.Geom.Point(-18, -10),
    ], true);
    graphics.fillStyle(0x07111f, 1);
    graphics.fillCircle(0, 0, 10);
    graphics.fillStyle(0xe5fff9, 1);
    graphics.fillCircle(0, 0, 4);
  }

  private createPlayer(): void {
    const glow = this.add.circle(0, 0, 31, 0x8df6ff, 0.09);
    this.playerBody = this.add.graphics();
    this.playerBody.fillStyle(0xe5fff9, 1);
    this.playerBody.fillPoints([
      new Phaser.Geom.Point(22, 0),
      new Phaser.Geom.Point(-12, 13),
      new Phaser.Geom.Point(-7, 0),
      new Phaser.Geom.Point(-12, -13),
    ], true);
    this.playerBody.fillStyle(0x46d9ef, 1);
    this.playerBody.fillTriangle(-6, -8, 9, 0, -6, 8);
    this.playerBody.lineStyle(2, 0x07111f, 0.8);
    this.playerBody.lineBetween(-2, 0, 24, 0);
    this.playerView = this.add
      .container(this.sim.player.x, this.sim.player.y, [glow, this.playerBody])
      .setDepth(8);
  }

  private rebuildDistrictViews(): void {
    for (const view of this.relayViews.values()) {
      view.body.destroy();
      view.label.destroy();
    }
    this.relayViews.clear();
    for (const view of this.enemyViews.values()) view.container.destroy();
    this.enemyViews.clear();
    for (const view of this.projectileViews.values()) view.destroy();
    this.projectileViews.clear();

    for (const relay of this.sim.relays) {
      const body = this.add.graphics().setDepth(4);
      const label = this.add
        .text(relay.x, relay.y + 42, `R-0${relay.id}`, {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: '#5d8095',
          letterSpacing: 2,
        })
        .setOrigin(0.5)
        .setDepth(5);
      this.relayViews.set(relay.id, { body, label });
    }
    this.renderSimulation();
    this.ui.update(this.sim);
  }

  private renderSimulation(): void {
    const pulse = 1 + Math.sin(this.sim.elapsed * 3.2) * 0.025;
    this.coreView.setPosition(this.sim.core.x, this.sim.core.y).setScale(pulse);
    this.coreBody.setAlpha(this.sim.core.hp <= 35 ? 0.65 + Math.sin(this.sim.elapsed * 12) * 0.25 : 1);

    this.playerView
      .setPosition(this.sim.player.x, this.sim.player.y)
      .setRotation(Math.atan2(this.sim.player.aimY, this.sim.player.aimX));
    this.playerView.setAlpha(
      this.sim.player.invulnerability > 0 && Math.floor(this.sim.elapsed * 20) % 2 === 0 ? 0.38 : 1,
    );
    this.playerView.setScale(this.sim.player.dashTimer > 0 ? 1.24 : 1);

    this.drawNetwork();
    this.renderRelays();
    this.renderEnemies();
    this.renderProjectiles();
  }

  private drawNetwork(): void {
    this.networkGraphics.clear();
    this.cableGraphics.clear();
    this.networkGraphics.fillStyle(0x49e7d1, 0.035);
    this.networkGraphics.fillCircle(this.sim.core.x, this.sim.core.y, 108);

    for (const relay of this.sim.relays) {
      if (!relay.active) continue;
      this.networkGraphics.fillStyle(0x49e7d1, 0.04);
      this.networkGraphics.fillCircle(relay.x, relay.y, 82);
      this.networkGraphics.lineStyle(64, 0x49e7d1, 0.018);
      this.networkGraphics.lineBetween(this.sim.core.x, this.sim.core.y, relay.x, relay.y);

      this.cableGraphics.lineStyle(10, 0x49e7d1, 0.08);
      this.cableGraphics.lineBetween(this.sim.core.x, this.sim.core.y, relay.x, relay.y);
      this.cableGraphics.lineStyle(2, 0x68f6d2, 0.72);
      this.cableGraphics.lineBetween(this.sim.core.x, this.sim.core.y, relay.x, relay.y);

      const travel = (this.sim.elapsed * 0.42 + relay.id * 0.19) % 1;
      const x = Phaser.Math.Linear(this.sim.core.x, relay.x, travel);
      const y = Phaser.Math.Linear(this.sim.core.y, relay.y, travel);
      this.cableGraphics.fillStyle(0xe5fff9, 0.95);
      this.cableGraphics.fillCircle(x, y, 3.5);
    }
  }

  private renderRelays(): void {
    for (const relay of this.sim.relays) {
      const view = this.relayViews.get(relay.id);
      if (!view) continue;
      const graphics = view.body;
      graphics.clear();

      if (relay.active) {
        graphics.fillStyle(0x68f6d2, 0.07);
        graphics.fillCircle(relay.x, relay.y, 46 + Math.sin(this.sim.elapsed * 4 + relay.id) * 2);
        graphics.lineStyle(2, 0x68f6d2, 0.85);
        graphics.strokeCircle(relay.x, relay.y, 29);
        graphics.lineStyle(1, 0x68f6d2, 0.35);
        graphics.strokeCircle(relay.x, relay.y, 37);
        graphics.fillStyle(0x68f6d2, 0.82);
        graphics.fillCircle(relay.x, relay.y, 15);
        graphics.fillStyle(0xe5fff9, 1);
        graphics.fillCircle(relay.x, relay.y, 5);
        if (relay.hp < relay.maxHp) {
          graphics.fillStyle(0x142535, 0.95);
          graphics.fillRoundedRect(relay.x - 28, relay.y - 48, 56, 5, 2);
          graphics.fillStyle(relay.hp <= 20 ? 0xff315d : 0xffad42, 1);
          graphics.fillRoundedRect(relay.x - 28, relay.y - 48, 56 * (relay.hp / relay.maxHp), 5, 2);
        }
        view.label.setColor('#68f6d2');
      } else {
        graphics.lineStyle(2, 0x486b80, 0.66);
        graphics.strokeCircle(relay.x, relay.y, 29);
        graphics.lineStyle(1, 0x486b80, 0.28);
        graphics.strokeCircle(relay.x, relay.y, 37);
        graphics.fillStyle(0x132533, 0.95);
        graphics.fillCircle(relay.x, relay.y, 15);
        graphics.fillStyle(0x5d8095, 0.75);
        graphics.fillCircle(relay.x, relay.y, 4);
        if (relay.activation > 0) {
          graphics.lineStyle(5, 0x8df6ff, 0.95);
          graphics.beginPath();
          graphics.arc(
            relay.x,
            relay.y,
            34,
            -Math.PI / 2,
            -Math.PI / 2 + Math.PI * 2 * relay.activation,
          );
          graphics.strokePath();
        }
        view.label.setColor('#5d8095');
      }
    }
  }

  private renderEnemies(): void {
    const livingIds = new Set(this.sim.enemies.map((enemy) => enemy.id));
    for (const [id, view] of this.enemyViews) {
      if (!livingIds.has(id)) {
        view.container.destroy();
        this.enemyViews.delete(id);
      }
    }

    for (const enemy of this.sim.enemies) {
      let view = this.enemyViews.get(enemy.id);
      if (!view) {
        view = this.createEnemyView(enemy);
        this.enemyViews.set(enemy.id, view);
      }
      view.container.setPosition(enemy.x, enemy.y);
      view.container.rotation += enemy.type === 'cutter' ? 0.035 : enemy.type === 'leech' ? -0.012 : 0.008;
      view.body.setAlpha(enemy.flash > 0 ? 0.35 : 1);
      this.drawEnemyHealth(view.health, enemy);
    }
  }

  private createEnemyView(enemy: EnemyState): EnemyView {
    const body = this.add.graphics();
    const health = this.add.graphics();
    const color = enemy.type === 'hunter' ? 0xff577f : enemy.type === 'cutter' ? 0xffad42 : 0xc27aff;
    body.fillStyle(color, 0.12);
    body.fillCircle(0, 0, enemy.radius + 9);
    body.lineStyle(2, color, 0.95);
    body.fillStyle(color, 0.78);

    if (enemy.type === 'hunter') {
      body.fillPoints([
        new Phaser.Geom.Point(19, 0),
        new Phaser.Geom.Point(0, 14),
        new Phaser.Geom.Point(-19, 0),
        new Phaser.Geom.Point(0, -14),
      ], true);
      body.strokeTriangle(19, 0, -12, 11, -12, -11);
    } else if (enemy.type === 'cutter') {
      body.fillRect(-13, -13, 26, 26);
      body.lineStyle(3, 0x07111f, 0.8);
      body.lineBetween(-18, 0, 18, 0);
      body.lineBetween(0, -18, 0, 18);
    } else {
      body.fillCircle(0, 0, 16);
      body.lineStyle(2, color, 0.9);
      body.strokeCircle(0, 0, 21);
      body.fillStyle(0x07111f, 1);
      body.fillCircle(0, 0, 7);
      body.fillStyle(0xf1e7ff, 0.9);
      body.fillCircle(0, 0, 2.5);
    }
    const container = this.add.container(enemy.x, enemy.y, [body, health]).setDepth(7);
    return { container, body, health };
  }

  private drawEnemyHealth(graphics: Phaser.GameObjects.Graphics, enemy: EnemyState): void {
    graphics.clear();
    if (enemy.hp >= enemy.maxHp) return;
    graphics.fillStyle(0x07111f, 0.88);
    graphics.fillRoundedRect(-18, -enemy.radius - 11, 36, 4, 2);
    graphics.fillStyle(0xff577f, 1);
    graphics.fillRoundedRect(-18, -enemy.radius - 11, 36 * (enemy.hp / enemy.maxHp), 4, 2);
  }

  private renderProjectiles(): void {
    const liveIds = new Set(this.sim.projectiles.map((projectile) => projectile.id));
    for (const [id, view] of this.projectileViews) {
      if (!liveIds.has(id)) {
        view.destroy();
        this.projectileViews.delete(id);
      }
    }

    for (const projectile of this.sim.projectiles) {
      let view = this.projectileViews.get(projectile.id);
      if (!view) {
        view = this.add
          .circle(projectile.x, projectile.y, projectile.radius, 0xe5fff9, 1)
          .setStrokeStyle(4, 0x46d9ef, 0.35)
          .setDepth(9);
        this.projectileViews.set(projectile.id, view);
      }
      view.setPosition(projectile.x, projectile.y);
    }
  }

  private spawnBurst(x: number, y: number, color: number, count: number, reach: number): void {
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + Math.random() * 0.35;
      const dot = this.add.circle(x, y, 2 + Math.random() * 2, color, 0.9).setDepth(10);
      this.tweens.add({
        targets: dot,
        x: x + Math.cos(angle) * reach * (0.55 + Math.random() * 0.55),
        y: y + Math.sin(angle) * reach * (0.55 + Math.random() * 0.55),
        alpha: 0,
        scale: 0.2,
        duration: 260 + Math.random() * 180,
        ease: 'Cubic.easeOut',
        onComplete: () => dot.destroy(),
      });
    }
  }

  private spawnRing(x: number, y: number, color: number, radius: number): void {
    const ring = this.add.circle(x, y, 20, color, 0).setStrokeStyle(3, color, 0.9).setDepth(10);
    this.tweens.add({
      targets: ring,
      displayWidth: radius * 2,
      displayHeight: radius * 2,
      alpha: 0,
      duration: 520,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
  }

  private flashScreen(color: number): void {
    const overlay = this.add.rectangle(0, 0, WORLD_WIDTH, WORLD_HEIGHT, color, 0.16).setOrigin(0).setDepth(30);
    this.tweens.add({
      targets: overlay,
      alpha: 0,
      duration: 180,
      onComplete: () => overlay.destroy(),
    });
  }

  private restartRun(): void {
    this.sim.startNewRun();
    this.rebuildDistrictViews();
    this.ui.reset();
    this.running = true;
    this.paused = false;
    this.accumulator = 0;
    this.resumeAudio();
    this.ui.showToast('NOVA TRANSMISSÃO INICIADA', 'signal');
  }

  private setPaused(paused: boolean): void {
    if (!this.running) return;
    this.paused = paused;
    this.ui.setPaused(paused);
    if (!paused) {
      this.accumulator = 0;
      this.resumeAudio();
    }
  }

  private resumeAudio(): void {
    if (!this.audioContext) this.audioContext = new AudioContext();
    if (this.audioContext.state === 'suspended') void this.audioContext.resume();
  }

  private playTone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    if (!this.audioContext || this.audioContext.state !== 'running') return;
    const oscillator = this.audioContext.createOscillator();
    const gain = this.audioContext.createGain();
    const now = this.audioContext.currentTime;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(35, frequency * 0.72), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain).connect(this.audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  private playChord(frequencies: number[], duration: number): void {
    frequencies.forEach((frequency, index) => {
      window.setTimeout(() => this.playTone(frequency, duration, 'sine', 0.035), index * 55);
    });
  }
}
