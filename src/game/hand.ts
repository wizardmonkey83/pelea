import Phaser from 'phaser';
import { LETTER_VALUES } from '../core/words.ts';
import { C, label } from './theme.ts';
import type { BaseScene } from './base-scene.ts';
import type { HandAction } from './player-input.ts';
import { play } from './sfx.ts';

const STEP = 96;
const SCALE = 4;

/** One player's word entry: a rack of cards below, the word being built above. */
export class Hand {
  private picked: number[] = [];
  private order: number[];
  private cursor = 0;
  private lockedUntil = 0;
  private frozen: number | null = null;
  private hot: number | null = null;
  private covered = false;
  private cards: { box: Phaser.GameObjects.Container; img: Phaser.GameObjects.Image }[] = [];
  private slots: { box: Phaser.GameObjects.Container; letter: Phaser.GameObjects.Text; value: Phaser.GameObjects.Text; img: Phaser.GameObjects.Image }[] = [];
  private marker: Phaser.GameObjects.Rectangle;
  readonly root: Phaser.GameObjects.Container;
  enabled = false;
  private scene: BaseScene;
  private rack: string;
  private limit: number;

  constructor(scene: BaseScene, x: number, rackY: number, wordY: number, rack: string, limit: number, showCursor: boolean) {
    this.scene = scene; this.rack = rack; this.limit = limit;
    this.order = [...rack].map((_, i) => i);
    this.root = scene.add.container(0, 0);
    for (let i = 0; i < limit; i++) {
      const sx = x + (i - (limit - 1) / 2) * STEP;
      const img = scene.add.image(0, 0, 'slot').setScale(SCALE);
      const letter = label(scene, 0, -8, '', 52, C.ink), value = label(scene, 27, 24, '', 20, 0x9c4a1c);
      const box = scene.add.container(sx, wordY, [img, letter, value]);
      img.setInteractive({ useHandCursor: true }).on('pointerdown', () => { if (this.picked[i] !== undefined && this.ready) { this.picked.splice(i, 1); play('undo'); this.paint(); } });
      this.slots.push({ box, letter, value, img });
      this.root.add(box);
    }
    this.marker = scene.add.rectangle(0, rackY, 96, 104).setStrokeStyle(6, C.gold).setVisible(showCursor);
    [...rack].forEach((c, i) => {
      const img = scene.add.image(0, 0, 'card').setScale(SCALE);
      const box = scene.add.container(x + (i - 3.5) * STEP, rackY, [img, label(scene, 0, -8, c.toUpperCase(), 52, C.ink), label(scene, 27, 24, `${LETTER_VALUES[c]}`, 20, 0x9c4a1c)]);
      img.setInteractive({ useHandCursor: true }).on('pointerdown', () => { this.cursor = this.order.indexOf(i); this.pick(i); });
      this.cards.push({ box, img });
      this.root.add(box);
    });
    this.root.add(this.marker);
    this.homeX = x;
    this.paint();
  }
  private homeX: number;

  /** Centres the word being built somewhere other than above the rack. */
  placeWord(x: number): void {
    this.slots.forEach((s, i) => s.box.setX(x + (i - (this.limit - 1) / 2) * STEP));
  }

  get word(): string { return this.picked.map((i) => this.rack[i]).join(''); }
  get length(): number { return this.picked.length; }
  get ready(): boolean { return this.enabled && this.scene.now >= this.lockedUntil; }

  private pick(i: number): void {
    if (!this.ready) return;
    if (i === this.frozen) { play('bad'); return; }
    const at = this.picked.indexOf(i);
    if (at >= 0) { this.picked.splice(at, 1); play('undo'); } else if (this.picked.length < this.limit) { this.picked.push(i); play('pick'); } else play('bad');
    this.paint();
  }
  pickAtCursor(): void { this.pick(this.order[this.cursor]); }
  type(letter: string): void {
    const i = this.order.find((k) => this.rack[k] === letter && k !== this.frozen && !this.picked.includes(k));
    if (i !== undefined) this.pick(i);
  }
  move(step: number): void { if (!this.enabled) return; this.cursor = (this.cursor + step + 8) % 8; play('tick'); this.paint(); }
  undo(): void { if (this.ready && this.picked.length) { this.picked.pop(); play('undo'); this.paint(); } }
  clear(): void { this.picked = []; this.paint(); }
  mix(): void {
    if (!this.enabled) return;
    Phaser.Utils.Array.Shuffle(this.order); play('tick'); this.paint();
  }

  /** Marks one card as frozen (unusable) or burning (worth double). */
  mark(kind: 'freeze' | 'heat', i: number): void {
    if (kind === 'freeze') { this.frozen = i; this.picked = this.picked.filter((k) => k !== i); } else this.hot = i;
    this.paint();
  }
  /** Turns the finished word face down so a rival sharing the screen cannot read it. */
  cover(): void { this.covered = true; this.enabled = false; this.marker.setVisible(false); this.paint(); }
  setActive(on: boolean): void { this.enabled = on; if (!on) this.clear(); this.root.setAlpha(on ? 1 : 0.35); }

  /** Everything except submitting, which each scene judges for itself. */
  apply(action: Exclude<HandAction, 'submit'>): void {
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
      const x = this.homeX + (this.order.indexOf(i) - 3.5) * STEP;
      this.scene.tweens.add({ targets: box, x, duration: 90 });
      const used = !this.covered && this.picked.includes(i);
      img.setTexture(used ? 'card-used' : 'card');
      if (i === this.frozen) img.setTint(0x6fb9ff); else if (i === this.hot) img.setTint(0xff9a4a); else img.clearTint();
      box.setAlpha(used ? 0.5 : i === this.frozen ? 0.65 : 1);
    });
    this.marker.setX(this.homeX + (this.cursor - 3.5) * STEP);
    this.slots.forEach(({ letter, value, img }, i) => {
      const k = this.covered ? undefined : this.picked[i];
      img.setTexture(this.covered && i < this.picked.length ? 'card-back' : k === undefined ? 'slot' : 'card');
      letter.setText(k === undefined ? '' : this.rack[k].toUpperCase());
      value.setText(k === undefined ? '' : `${LETTER_VALUES[this.rack[k]]}`);
    });
  }
}
