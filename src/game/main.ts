import Phaser from 'phaser';
import '@fontsource/fredoka/latin-600.css';
import { Definitions } from '../core/definitions.ts';
import { Lexicon } from '../core/words.ts';
import { ForageScene } from './forage-scene.ts';
import { MenuScene } from './menu-scene.ts';
import { startMusic } from './music.ts';
import { PauseScene } from './pause-scene.ts';
import { shared } from './state.ts';
import { C, H, W, hex, label } from './theme.ts';
import { loadToys, makeToys } from './toy.ts';
import { ToyBattleScene } from './toy-battle.ts';
import { ToyConquestScene } from './toy-map.ts';
import { TugScene } from './tug-scene.ts';

class BootScene extends Phaser.Scene {
  constructor() { super('boot'); }
  preload(): void { loadToys(this); }
  create(): void {
    const status = label(this, W / 2, H / 2, 'Loading words...', 48);
    void this.load_(status);
  }
  private async load_(status: Phaser.GameObjects.Text): Promise<void> {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}data/words.txt`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      shared.lex = new Lexicon(await res.text());
      // Meanings are a nicety, so play does not wait for them.
      void fetch(`${import.meta.env.BASE_URL}data/definitions.txt`).then(async (r) => { if (r.ok) shared.defs = new Definitions(await r.text()); }).catch(() => undefined);
      makeToys(this);
      this.scene.start('menu');
    } catch (err) {
      console.error(err);
      status.setText('Could not load the word list.\nPlease refresh to try again.');
    }
  }
}

startMusic();
await document.fonts.load('600 32px Fredoka').catch(() => undefined);
const game = new Phaser.Game({
  type: Phaser.AUTO, width: W, height: H, backgroundColor: hex(C.night), disableContextMenu: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [BootScene, MenuScene, ToyConquestScene, ToyBattleScene, ForageScene, TugScene, PauseScene],
});
if (import.meta.env.DEV) Object.assign(window, { pelea: { game, shared } });
