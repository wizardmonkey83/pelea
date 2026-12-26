import Phaser from 'phaser';
import '@fontsource/jersey-10/latin-400.css';
import { SAVANNA, buildTerrain } from '../core/map.ts';
import { Lexicon } from '../core/words.ts';
import { BattleScene } from './battle-scene.ts';
import { BlitzScene } from './blitz-scene.ts';
import { ConquestScene } from './conquest-scene.ts';
import { MenuScene } from './menu-scene.ts';
import { makeSprites, makeTerrain } from './sprites.ts';
import { shared } from './state.ts';
import { C, H, W, hex, label } from './theme.ts';

class BootScene extends Phaser.Scene {
  constructor() { super('boot'); }
  create(): void {
    const status = label(this, W / 2, H / 2, 'Loading words...', 48);
    void this.load_(status);
  }
  private async load_(status: Phaser.GameObjects.Text): Promise<void> {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}data/words.txt`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      shared.lex = new Lexicon(await res.text());
      shared.terrain = buildTerrain(SAVANNA);
      makeSprites(this);
      makeTerrain(this, shared.terrain);
      this.scene.start('menu');
    } catch (err) {
      console.error(err);
      status.setText('Could not load the word list.\nPlease refresh to try again.');
    }
  }
}

await document.fonts.load('400 32px "Jersey 10"').catch(() => undefined);
const game = new Phaser.Game({
  type: Phaser.AUTO, width: W, height: H, pixelArt: true, backgroundColor: hex(C.night), disableContextMenu: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [BootScene, MenuScene, ConquestScene, BattleScene, BlitzScene],
});
if (import.meta.env.DEV) Object.assign(window, { pelea: { game, shared } });
