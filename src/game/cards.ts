import type Phaser from 'phaser';
import { ANIMALS } from '../core/animals.ts';
import { C, TILE, hex, label, plate, stand, tint } from './theme.ts';
import { headOf, toy } from './toy.ts';

export interface Hero { key: string; mood: 'happy' | 'sad' | 'calm' }
export interface CardLook { tone: 'win' | 'lose' | 'draw'; left?: Hero; right?: Hero }

/** The colour of words on a result card. */
export const CARD_INK = 0x5a3524;
/** Space each portrait needs on its side of the card. */
export const HERO_W = 250;
const CONFETTI = [C.gold, 0xe8573f, C.green, 0x6fb9ff, 0xe58ad0, C.cream];

/** Brings a card in with a bounce, growing from its own centre. */
export function popIn(scene: Phaser.Scene, card: Phaser.GameObjects.Container, cx: number, cy: number): void {
  const at = { s: 0.5 };
  const apply = () => { card.setScale(at.s).setPosition(cx * (1 - at.s), cy * (1 - at.s)); };
  apply(); card.setAlpha(0);
  scene.tweens.add({ targets: card, alpha: 1, duration: 120 });
  scene.tweens.add({ targets: at, s: 1, duration: 420, ease: 'Back.easeOut', onUpdate: () => { if (card.active) apply(); } });
}

function hero(scene: Phaser.Scene, card: Phaser.GameObjects.Container, x: number, y: number, { key, mood }: Hero, flip: boolean): void {
  // Each stands before a disc of its own colour, on a stand to match.
  const colour = mood === 'sad' ? 0xa9adc0 : ANIMALS.find((a) => a.id === key)!.colour;
  card.add([scene.add.circle(x, y - 14, 106, tint(colour, -0.25)), scene.add.circle(x, y - 14, 99, tint(colour, 0.45)), scene.add.circle(x, y - 14, 84, tint(colour, 0.68)), stand(scene, x, y + 80, 170, colour)]);
  const body = scene.add.container(x, y);
  const who = toy(scene, key, 84, 0.72, flip, mood === 'happy' ? 'cheer' : mood === 'sad' ? 'dizzy' : 'idle'), { crown, face } = headOf(scene, key), cell = 0.72 * 320, side = flip ? -1 : 1;
  body.add(who); card.add(body);
  if (mood === 'happy') {
    // The crown sits on the head, and goes wherever it goes.
    const hat = scene.add.image(0, 0, 'toy-crown').setScale(0.875).setOrigin(0.5, 0.8); body.add(hat);
    const wear = () => { const [hx, hy, tilt] = crown[(who.anims.currentFrame!.index - 1) % crown.length]; hat.setPosition(side * hx * cell, who.y + hy * cell).setAngle(side * tilt); };
    wear(); who.on('animationupdate', wear);
    scene.tweens.add({ targets: body, y: y - 26, duration: 260, yoyo: true, repeat: -1, ease: 'Quad.easeOut' });
  }
  if (mood === 'sad') {
    // Dizzy stars circle overhead.
    const stars = [0, 1, 2].map(() => scene.add.image(0, 0, 'toy-star').setScale(0.5));
    body.add(stars);
    const spin = { a: 0 };
    const place = () => stars.forEach((s, i) => { const a = spin.a + (i * Math.PI * 2) / 3; s.setPosition(side * face[0] * cell + Math.cos(a) * 74, who.y + (face[1] - face[2] * 0.8) * cell + Math.sin(a) * 16).setAlpha(Math.sin(a) < -0.3 ? 0.45 : 1); });
    place();
    scene.tweens.add({ targets: spin, a: Math.PI * 2, duration: 1700, repeat: -1, onUpdate: () => { if (body.active) place(); } });
  }
}

function confetti(scene: Phaser.Scene, card: Phaser.GameObjects.Container, x: number): void {
  card.add(scene.add.particles(0, 0, 'toy-pixel', {
    x: { min: x - 950, max: x + 950 }, y: -30, lifespan: 4200, speedY: { min: 170, max: 340 }, speedX: { min: -60, max: 60 }, gravityY: 60,
    rotate: { start: 0, end: 540 }, scaleX: { min: 0.25, max: 0.5 }, scaleY: { min: 0.375, max: 0.75 }, tint: CONFETTI, frequency: 28, quantity: 1, stopAfter: 110,
  }));
}

const TITLES = { win: { fill: 0xffc83d, edge: 0x8a3d12 }, lose: { fill: 0xc9d6f2, edge: 0x3d4a73 }, draw: { fill: 0xfff1cf, edge: 0x5a3524 } } as const;
/** Draws a result card: one big cream tile, like the letters, with the title standing on its top edge. The caller adds its own text and buttons. */
export function dressCard(scene: Phaser.Scene, card: Phaser.GameObjects.Container, x: number, y: number, w: number, h: number, title: string, look: CardLook): void {
  const top = y - h / 2, left = x - w / 2, { fill, edge } = TITLES[look.tone];
  card.add(plate(scene, x, y + 8, w, h + 16, TILE));
  if (look.left) hero(scene, card, left + HERO_W / 2 + 18, y + 24, look.left, false);
  if (look.right) hero(scene, card, left + w - HERO_W / 2 - 18, y + 24, look.right, true);
  // Long titles shrink to fit the card, and stand clear of the crowns.
  const size = Math.min(100, (w - 40) / (title.length * 0.56)), line = top - (size < 90 ? 44 : 6);
  const letters = [...title].map((ch) => label(scene, 0, line, ch, size, fill).setStroke(hex(edge), size * 0.2).setShadow(0, size * 0.07, hex(edge), 0, true, false));
  const gap = -size * 0.17, width = letters.reduce((n, l) => n + l.width + gap, -gap);
  let lx = x - width / 2;
  letters.forEach((l, i) => {
    l.setX(lx + l.width / 2); lx += l.width + gap; card.add(l);
    if (look.tone === 'win') scene.tweens.add({ targets: l, y: line - 14, duration: 240, delay: 500 + i * 55, yoyo: true, repeat: -1, repeatDelay: 1500, ease: 'Quad.easeOut' });
  });
  if (look.tone === 'win') confetti(scene, card, x);
}
