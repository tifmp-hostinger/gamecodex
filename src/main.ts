import Phaser from 'phaser';
import './style.css';
import { GameScene } from './game/GameScene';
import { WORLD_HEIGHT, WORLD_WIDTH } from './game/sim/GameSimulation';
import { GameUI } from './ui/GameUI';

const uiRoot = document.querySelector<HTMLElement>('#ui-root');
if (!uiRoot) throw new Error('Contêiner da interface não encontrado.');

const ui = new GameUI(uiRoot);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WORLD_WIDTH,
  height: WORLD_HEIGHT,
  backgroundColor: '#050b14',
  scene: [new GameScene(ui)],
  render: {
    antialias: true,
    pixelArt: false,
    roundPixels: false,
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
  },
  input: {
    activePointers: 3,
  },
});
