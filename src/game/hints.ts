import type Phaser from 'phaser';
import { keyName } from './text.ts';
import { C, hex, label, panel } from './theme.ts';

const FACE: Record<string, [fill: number, edge: number]> = {
  A: [0x3f8f3a, 0x8fdc7c], B: [0xb23a48, 0xf08a90], X: [0x2f63b0, 0x86b4f2], Y: [0xa8791a, 0xffd866],
};

/** Draws one button or key with its left edge at x, and returns its width. */
export function chip(scene: Phaser.Scene, into: Phaser.GameObjects.Container, key: string, x: number, y: number, size: number, pad: boolean): number {
  const text = label(scene, 0, y - 1, keyName(key), size);
  const h = Math.round(size * 1.5), w = Math.max(h, Math.round(text.width + size * 0.9));
  const [fill, edge] = (pad && FACE[key]) || [0x4a5a96, 0xb4c0e6];
  into.add([panel(scene, x + w / 2, y, w, h, fill, edge), text.setX(x + w / 2)]);
  return w;
}

/** A button and what it does, centred on x. */
export function prompt(scene: Phaser.Scene, x: number, y: number, key: string, does: string, size: number, pad: boolean): Phaser.GameObjects.Container {
  const row = scene.add.container(0, y), wide = chip(scene, row, key, 0, 0, size, pad) + 10;
  const text = label(scene, wide, -1, does, size, C.cream, 0).setStroke(hex(C.ink), 6);
  return row.add(text).setX(x - (wide + text.width) / 2);
}
