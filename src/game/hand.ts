import Phaser from 'phaser';
import { C, label } from './theme.ts';
import type { BaseScene } from './base-scene.ts';
import type { HandAction } from './player-input.ts';
import { play } from './sfx.ts';
import { shared } from './state.ts';

const STEP = 96;

/** One player's word entry: a rack of cards below, the word being built above. */
export class Hand {
  private picked: number[] = [];
  private order: number[];
  private cursor = 0;
  private lockedUntil = 0;
  private cards: { box: Phaser.GameObjects.Container; img: Phaser.GameObjects.Image }[] = [];
  private slots: { box: Phaser.GameObjects.Container; letter: Phaser.GameObjects.Text; value: Phaser.GameObjects.Text; img: Phaser.GameObjects.Image }[] = [];
  private marker: Phaser.GameObjects.Image;
  readonly root: Phaser.GameObjects.Container;
  enabled = false;
  private scene: BaseScene;
  private rack: string;
  private limit: number;

  constructor(scene: BaseScene, x: number, rackY: number, wordY: number, rack: string, limit: number, size = 1) {
    const SCALE = 0.5 * size;
    this.step = STEP * size;
    this.scene = scene; this.rack = rack; this.limit = limit;
    this.order = [...rack].map((_, i) => i);
    this.root = scene.add.container(0, 0);
    for (let i = 0; i < limit; i++) {
      const sx = x + (i - (limit - 1) / 2) * this.step;
      const img = scene.add.image(0, 0, 'toy-slot').setScale(SCALE);
      const letter = label(scene, 0, -8 * size, '', 52 * size, C.ink), value = label(scene, 27 * size, 24 * size, '', 20 * size, 0x9c4a1c);
      const box = scene.add.container(sx, wordY, [img, letter, value]);
      img.setInteractive({ useHandCursor: true }).on('pointerdown', () => { if (this.picked[i] !== undefined && this.ready) { this.picked.splice(i, 1); play('undo'); this.paint(); } });
      this.slots.push({ box, letter, value, img });
      this.root.add(box);
    }
    this.marker = scene.add.image(0, rackY, 'toy-marker').setScale(SCALE);
    [...rack].forEach((c, i) => {
      const img = scene.add.image(0, 0, 'toy-card').setScale(SCALE);
      const box = scene.add.container(x + (i - 3.5) * this.step, rackY, [img, label(scene, 0, -8 * size, c.toUpperCase(), 52 * size, C.ink), label(scene, 27 * size, 24 * size, `${shared.lex.values[c]}`, 20 * size, 0x9c4a1c)]);
      img.setInteractive({ useHandCursor: true }).on('pointerdown', () => { this.cursor = this.order.indexOf(i); this.pick(i); });
      this.cards.push({ box, img });
      this.root.add(box);
    });
    this.root.add(this.marker);
    this.homeX = x;
    this.paint();
  }
  private homeX: number;
  private step: number;

  get word(): string { return this.picked.map((i) => this.rack[i]).join(''); }
  get length(): number { return this.picked.length; }
  get ready(): boolean { return this.enabled && this.scene.now >= this.lockedUntil; }

  private pick(i: number): void {
    if (!this.ready) return;
    const at = this.picked.indexOf(i);
    if (at >= 0) { this.picked.splice(at, 1); play('undo'); } else if (this.picked.length < this.limit) { this.picked.push(i); play('pick'); } else play('bad');
    this.paint();
  }
  pickAtCursor(): void { this.pick(this.order[this.cursor]); }
  type(letter: string): void {
    const free = (c: string) => this.order.find((k) => this.rack[k] === c && !this.picked.includes(k));
    // Not every keyboard has an Ñ.
    const i = free(letter) ?? (letter === 'n' ? free('ñ') : undefined);
    if (i !== undefined) this.pick(i);
  }
  move(step: number): void { if (!this.enabled) return; this.cursor = (this.cursor + step + 8) % 8; play('tick'); this.paint(); }
  undo(): void { if (this.ready && this.picked.length) { this.picked.pop(); play('undo'); this.paint(); } }
  clear(): void { this.picked = []; this.paint(); }
  mix(): void {
    if (!this.enabled) return;
    Phaser.Utils.Array.Shuffle(this.order); play('tick'); this.paint();
  }

  /** Turns every letter face down, so that nobody can tell what was played. */
  mask(): void {
    this.enabled = false; this.marker.setVisible(false); this.root.setAlpha(1);
    this.picked = []; this.order.sort((a, b) => a - b); this.paint();
    for (const { box, img } of [...this.cards, ...this.slots]) {
      box.each((o: Phaser.GameObjects.Image) => o.setVisible(o === img));
      img.setTexture('toy-card-back');
    }
  }

  /** Everything except submitting, which each scene judges for itself. */
  apply(action: Exclude<HandAction, 'submit' | 'quit'>): void {
    if (action === 'left' || action === 'right') this.move(action === 'left' ? -1 : 1);
    if (action === 'pick') this.pickAtCursor();
    if (action === 'undo') this.undo();
    if (action === 'mix') this.mix();
  }

  /** Shakes and ignores input for a moment after a bad word. */
  lock(ms: number): void {
    this.lockedUntil = this.scene.now + ms;
    this.clear();
    this.root.setAlpha(0.45);
    this.scene.tweens.add({ targets: this.root, x: { from: -10, to: 10 }, duration: 50, yoyo: true, repeat: 3, onComplete: () => this.root.setX(0) });
    this.scene.time.delayedCall(ms, () => { if (this.enabled && this.root.active) this.root.setAlpha(1); });
  }

  private paint(): void {
    this.cards.forEach(({ box, img }, i) => {
      const x = this.homeX + (this.order.indexOf(i) - 3.5) * this.step;
      this.scene.tweens.add({ targets: box, x, duration: 90 });
      const used = this.picked.includes(i);
      img.setTexture(used ? 'toy-card-used' : 'toy-card');
      box.setAlpha(used ? 0.5 : 1);
    });
    this.marker.setX(this.homeX + (this.cursor - 3.5) * this.step);
    this.slots.forEach(({ letter, value, img }, i) => {
      const k = this.picked[i];
      img.setTexture(k === undefined ? 'toy-slot' : 'toy-card');
      letter.setText(k === undefined ? '' : this.rack[k].toUpperCase());
      value.setText(k === undefined ? '' : `${shared.lex.values[this.rack[k]]}`);
    });
  }
}
