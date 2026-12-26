import type Phaser from 'phaser';
import type { Hint } from './controls.ts';
import { C, hex, label, panel } from './theme.ts';

const FACE: Record<string, [fill: number, edge: number]> = {
  A: [0x3f8f3a, 0x8fdc7c], B: [0xb23a48, 0xf08a90], X: [0x2f63b0, 0x86b4f2], Y: [0xa8791a, 0xffd866],
};

/** Draws one button or key with its left edge at x, and returns its width. */
export function chip(scene: Phaser.Scene, into: Phaser.GameObjects.Container, key: string, x: number, y: number, size: number, pad: boolean): number {
  const text = label(scene, 0, y - 1, key, size);
  const h = Math.round(size * 1.5), w = Math.max(h, Math.round(text.width + size * 0.9));
  const [fill, edge] = (pad && FACE[key]) || [C.panelLight, 0xb9a3b5];
  into.add([panel(scene, x + w / 2, y, w, h, fill, edge), text.setX(x + w / 2)]);
  return w;
}

/** A row of button prompts that redraws itself when the player changes device. */
export class HintBar {
  readonly root: Phaser.GameObjects.Container;
  private shown = '';
  private scene: Phaser.Scene;
  private read: () => { hints: Hint[]; pad: boolean };
  private size: number;
  private align: 'centre' | 'left';
  constructor(scene: Phaser.Scene, x: number, y: number, read: () => { hints: Hint[]; pad: boolean }, size = 24, align: 'centre' | 'left' = 'centre') {
    this.scene = scene; this.read = read; this.size = size; this.align = align;
    this.root = scene.add.container(x, y);
    this.refresh();
  }
  refresh(): void {
    const { hints, pad } = this.read(), key = JSON.stringify([hints, pad]);
    if (key === this.shown) return;
    this.shown = key;
    this.root.removeAll(true);
    const row = this.scene.add.container(0, 0);
    let x = 0;
    for (const [keys, does] of hints) {
      for (const k of keys) x += chip(this.scene, row, k, x, 0, this.size, pad) + 6;
      const text = label(this.scene, x + 4, -1, does, this.size, C.cream, 0).setStroke(hex(C.ink), 6);
      row.add(text);
      x += text.width + 4 + this.size;
    }
    this.root.add(row.setX(this.align === 'left' ? 0 : -(x - this.size) / 2));
  }
}
