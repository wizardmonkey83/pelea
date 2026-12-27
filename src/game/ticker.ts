import type Phaser from 'phaser';
import { C, H, W, label, panel } from './theme.ts';

/** Clear of the corner icons on both sides. */
const EDGE = 190, WIDE = W - 2 * EDGE, Y = H - 46, TALL = 72;
/** Screen pixels per second. */
const SPEED = 170;

/** One line along the bottom of the map: the last duel's anagram, its points and its meaning, drifting from left to right. */
export class Ticker {
  private root: Phaser.GameObjects.Container;
  private line: Phaser.GameObjects.Container;
  private scene: Phaser.Scene;
  done = false;

  constructor(scene: Phaser.Scene, word: string, points: number, meaning: string, depth: number) {
    this.scene = scene;
    const stencil = scene.make.graphics({}, false).fillStyle(0xffffff).fillRect(EDGE + 14, Y - TALL / 2, WIDE - 28, TALL);
    const name = label(scene, 0, Y, word.toUpperCase(), 36, C.gold, 0).setLetterSpacing(4);
    const rest = label(scene, name.width + 24, Y, `${points} points${meaning ? `:  ${meaning}` : ''}`, 28, C.cream, 0);
    this.line = scene.add.container(EDGE + 40, 0, [name, rest]).setMask(stencil.createGeometryMask());
    this.root = scene.add.container(0, 0, [panel(scene, W / 2, Y, WIDE, TALL, C.panel, C.gold), this.line]).setDepth(depth).setAlpha(0);
    scene.tweens.add({ targets: this.root, alpha: 1, duration: 300 });
    this.root.once('destroy', () => stencil.destroy());
  }

  tick(delta: number): void {
    if (this.done) return;
    this.line.x += (delta / 1000) * SPEED;
    if (this.line.x > W - EDGE) this.stop();
  }
  setVisible(on: boolean): void { if (!this.done) this.root.setVisible(on); }
  stop(): void {
    if (this.done) return;
    this.done = true;
    this.scene.tweens.add({ targets: this.root, alpha: 0, duration: 250, onComplete: () => this.root.destroy() });
  }
}
