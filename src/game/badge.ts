import type Phaser from 'phaser';
import type { Animal } from '../core/animals.ts';
import { C, hex, label } from './theme.ts';

const RING = 11, TOP = -Math.PI / 2;

export interface Badge { root: Phaser.GameObjects.Container; /** Fills the ring, from 0 to 1. */ fill(share: number): void }

/** An animal's face in a circle, with a ring round it that fills up, and its name underneath. */
export function badge(scene: Phaser.Scene, x: number, y: number, animal: Animal, name: string, { r = 58, note = '', active = false, flip = false, ring = 0xff5f7e, share = 0 } = {}): Badge {
  const mid = r - RING / 2 - 4, back = scene.add.graphics(), bar = scene.add.graphics();
  back.fillStyle(C.ink, 0.35).fillCircle(0, 6, r + 2);
  back.fillStyle(active ? C.gold : 0xfff6e0).fillCircle(0, 0, active ? r + 5 : r);
  back.fillStyle(C.ink).fillCircle(0, 0, r - 4).fillStyle(animal.colour).fillCircle(0, 0, r - RING - 6);
  const face = scene.add.image(0, 0, `toy-face-${animal.id}`).setDisplaySize(2 * (r - RING - 6), 2 * (r - RING - 6)).setFlipX(flip);
  const words = [label(scene, 0, r + 26, name, 30).setStroke(hex(C.ink), 9)];
  if (note) words.push(label(scene, 0, r + 57, note, 22).setStroke(hex(C.ink), 7));
  const fill = (share: number) => {
    bar.clear(); if (share <= 0) return;
    const end = TOP + Math.min(1, share) * Math.PI * 2;
    bar.lineStyle(RING, ring).beginPath().arc(0, 0, mid, TOP, end).strokePath().fillStyle(ring);
    for (const a of [TOP, end]) bar.fillCircle(Math.cos(a) * mid, Math.sin(a) * mid, RING / 2);
  };
  fill(share);
  return { root: scene.add.container(x, y, [back, bar, face, ...words]), fill };
}
