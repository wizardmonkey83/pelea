import type Phaser from 'phaser';
import { BIOMES } from '../core/map.ts';
import { BaseScene, type Action } from './base-scene.ts';
import { choice } from './choice.ts';
import { seats as padSeats } from './controllers.ts';
import { chip } from './hints.ts';
import { play } from './sfx.ts';
import { C, FACE, W, backdrop, button, device, drawn, label, place, plate, title } from './theme.ts';

/** How long "Player 2 is in" stays up. */
const IN_MS = 900;
const WIDE = 660, TALL = 560, MID = 540;
/** Player 1 is gold and player 2 green, here and on the next screen. */
export const PLAYER_COLOURS = [C.gold, C.green] as const;

/** Waits for player 2 to press a button on whatever they will play with. */
export class JoinScene extends BaseScene {
  /** Player 1's controller, or null for the keyboard. */
  private first: number | null = null;
  private joined = false;
  private second!: Phaser.GameObjects.Container;
  protected override joins = false;
  constructor() { super('join'); }
  init({ first }: { first: number | null }): void { this.first = first; }

  create(): void {
    this.setupInput();
    padSeats.end();
    this.joined = false;
    backdrop(this, `toy-menu-${BIOMES[choice.biome].id}`);
    title(this, W / 2, 128, 'Who is playing?', 84);
    this.ready(0, this.first === null ? 'keys' : 'pad', this.first === null ? 'Keyboard' : 'Controller');
    this.waiting();
    button(this, W / 2, 940, 260, 'Back', () => this.leave(), { face: FACE.off });
  }
  private card(player: number, filled: boolean): Phaser.GameObjects.Container {
    const colour = PLAYER_COLOURS[player], box = this.add.container(W / 2 + (player ? 1 : -1) * 370, MID);
    if (filled) box.add(plate(this, 0, 0, WIDE, TALL, { top: 0x3a4a8a, bottom: 0x222d58, edge: colour, line: 6, r: 40, glow: colour, sheen: 0.14 }));
    // An empty seat is only an outline.
    else box.add(place(this, 0, 0, drawn(this, 'ui-seat', WIDE, TALL, (c) => { c.fillStyle = 'rgba(24,30,72,.62)'; c.beginPath(); c.roundRect(4, 4, WIDE - 8, TALL - 8, 38); c.fill(); c.strokeStyle = '#8fa0d8'; c.lineWidth = 6; c.setLineDash([30, 20]); c.lineCap = 'round'; c.beginPath(); c.roundRect(7, 7, WIDE - 14, TALL - 14, 36); c.stroke(); })));
    return box.add([plate(this, 0, -TALL / 2, 260, 74, filled ? { top: colour, bottom: player ? 0x3f9a4b : 0xf49a35, edge: 0xffffff, line: 4, r: 30 } : { top: 0x5a6db0, bottom: 0x3d4c88, edge: 0xb4c0e6, line: 4, r: 30 }), label(this, 0, -TALL / 2 - 1, `Player ${player + 1}`, 36, filled ? 0x3a1c0c : C.cream)]);
  }
  private ready(player: number, kind: 'pad' | 'keys', name: string): void {
    const card = this.card(player, true), icon = device(this, 0, -74, kind, 270);
    card.add([icon, title(this, 0, 86, 'Ready!', 72, player ? ['#e6ffe0', '#63c46f'] : undefined), label(this, 0, 176, name, 34, C.mist)]);
    if (player) { card.setScale(0.9); this.tweens.add({ targets: card, scale: 1, duration: 320, ease: 'Back.easeOut' }); }
  }
  private waiting(): void {
    const press = this.add.container(0, 84), before = label(this, 0, 0, 'Press', 54), a = this.add.container(0, 0), after = label(this, 0, 0, 'to join', 54, C.cream, 0), wide = chip(this, a, 'A', 0, 1, 46, true), whole = before.width + wide + after.width + 36;
    before.setOrigin(0, 0.5).setX(-whole / 2); a.setX(-whole / 2 + before.width + 18); after.setX(whole / 2 - after.width);
    press.add([before, a, after]);
    this.tweens.add({ targets: press, alpha: 0.4, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.second = this.card(1, false).add([device(this, 0, -74, 'pad', 270, 0x8fa0d8).setAlpha(0.75), press, label(this, 0, 176, this.first === null ? 'or Enter to share the keyboard' : 'or Enter to use the keyboard', 32, C.mist)]);
  }

  update(time: number): void { this.pollPads(time); }

  protected onAction(a: Action, pad: number): void {
    if (this.joined) return;
    if (a === 'back') { this.leave(); return; }
    if (a !== 'ok') return;
    const from = pad < 0 ? null : pad;
    // Player 1's own controller cannot join twice, but a keyboard has room for two.
    if (from !== null && from === this.first) { play('bad'); return; }
    padSeats.pair(this.first, from);
    this.joined = true; play('good');
    this.second.destroy();
    this.ready(1, from === null ? 'keys' : 'pad', from === null ? (this.first === null ? 'Sharing the keyboard' : 'Keyboard') : 'Controller');
    this.time.delayedCall(IN_MS, () => this.scene.start('setup'));
  }
  private leave(): void { if (!this.joined) { play('undo'); this.scene.start('menu'); } }
}
