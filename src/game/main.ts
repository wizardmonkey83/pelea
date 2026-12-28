import Phaser from 'phaser';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import { openDictionary } from './dictionary.ts';
import { ForageScene } from './forage-scene.ts';
import { JoinScene } from './join-scene.ts';
import { MenuScene } from './menu-scene.ts';
import { startMusic } from './music.ts';
import { PauseScene } from './pause-scene.ts';
import { options } from './save.ts';
import { SetupScene } from './setup-scene.ts';
import { shared } from './state.ts';
import { setText } from './text.ts';
import { C, FINE, H, W, hex, sharpen } from './theme.ts';
import { loadToys, makeToys } from './toy.ts';
import { ToyBattleScene } from './toy-battle.ts';
import { ToyConquestScene } from './toy-map.ts';
import { TugScene } from './tug-scene.ts';

class BootScene extends Phaser.Scene {
  constructor() { super('boot'); }
  preload(): void { sharpen(this); loadToys(this); }
  create(): void {
    makeToys(this);
    // The words load behind the menus. Only a match has to wait for them, and it says so if they are missing.
    openDictionary().catch((err: unknown) => console.error(err));
    this.scene.start('menu');
  }
}

setText(options().language);
startMusic();
await Promise.all(['600', '700'].map((weight) => document.fonts.load(`${weight} 32px Fredoka`))).catch(() => undefined);
const game = new Phaser.Game({
  type: Phaser.AUTO, width: Math.round(W * FINE), height: Math.round(H * FINE), backgroundColor: hex(C.night), disableContextMenu: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [BootScene, MenuScene, JoinScene, SetupScene, ToyConquestScene, ToyBattleScene, ForageScene, TugScene, PauseScene],
});
if (import.meta.env.DEV) Object.assign(window, { pelea: { game, shared } });
