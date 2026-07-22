import type { GameSimulation } from '../game/sim/GameSimulation';
import type { UpgradeDefinition, UpgradeId } from '../game/sim/types';

interface UICallbacks {
  onStart: () => void;
  onRestart: () => void;
  onPause: () => void;
  onResume: () => void;
}

interface TouchState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  fire: boolean;
  interact: boolean;
}

export class GameUI {
  readonly touch: TouchState = {
    up: false,
    down: false,
    left: false,
    right: false,
    fire: false,
    interact: false,
  };

  usingTouch = false;

  private callbacks: UICallbacks = {
    onStart: () => undefined,
    onRestart: () => undefined,
    onPause: () => undefined,
    onResume: () => undefined,
  };

  private dashQueued = false;
  private overchargeQueued = false;
  private toastTimer = 0;
  private upgradeChoices: UpgradeDefinition[] = [];
  private upgradeCallback: ((id: UpgradeId) => void) | undefined;

  private readonly hud: HTMLElement;
  private readonly startOverlay: HTMLElement;
  private readonly upgradeOverlay: HTMLElement;
  private readonly upgradeCards: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly endOverlay: HTMLElement;
  private readonly endTitle: HTMLElement;
  private readonly endCopy: HTMLElement;
  private readonly endStats: HTMLElement;
  private readonly health: HTMLElement;
  private readonly energyFill: HTMLElement;
  private readonly energyValue: HTMLElement;
  private readonly dashFill: HTMLElement;
  private readonly coreFill: HTMLElement;
  private readonly coreValue: HTMLElement;
  private readonly objective: HTMLElement;
  private readonly district: HTMLElement;
  private readonly salvage: HTMLElement;
  private readonly powerState: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly toast: HTMLElement;

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <section class="hud is-hidden" aria-label="Informações do jogo">
        <div class="hud-cluster hud-cluster--pilot">
          <div class="hud-kicker">DRONE // L-07</div>
          <div class="status-row">
            <span class="status-label">INTEGRIDADE</span>
            <div class="health-pips" aria-label="Integridade"></div>
          </div>
          <div class="meter-row">
            <span>ENERGIA</span>
            <div class="meter"><i class="energy-fill"></i></div>
            <b class="energy-value">100</b>
          </div>
          <div class="meter-row meter-row--dash">
            <span>IMPULSO</span>
            <div class="meter meter--dash"><i class="dash-fill"></i></div>
          </div>
        </div>

        <div class="objective-chip">
          <span class="signal-dot"></span>
          <strong class="objective-text">RECONECTE OS RELÉS</strong>
        </div>

        <div class="hud-cluster hud-cluster--network">
          <button class="icon-button pause-button" type="button" aria-label="Pausar jogo">Ⅱ</button>
          <div>
            <div class="district-label">DISTRITO 01</div>
            <div class="salvage-label"><span>✦</span> <b>000</b> SUCATA</div>
          </div>
          <div class="core-status">
            <div class="core-copy"><span>NÚCLEO</span><b class="core-value">100%</b></div>
            <div class="meter meter--core"><i class="core-fill"></i></div>
          </div>
        </div>

        <div class="power-state"><span></span> FORA DA REDE</div>
        <div class="context-prompt" aria-live="polite"></div>
      </section>

      <div class="toast" aria-live="polite"></div>

      <section class="overlay start-overlay" aria-labelledby="game-title">
        <div class="start-grid"></div>
        <div class="start-panel">
          <div class="eyebrow"><span></span> SINAL DE EMERGÊNCIA // 01</div>
          <h1 id="game-title">LUMEN<br /><em>RELAY</em></h1>
          <p class="tagline">A cidade apagou. Você ainda pulsa.</p>
          <p class="intro">Reconecte os três relés, proteja a rede dos invasores e escolha quanto risco aceitar antes de extrair.</p>
          <div class="loop-steps" aria-label="Loop do jogo">
            <div><b>01</b><span>RECONECTE</span></div>
            <i></i>
            <div><b>02</b><span>DEFENDA</span></div>
            <i></i>
            <div><b>03</b><span>DECIDA</span></div>
          </div>
          <button class="primary-button start-button" type="button"><span>ENERGIZAR SISTEMA</span><b>↗</b></button>
          <div class="controls-line">
            <span><kbd>WASD</kbd> MOVER</span>
            <span><kbd>CLICK</kbd> DISPARAR</span>
            <span><kbd>SPACE</kbd> ESQUIVA</span>
            <span><kbd>E</kbd> CONECTAR</span>
          </div>
        </div>
        <div class="build-mark">BUILD 0.1 // CIDADE ALTA</div>
      </section>

      <section class="overlay upgrade-overlay is-hidden" aria-labelledby="upgrade-title">
        <div class="modal-panel upgrade-panel">
          <div class="eyebrow"><span></span> DISTRITO ESTABILIZADO</div>
          <h2 id="upgrade-title">ESCOLHA UM MÓDULO</h2>
          <p class="upgrade-subtitle">A rede aprendeu com a travessia. Selecione uma alteração para o próximo distrito.</p>
          <div class="upgrade-cards"></div>
          <div class="keyboard-note"><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> também selecionam</div>
        </div>
      </section>

      <section class="overlay pause-overlay is-hidden" aria-labelledby="pause-title">
        <div class="modal-panel compact-panel">
          <div class="eyebrow"><span></span> SINAL SUSPENSO</div>
          <h2 id="pause-title">PAUSADO</h2>
          <p>A tempestade espera. Por enquanto.</p>
          <button class="primary-button resume-button" type="button"><span>CONTINUAR</span><b>↗</b></button>
          <button class="text-button restart-pause-button" type="button">REINICIAR TRANSMISSÃO</button>
        </div>
      </section>

      <section class="overlay end-overlay is-hidden" aria-labelledby="end-title">
        <div class="modal-panel end-panel">
          <div class="end-glyph">◉</div>
          <div class="eyebrow"><span></span> FIM DA TRANSMISSÃO</div>
          <h2 id="end-title">SINAL PERDIDO</h2>
          <p class="end-copy"></p>
          <div class="end-stats"></div>
          <button class="primary-button restart-button" type="button"><span>NOVA TRANSMISSÃO</span><b>↻</b></button>
        </div>
      </section>

      <section class="touch-controls" aria-label="Controles de toque">
        <div class="touch-stick">
          <button data-touch="up" aria-label="Mover para cima">▲</button>
          <button data-touch="left" aria-label="Mover para esquerda">◀</button>
          <button data-touch="down" aria-label="Mover para baixo">▼</button>
          <button data-touch="right" aria-label="Mover para direita">▶</button>
        </div>
        <div class="touch-actions">
          <button data-touch="overcharge" class="touch-small" aria-label="Sobrecarga">Q</button>
          <button data-touch="dash" aria-label="Esquiva">↯</button>
          <button data-touch="interact" aria-label="Interagir">E</button>
          <button data-touch="fire" class="touch-fire" aria-label="Disparar">✦</button>
        </div>
      </section>
    `;

    this.hud = required(root, '.hud');
    this.startOverlay = required(root, '.start-overlay');
    this.upgradeOverlay = required(root, '.upgrade-overlay');
    this.upgradeCards = required(root, '.upgrade-cards');
    this.pauseOverlay = required(root, '.pause-overlay');
    this.endOverlay = required(root, '.end-overlay');
    this.endTitle = required(root, '#end-title');
    this.endCopy = required(root, '.end-copy');
    this.endStats = required(root, '.end-stats');
    this.health = required(root, '.health-pips');
    this.energyFill = required(root, '.energy-fill');
    this.energyValue = required(root, '.energy-value');
    this.dashFill = required(root, '.dash-fill');
    this.coreFill = required(root, '.core-fill');
    this.coreValue = required(root, '.core-value');
    this.objective = required(root, '.objective-text');
    this.district = required(root, '.district-label');
    this.salvage = required(root, '.salvage-label b');
    this.powerState = required(root, '.power-state');
    this.prompt = required(root, '.context-prompt');
    this.toast = required(root, '.toast');

    required<HTMLButtonElement>(root, '.start-button').addEventListener('click', () => {
      this.startOverlay.classList.add('is-hidden');
      this.hud.classList.remove('is-hidden');
      this.callbacks.onStart();
    });
    required<HTMLButtonElement>(root, '.pause-button').addEventListener('click', () => this.callbacks.onPause());
    required<HTMLButtonElement>(root, '.resume-button').addEventListener('click', () => this.callbacks.onResume());
    required<HTMLButtonElement>(root, '.restart-button').addEventListener('click', () => this.callbacks.onRestart());
    required<HTMLButtonElement>(root, '.restart-pause-button').addEventListener('click', () => this.callbacks.onRestart());

    this.bindTouchControls(root);
  }

  setCallbacks(callbacks: UICallbacks): void {
    this.callbacks = callbacks;
  }

  update(sim: GameSimulation): void {
    const healthPips = Array.from({ length: sim.player.maxHp }, (_, index) =>
      `<i class="${index < sim.player.hp ? 'is-full' : ''}"></i>`,
    ).join('');
    if (this.health.innerHTML !== healthPips) this.health.innerHTML = healthPips;

    const energyPercent = (sim.player.energy / sim.player.maxEnergy) * 100;
    this.energyFill.style.width = `${energyPercent}%`;
    this.energyValue.textContent = String(Math.ceil(sim.player.energy));

    const dashPercent = sim.player.dashCooldown <= 0
      ? 100
      : (1 - sim.player.dashCooldown / sim.player.dashRecharge) * 100;
    this.dashFill.style.width = `${Math.max(0, dashPercent)}%`;

    const corePercent = Math.ceil((sim.core.hp / sim.core.maxHp) * 100);
    this.coreFill.style.width = `${corePercent}%`;
    this.coreValue.textContent = `${corePercent}%`;
    this.coreFill.classList.toggle('is-danger', corePercent <= 35);

    this.district.textContent = `DISTRITO 0${sim.district}`;
    this.salvage.textContent = sim.salvage.toString().padStart(3, '0');

    const active = sim.getActiveRelayCount();
    if (sim.phase === 'connecting') {
      this.objective.textContent = `RECONECTE OS RELÉS · ${active}/${sim.relays.length}`;
    } else if (sim.phase === 'ready') {
      this.objective.textContent = 'REDE ESTÁVEL · RETORNE AO NÚCLEO';
    } else if (sim.phase === 'overcharge') {
      this.objective.textContent = `SOBRECARGA · ${Math.ceil(sim.overchargeTimer)}s`;
    }

    const powered = sim.isPowered(sim.player);
    this.powerState.classList.toggle('is-powered', powered);
    this.powerState.innerHTML = `<span></span> ${powered ? 'CONECTADO À REDE' : 'FORA DA REDE'}`;

    const hint = sim.getInteractionHint();
    this.prompt.textContent = hint;
    this.prompt.classList.toggle('is-visible', hint.length > 0);
  }

  showToast(message: string, tone: 'signal' | 'danger' | 'reward' = 'signal'): void {
    window.clearTimeout(this.toastTimer);
    this.toast.textContent = message;
    this.toast.dataset.tone = tone;
    this.toast.classList.add('is-visible');
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('is-visible'), 2200);
  }

  showUpgrade(
    choices: UpgradeDefinition[],
    bonus: boolean,
    onChoose: (id: UpgradeId) => void,
  ): void {
    this.upgradeChoices = choices;
    this.upgradeCallback = onChoose;
    this.upgradeCards.innerHTML = choices
      .map(
        (choice, index) => `
          <button class="upgrade-card" type="button" data-upgrade="${choice.id}">
            <span class="card-number">0${index + 1}</span>
            <b class="card-glyph">${choice.glyph}</b>
            <strong>${choice.name}</strong>
            <p>${choice.description}</p>
            <i>INSTALAR MÓDULO ↗</i>
          </button>
        `,
      )
      .join('');
    this.upgradeCards.querySelectorAll<HTMLButtonElement>('.upgrade-card').forEach((button) => {
      button.addEventListener('click', () => this.selectUpgrade(button.dataset.upgrade as UpgradeId));
    });
    const subtitle = required(this.upgradeOverlay, '.upgrade-subtitle');
    subtitle.textContent = bonus
      ? 'Sobrecarga concluída: +100 de sucata. Escolha uma alteração para o próximo distrito.'
      : 'A rede aprendeu com a travessia. Selecione uma alteração para o próximo distrito.';
    this.upgradeOverlay.classList.remove('is-hidden');
  }

  selectUpgradeByIndex(index: number): void {
    const choice = this.upgradeChoices[index];
    if (choice) this.selectUpgrade(choice.id);
  }

  showEnd(victory: boolean, sim: GameSimulation): void {
    this.endTitle.textContent = victory ? 'CIDADE REACESA' : 'SINAL PERDIDO';
    this.endCopy.textContent = victory
      ? 'A tempestade recua diante de uma cidade que voltou a pulsar.'
      : 'O circuito se fechou cedo demais. Outra unidade pode tentar novamente.';
    this.endStats.innerHTML = `
      <div><b>${sim.district}</b><span>DISTRITO</span></div>
      <div><b>${sim.kills}</b><span>INVASORES</span></div>
      <div><b>${sim.salvage}</b><span>SUCATA</span></div>
    `;
    this.endOverlay.classList.toggle('is-victory', victory);
    this.endOverlay.classList.remove('is-hidden');
  }

  setPaused(paused: boolean): void {
    this.pauseOverlay.classList.toggle('is-hidden', !paused);
  }

  reset(): void {
    this.endOverlay.classList.add('is-hidden');
    this.pauseOverlay.classList.add('is-hidden');
    this.upgradeOverlay.classList.add('is-hidden');
    this.hud.classList.remove('is-hidden');
    this.clearTouch();
  }

  consumeDash(): boolean {
    const queued = this.dashQueued;
    this.dashQueued = false;
    return queued;
  }

  consumeOvercharge(): boolean {
    const queued = this.overchargeQueued;
    this.overchargeQueued = false;
    return queued;
  }

  private selectUpgrade(id: UpgradeId): void {
    if (!this.upgradeCallback) return;
    const callback = this.upgradeCallback;
    this.upgradeCallback = undefined;
    this.upgradeOverlay.classList.add('is-hidden');
    callback(id);
  }

  private bindTouchControls(root: HTMLElement): void {
    const setAction = (action: keyof TouchState, active: boolean): void => {
      this.usingTouch = true;
      this.touch[action] = active;
    };

    root.querySelectorAll<HTMLButtonElement>('[data-touch]').forEach((button) => {
      const action = button.dataset.touch;
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        if (action === 'dash') this.dashQueued = true;
        else if (action === 'overcharge') this.overchargeQueued = true;
        else if (action && action in this.touch) setAction(action as keyof TouchState, true);
      });
      const release = (event: PointerEvent): void => {
        event.preventDefault();
        if (action && action in this.touch) setAction(action as keyof TouchState, false);
      };
      button.addEventListener('pointerup', release);
      button.addEventListener('pointercancel', release);
      button.addEventListener('lostpointercapture', release);
    });
  }

  private clearTouch(): void {
    for (const action of Object.keys(this.touch) as (keyof TouchState)[]) {
      this.touch[action] = false;
    }
    this.dashQueued = false;
    this.overchargeQueued = false;
  }
}

function required<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Elemento obrigatório não encontrado: ${selector}`);
  return element;
}
