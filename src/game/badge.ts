import type Phaser from 'phaser';
import type { Animal } from '../core/animals.ts';
import { C, drawn, hex, label, place, tint } from './theme.ts';

const RING = 11, TOP = -Math.PI / 2;

export interface Badge { root: Phaser.GameObjects.Container; /** Fills the ring, from 0 to 1. */ fill(share: number): void }

/** An animal's face in a circle, with a ring round it that fills up, and its name underneath. */
export function badge(scene: Phaser.Scene, x: number, y: number, animal: Animal, name: string, { r = 58, note = '', active = false, flip = false, ring = 0xff5f7e, share = 0 } = {}): Badge {
  const mid = r - RING / 2 - 4, bar = scene.add.graphics();
  const m = r + 34, back = place(scene, 0, 0, drawn(scene, `ui-badge-${animal.id}-${r}-${active}`, 2 * m, 2 * m, (c) => {
    const disc = (rad: number, from: number, to: number) => { const g = c.createLinearGradient(0, m - rad, 0, m + rad); g.addColorStop(0, hex(from)); g.addColorStop(1, hex(to)); c.fillStyle = g; c.beginPath(); c.arc(m, m, rad, 0, Math.PI * 2); c.fill(); };
    if (active) { c.shadowColor = hex(C.gold); c.shadowBlur = 26; disc(r + 5, C.gold, C.gold); }
    c.shadowColor = 'rgba(10,8,30,.6)'; c.shadowBlur = 12; c.shadowOffsetY = 6; disc(active ? r + 5 : r, active ? 0xffe6a0 : 0xffffff, active ? 0xf79a2b : 0xe2d3b4); c.shadowColor = 'transparent';
    disc(r - 4, 0x10152f, 0x2a3566); disc(r - RING - 6, tint(animal.colour, 0.35), tint(animal.colour, -0.15));
  }));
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
