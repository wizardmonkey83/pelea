import type Phaser from 'phaser';
import { ANIMALS } from '../core/animals.ts';
import { BIOMES } from '../core/map.ts';
import { BaseScene, type Action, type PanelKind } from './base-scene.ts';
import { choice } from './choice.ts';
import { seats as padSeats } from './controllers.ts';
import { chip } from './hints.ts';
import { playMusic } from './music.ts';
import { play } from './sfx.ts';
import { C, FACE, H, W, backdrop, buttonText, drawn, framed, label, place, plate, stand, title, type Look } from './theme.ts';
import { toy } from './toy.ts';

const GAMES = [
  { id: 'conquest', name: 'Conquest', about: 'Take over the whole map, one word battle at a time.' },
  { id: 'tug', name: 'Tug-of-war', about: 'Every word pulls the rope. Drag your rival into the pit.' },
] as const;
const PLAYERS = ['1 player', '2 players'];

interface Row { name: string; change: () => void; plain?: boolean; /** Shown as a corner icon rather than in the list. */ corner?: PanelKind }

/** The column everything stands in, and how high each row is. */
const LEFT = 176, WIDE = 800, HALF = (WIDE - 24) / 2;
const Y = { logo: 178, tag: 302, games: 484, about: 634, players: 722, next: 850, quit: 958 };
const PICKED: Look = { top: 0xffd77a, bottom: 0xffb23e, edge: 0xfff0c4, line: 3, r: 26, shade: 0.5, sheen: 0.3 }, PLAIN: Look = { top: 0x33417a, bottom: 0x1f2952, edge: 0x53659f, line: 3, r: 26, shade: 0.4 };

/** The first screen: which game, and how many players. */
export class MenuScene extends BaseScene {
  private row = 0;
  private list!: Phaser.GameObjects.Container;
  private about!: Phaser.GameObjects.Text;
  /** The controller that chose last, or null for the keyboard and mouse. Whoever moves on becomes player 1. */
  private holder: number | null = null;
  constructor() { super('menu'); }

  create(): void {
    this.setupInput();
    padSeats.end();
    this.row = 0;
    playMusic('menu');
    backdrop(this, `toy-menu-${BIOMES[choice.biome].id}`, 0.18, 2.4);
    // Darker behind the words, clear behind the animals.
    place(this, W / 2, H / 2, drawn(this, 'ui-menu-shade', W, H, (c) => { const g = c.createLinearGradient(0, 0, W * 0.72, 0); g.addColorStop(0, 'rgba(18,22,58,.94)'); g.addColorStop(0.55, 'rgba(18,22,58,.72)'); g.addColorStop(1, 'rgba(18,22,58,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }));
    const logo = this.add.image(LEFT + WIDE / 2, Y.logo, 'toy-logo'); logo.setScale(WIDE / logo.width);
    this.tweens.add({ targets: logo, y: Y.logo - 8, duration: 2400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    label(this, LEFT + WIDE / 2, Y.tag, 'WILD WORDS, FIERCE ANIMALS', 28, C.gold).setLetterSpacing(7);
    // The two who will meet, on stands of their own colours.
    [[choice.rivals[0], 1662, 838, 1.5, true], [choice.animal, 1300, 948, 1.78, false]].forEach(([a, x, y, size, flip]) => {
      const animal = ANIMALS[a as number];
      stand(this, x as number, (y as number) - 8, 330 * (size as number) * 0.72, animal.colour);
      toy(this, animal.id, y as number, size as number, flip as boolean, 'idle').setX(x as number);
    });
    this.list = this.add.container(0, 0);
    this.about = label(this, LEFT + WIDE / 2, Y.about, '', 27, C.cream);
    this.addCorners();
    const hints = this.add.container(0, 1034); let x = 0;
    for (const [keys, does] of [[['↑', '↓', '←', '→'], 'Choose'], [['Enter'], 'Select']] as const) {
      for (const k of keys) x += chip(this, hints, k, x, 0, 20, false) + 7;
      const t = label(this, x + 4, 0, does, 23, C.mist, 0); hints.add(t); x += t.width + 34;
    }
    hints.setX(LEFT + WIDE / 2 - (x - 34) / 2);
    this.paint();
  }

  update(time: number): void { this.pollPads(time); }

  private rows(): Row[] {
    return [
      { name: 'Game', change: () => { choice.game = choice.game === 'tug' ? 'conquest' : 'tug'; } },
      { name: 'Players', change: () => { choice.duo = !choice.duo; } },
      { name: 'Next', change: () => this.next(), plain: true },
      // Only the desktop app can close itself; it serves the game from app://.
      ...(location.protocol === 'app:' ? [{ name: 'Quit', change: () => window.close(), plain: true }] : []),
      { name: 'Settings', change: () => this.togglePanel('settings'), plain: true, corner: 'settings' },
      { name: 'How to play', change: () => this.togglePanel('help'), plain: true, corner: 'help' },
    ];
  }

  protected onAction(a: Action, pad: number): void {
    this.holder = pad < 0 ? null : pad;
    const rows = this.rows(), row = rows[this.row];
    if (a === 'up' || a === 'down') { this.row = (this.row + (a === 'up' ? -1 : 1) + rows.length) % rows.length; play('tick'); this.paint(); }
    if (a === 'left' || a === 'right') {
      if (row.corner) { this.row = rows.findIndex((r) => r.corner === (a === 'left' ? 'settings' : 'help')); play('tick'); this.paint(); } else if (!row.plain) this.change();
    }
    if (a === 'ok') this.change();
    if (a === 'menu') this.next();
  }

  private change(): void {
    const row = this.rows()[this.row];
    play('pick');
    row.change();
    if (!row.plain) this.paint();
  }

  private next(): void {
    if (choice.duo) this.scene.start('join', { first: this.holder }); else this.scene.start('setup');
  }

  private paint(): void {
    const rows = this.rows(), on = rows[this.row].name;
    this.list.removeAll(true);
    this.pointCorner(rows[this.row].corner ?? null);
    /** Somewhere to click: a row, and what choosing it there does. */
    const zone = (name: string, x: number, y: number, w: number, h: number, does: () => void) => {
      const i = rows.findIndex((r) => r.name === name);
      const z = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
      z.on('pointermove', () => { if (this.row !== i) { this.row = i; this.paint(); } }).on('pointerdown', () => { this.holder = null; this.row = i; does(); });
      this.list.add(z);
    };
    // Two choices side by side: the picked one shines when its row is being changed.
    const side = (k: number) => LEFT + HALF / 2 + k * (HALF + 24);
    GAMES.forEach(({ id, name }, k) => {
      const x = side(k), picked = choice.game === id, look: Look = picked ? { ...PICKED, ...(on === 'Game' && { glow: C.gold }) } : PLAIN;
      const view = framed(this, x, Y.games, HALF - 20, 224, id === 'tug' ? 'toy-menu-tug' : `toy-menu-${BIOMES[choice.biome].id}`, { r: 18, zoom: id === 'tug' ? 1 : 1.12, fade: 0.88 });
      this.list.add([plate(this, x, Y.games, HALF, 244, look), view]);
      this.list.add(title(this, x, Y.games + 84, name, 42, picked ? undefined : ['#dfe6ff', '#a9b7e6']));
      if (!picked) view.setTint(0x8f98c4); else this.list.add(this.tick(x + HALF / 2 - 18, Y.games - 104));
      zone('Game', x, Y.games, HALF, 244, () => { if (choice.game !== id) this.change(); else this.paint(); });
    });
    PLAYERS.forEach((name, k) => {
      const x = side(k), picked = choice.duo === (k === 1);
      this.list.add([plate(this, x, Y.players, HALF, 84, picked ? { ...PICKED, ...(on === 'Players' && { glow: C.gold }) } : PLAIN), this.people(x - 104, Y.players - 1, k + 1, picked ? 0x7a3a10 : 0x8fa0d8), label(this, x + 24, Y.players - 1, name, 34, picked ? 0x5a2a0c : C.mist)]);
      zone('Players', x, Y.players, HALF, 84, () => { if (choice.duo !== (k === 1)) this.change(); else this.paint(); });
    });
    const go = (name: string, y: number, w: number, h: number, size: number, face: Look) => {
      this.list.add([plate(this, LEFT + WIDE / 2, y, w, h, on === name ? { ...face, glow: C.gold } : face), buttonText(this, LEFT + WIDE / 2, y, name, size)]);
      zone(name, LEFT + WIDE / 2, y, w, h, () => this.change());
    };
    go('Next', Y.next, WIDE, 104, 46, FACE.on);
    if (rows.some((r) => r.name === 'Quit')) go('Quit', Y.quit, 260, 66, 28, FACE.off);
    this.about.setText(on === 'Players' ? (choice.duo ? 'Two people on this screen.' : 'You against the computer.') : GAMES.find((g) => g.id === choice.game)!.about);
  }
  /** A tick in a green circle. */
  private tick(x: number, y: number): Phaser.GameObjects.Image {
    return place(this, x, y, drawn(this, 'ui-tick', 52, 52, (c) => {
      c.fillStyle = '#fff'; c.beginPath(); c.arc(26, 26, 23, 0, Math.PI * 2); c.fill(); c.fillStyle = '#3fae57'; c.beginPath(); c.arc(26, 26, 19, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 5.5; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(17, 27); c.lineTo(24, 34); c.lineTo(36, 19); c.stroke();
    }));
  }
  /** One or two people, head and shoulders. */
  private people(x: number, y: number, n: number, colour: number): Phaser.GameObjects.Image {
    return place(this, x, y, drawn(this, `ui-people-${n}`, 76, 52, (c) => {
      c.fillStyle = '#fff';
      for (const dx of n > 1 ? [-15, 15] : [0]) { c.beginPath(); c.arc(38 + dx, 16, 10.5, 0, Math.PI * 2); c.fill(); c.beginPath(); c.roundRect(38 + dx - 15, 30, 30, 20, [15, 15, 5, 5]); c.fill(); }
    })).setTint(colour);
  }
}
