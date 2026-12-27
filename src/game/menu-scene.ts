import type Phaser from 'phaser';
import { ANIMALS, SKILLS } from '../core/animals.ts';
import { BIOMES, type Biome } from '../core/map.ts';
import { shuffle } from '../core/rng.ts';
import { BaseScene, type Action, type PanelKind } from './base-scene.ts';
import { seats as padSeats } from './controllers.ts';
import { playMusic } from './music.ts';
import { play } from './sfx.ts';
import { makeSeat, type MatchSetup } from './state.ts';
import { C, H, W, label, panel } from './theme.ts';
import { act, toy } from './toy.ts';

const GAMES = [
  { id: 'conquest', name: 'Conquest', about: 'Take over the whole map, one word battle at a time.' },
  { id: 'tug', name: 'Tug-of-war', about: 'Every word pulls the rope. Drag your rival into the pit.' },
] as const;
const choice = { game: 0, duo: false, animal: 0, rival: 1, rivals: 1, biome: 0, skill: 0 };

interface Row { name: string; value: () => string; change: (step: number) => void; plain?: boolean; /** Shown as a corner icon rather than in the list. */ corner?: PanelKind }

export class MenuScene extends BaseScene {
  private row = 0;
  private list!: Phaser.GameObjects.Container;
  /** The chosen map. */
  private map!: Phaser.GameObjects.Image;
  private about!: Phaser.GameObjects.Text;
  private you!: Phaser.GameObjects.Sprite;
  private them!: Phaser.GameObjects.Sprite;
  private names: Phaser.GameObjects.Text[] = [];
  constructor() { super('menu'); }

  create(): void {
    this.setupInput();
    padSeats.end();
    playMusic('menu');
    this.map = this.add.image(0, 0, `toy-menu-${this.biome.id}`).setOrigin(0).setDepth(1);
    this.add.rectangle(W / 2, H / 2, W, H, 0x0d3a55, 0.45).setDepth(80);
    label(this, W / 2 + 6, 112, 'PELEA', 150, 0x7a2f22);
    label(this, W / 2, 104, 'PELEA', 150, C.gold);
    label(this, W / 2, 206, 'wild words, fierce animals', 34);
    this.you = toy(this, 'lion', 860, 1.35, false, 'idle').setX(280);
    this.them = toy(this, 'croc', 860, 1.35, true, 'idle').setX(W - 280);
    this.names = [280, W - 280].map((x) => label(this, x, 905, '', 44, C.gold).setStroke('#0d3a55', 10));
    this.list = this.add.container(0, 0);
    this.about = label(this, W / 2, 968, '', 30);
    for (const o of this.children.list as Phaser.GameObjects.Image[]) if (!o.depth) o.setDepth(90);
    this.addCorners();
    this.paint();
  }

  update(time: number): void { this.pollPads(time); }

  private get tug(): boolean { return GAMES[choice.game].id === 'tug'; }
  private get biome(): Biome { return BIOMES[choice.biome]; }
  /** Conquest is always one player against the computer. */
  private get duo(): boolean { return this.tug && choice.duo; }

  private rows(): Row[] {
    const wrap = (n: number, step: number, size: number) => (n + step + size) % size;
    const title = (i: number) => ANIMALS[i].title.replace(/^the /i, '');
    const { tug, duo } = this;
    return [
      { name: 'Game', value: () => GAMES[choice.game].name, change: (n) => { choice.game = wrap(choice.game, n, GAMES.length); } },
      ...(tug ? [{ name: 'Players', value: () => (duo ? '2 on this screen' : '1 vs rival'), change: () => { choice.duo = !choice.duo; } }] : []),
      // Two players cannot share an animal, so stepping onto a taken one skips past it.
      { name: duo ? 'Player 1' : 'Your animal', value: () => title(choice.animal), change: (n) => { do choice.animal = wrap(choice.animal, n, ANIMALS.length); while (choice.animal === choice.rival); } },
      { name: duo ? 'Player 2' : 'Rival', value: () => title(choice.rival), change: (n) => { do choice.rival = wrap(choice.rival, n, ANIMALS.length); while (choice.rival === choice.animal); } },
      ...(tug ? [] : [{ name: 'How many rivals', value: () => `${choice.rivals}`, change: (n: number) => { choice.rivals = 1 + wrap(choice.rivals - 1, n, 3); } }]),
      { name: 'Map', value: () => this.biome.name, change: (n) => { choice.biome = wrap(choice.biome, n, BIOMES.length); } },
      ...(duo ? [] : [{ name: 'Rival skill', value: () => SKILLS[choice.skill].name, change: (n: number) => { choice.skill = wrap(choice.skill, n, SKILLS.length); } }]),
      { name: 'Start', value: () => '', change: () => this.launch(), plain: true },
      // Only the desktop app can close itself; it serves the game from app://.
      ...(location.protocol === 'app:' ? [{ name: 'Quit', value: () => '', change: () => window.close(), plain: true }] : []),
      { name: 'Settings', value: () => '', change: () => this.togglePanel('settings'), plain: true, corner: 'settings' },
      { name: 'How to play', value: () => '', change: () => this.togglePanel('help'), plain: true, corner: 'help' },
    ];
  }

  protected onAction(a: Action): void {
    const rows = this.rows();
    if (a === 'up' || a === 'down') { this.row = (this.row + (a === 'up' ? -1 : 1) + rows.length) % rows.length; play('tick'); this.paint(); }
    if ((a === 'left' || a === 'right') && rows[this.row].corner) { this.row = rows.findIndex((r) => r.corner === (a === 'left' ? 'settings' : 'help')); play('tick'); this.paint(); return; }
    if (a === 'left' || a === 'right') { if (!rows[this.row].plain) this.change(a === 'left' ? -1 : 1); }
    if (a === 'ok') this.change(1);
    if (a === 'menu') this.launch();
  }

  private change(step: number): void {
    const row = this.rows()[this.row];
    play('pick');
    row.change(step);
    if (!row.plain) this.paint();
  }

  private paint(): void {
    const rows = this.rows();
    this.row = Math.min(this.row, rows.length - 1);
    this.list.removeAll(true);
    const count = rows.filter((r) => !r.corner).length, pitch = Math.min(96, 680 / count), h = pitch - 8, top = 250 + (680 - pitch * count) / 2 + pitch / 2;
    this.pointCorner(rows[this.row].corner ?? null);
    rows.forEach((r, i) => {
      if (r.corner) return;
      const y = top + i * pitch, on = i === this.row, text = r.value();
      const box = this.add.rectangle(W / 2, y, 800, h, C.gold, on ? 0.12 : 0).setStrokeStyle(on ? 6 : 0, C.gold).setInteractive({ useHandCursor: true });
      box.on('pointermove', () => { if (this.row !== i) { this.row = i; this.paint(); } });
      box.on('pointerdown', (p: Phaser.Input.Pointer) => { this.row = i; this.change(!r.plain && p.x < W / 2 + 60 ? -1 : 1); });
      this.list.add([panel(this, W / 2, y, 800, h), box, label(this, r.plain ? W / 2 : W / 2 - 370, y - 2, r.name, r.plain ? 36 : 30, r.plain ? C.gold : C.cream, r.plain ? 0.5 : 0)]);
      if (text) this.list.add(label(this, W / 2 + 160, y - 2, `< ${text} >`, 32, C.gold));
    });

    this.map.setTexture(`toy-menu-${this.biome.id}`);
    this.portraits();
    this.about.setText(this.describe(rows[this.row].name));
  }

  private describe(row: string): string {
    if (row === 'Your animal') return ANIMALS[choice.animal].blurb;
    if (row === 'Rival') return ANIMALS[choice.rival].blurb;
    return GAMES[choice.game].about;
  }

  private portraits(): void {
    const { duo } = this;
    this.names[0].setText(duo ? 'Player 1' : 'You'); this.names[1].setText(duo ? 'Player 2' : ANIMALS[choice.rival].name);
    for (const [img, i] of [[this.you, choice.animal], [this.them, choice.rival]] as const) act(img.setTexture(`toy-${ANIMALS[i].id}`), 'idle');
  }

  private launch(): void {
    const me = ANIMALS[choice.animal], rival = ANIMALS[choice.rival], seats = [makeSeat(me, 0), makeSeat(rival, this.duo ? 1 : null, choice.skill)];
    if (!this.tug) seats.push(...shuffle(ANIMALS.filter((a) => a !== me && a !== rival), Math.random).slice(0, choice.rivals - 1).map((a) => makeSeat(a, null, choice.skill)));
    this.scene.start(this.tug ? 'tug' : 'conquest', { seats, biome: this.biome } satisfies MatchSetup);
  }
}
