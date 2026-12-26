import type Phaser from 'phaser';
import { C, hex, label, panel } from './theme.ts';

export interface Hero { key: string; mood: 'happy' | 'sad' | 'calm' }
export interface CardLook { tone: 'win' | 'lose' | 'draw'; left?: Hero; right?: Hero }

/** Space each portrait needs on its side of the card. */
export const HERO_W = 250;
const TONES = {
  win: { fill: 0x4a2b4e, inner: 0x6b3d63, edge: C.gold, ribbon: 0xb8481f, tail: 0x7a2f22, text: C.cream, rays: C.gold },
  lose: { fill: 0x272c48, inner: 0x3b4468, edge: 0x7f8cc0, ribbon: 0x46507c, tail: 0x2f365a, text: 0xd5dcf5, rays: 0 },
  draw: { fill: C.panel, inner: C.panelLight, edge: C.cream, ribbon: 0x5b6f4a, tail: 0x3d4d33, text: C.cream, rays: C.cream },
} as const;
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
  card.add([scene.add.rectangle(x, y + 86, 190, 26, C.ink, 0.5), scene.add.rectangle(x, y + 78, 176, 14, mood === 'happy' ? C.gold : 0x8a7a92)]);
  const body = scene.add.container(x, y);
  const img = scene.add.image(0, 0, mood === 'sad' ? `${key}-shut` : key).setScale(9).setFlipX(flip);
  body.add(img); card.add(body);
  if (mood === 'happy') {
    body.add(scene.add.image(flip ? 14 : -14, -88, 'crown').setScale(7));
    scene.tweens.add({ targets: body, y: y - 26, duration: 260, yoyo: true, repeat: -1, ease: 'Quad.easeOut' });
  }
  if (mood === 'sad') {
    img.setTint(0x9aa3cf).setAngle(flip ? 10 : -10).setY(8);
    // Dizzy stars circle overhead.
    const stars = [0, 1, 2].map(() => scene.add.image(0, 0, 'star').setScale(4));
    body.add(stars);
    const spin = { a: 0 };
    const place = () => stars.forEach((s, i) => { const a = spin.a + (i * Math.PI * 2) / 3; s.setPosition(Math.cos(a) * 74, -82 + Math.sin(a) * 16).setAlpha(Math.sin(a) < -0.3 ? 0.45 : 1); });
    place();
    scene.tweens.add({ targets: spin, a: Math.PI * 2, duration: 1700, repeat: -1, onUpdate: () => { if (body.active) place(); } });
  }
}

/** Draws the frame, ribbon, portraits and weather of a result card. The caller adds its own text and buttons on top. */
export function dressCard(scene: Phaser.Scene, card: Phaser.GameObjects.Container, x: number, y: number, w: number, h: number, title: string, look: CardLook): void {
  const t = TONES[look.tone], top = y - h / 2;
  if (t.rays) {
    const rays = scene.add.graphics({ x, y });
    rays.fillStyle(t.rays, look.tone === 'win' ? 0.2 : 0.08);
    for (let i = 0; i < 14; i++) { const a = (i * Math.PI) / 7, d = Math.PI / 28; rays.fillTriangle(0, 0, Math.cos(a - d) * 1500, Math.sin(a - d) * 1500, Math.cos(a + d) * 1500, Math.sin(a + d) * 1500); }
    card.add(rays);
    scene.tweens.add({ targets: rays, angle: 360, duration: 48_000, repeat: -1 });
  }
  card.add([panel(scene, x, y, w + 16, h + 16, C.ink, C.ink), panel(scene, x, y, w, h, t.fill, t.edge), panel(scene, x, y, w - 28, h - 28, t.fill, t.inner)]);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) card.add(scene.add.rectangle(x + sx * (w / 2 - 24), y + sy * (h / 2 - 24), 16, 16, t.edge));
  if (look.left) hero(scene, card, x - w / 2 + HERO_W / 2 + 18, y + 24, look.left, false);
  if (look.right) hero(scene, card, x + w / 2 - HERO_W / 2 - 18, y + 24, look.right, true);

  // The title sits on a ribbon across the top edge, one letter at a time.
  const letters = [...title].map((ch) => label(scene, 0, top - 4, ch, 62, t.text).setStroke(hex(C.ink), 10));
  const gap = -9, width = letters.reduce((n, l) => n + l.width + gap, -gap), rw = width + 110;
  for (const s of [-1, 1]) card.add([scene.add.rectangle(x + s * (rw / 2 + 22), top + 16, 96, 78, t.tail), scene.add.rectangle(x + s * (rw / 2 + 62), top + 16, 18, 26, t.fill)]);
  card.add(panel(scene, x, top, rw, 100, t.ribbon, t.edge));
  let lx = x - width / 2;
  letters.forEach((l, i) => {
    l.setX(lx + l.width / 2); lx += l.width + gap;
    card.add(l);
    if (look.tone === 'win') scene.tweens.add({ targets: l, y: top - 16, duration: 240, delay: 500 + i * 55, yoyo: true, repeat: -1, repeatDelay: 1500, ease: 'Quad.easeOut' });
  });

  if (look.tone === 'win') {
    const confetti = scene.add.particles(0, 0, 'pixel', {
      x: { min: x - 950, max: x + 950 }, y: -30, lifespan: 4200, speedY: { min: 170, max: 340 }, speedX: { min: -60, max: 60 }, gravityY: 60,
      rotate: { start: 0, end: 540 }, scaleX: { min: 2, max: 4 }, scaleY: { min: 3, max: 6 }, tint: CONFETTI, frequency: 28, quantity: 1, stopAfter: 110,
    });
    card.add(confetti);
  } else if (look.tone === 'lose') {
    // A private rain cloud, drawn behind the text.
    card.add(scene.add.particles(0, 0, 'pixel', {
      x: { min: x - w / 2 + 40, max: x + w / 2 - 40 }, y: top + 56, lifespan: ((h - 90) / 300) * 1000, speedY: 300, scaleX: 0.6, scaleY: 4, alpha: 0.35, tint: 0x9fb4f0, frequency: 45, quantity: 1,
    }));
  }
}
