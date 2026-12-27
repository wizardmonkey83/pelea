import Phaser from 'phaser';

export const W = 1920;
export const H = 1080;
export const FONT = 'Fredoka';
export const C = {
  night: 0x2b2233, panel: 0x3b2d42, panelLight: 0x57435c, cream: 0xfff1cf, gold: 0xffc857, red: 0xd9596a, green: 0x7fc46b, ink: 0x2a1a22,
};
export const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

export function label(
  scene: Phaser.Scene, x: number, y: number, text: string, size = 32, colour: number = C.cream, origin = 0.5,
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, text, { fontFamily: FONT, fontStyle: '600', fontSize: `${Math.round(size * 0.96)}px`, color: hex(colour), align: origin === 0.5 ? 'center' : 'left' }).setOrigin(origin, 0.5);
}

/** Rounded and glossy, with a thick lower edge. */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, fill: number = C.panel, edge: number = C.panelLight): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  const [l, t, r] = [x - w / 2, y - h / 2, Math.min(h / 2, w / 2, 30)], b = Math.min(6, h / 8);
  g.fillStyle(C.ink, 0.45).fillRoundedRect(l, t + 5, w, h, r).fillStyle(edge).fillRoundedRect(l, t, w, h, r);
  g.fillStyle(fill).fillRoundedRect(l + b, t + b, w - 2 * b, h - 2 * b, Math.max(2, r - b));
  g.fillStyle(0xffffff, 0.16).fillRoundedRect(l + b + 6, t + b + 3, w - 2 * b - 12, Math.min(26, h * 0.3), Math.min(12, h * 0.14));
  return g;
}

/** A rounded, glossy button face, drawn round its own centre. */
export function pill(g: Phaser.GameObjects.Graphics, w: number, h: number, [fill, lip]: readonly [number, number]): Phaser.GameObjects.Graphics {
  const r = h / 2;
  return g.clear().fillStyle(C.ink, 0.25).fillRoundedRect(-w / 2, -h / 2 + 11, w, h, r).fillStyle(lip).fillRoundedRect(-w / 2, -h / 2 + 6, w, h, r)
    .fillStyle(fill).fillRoundedRect(-w / 2, -h / 2, w, h, r).fillStyle(0xffffff, 0.2).fillRoundedRect(-w / 2 + 16, -h / 2 + 6, w - 32, h * 0.28, h * 0.14);
}
export const PILL = { on: [0xf4842f, 0xb9501a], off: [0x8d6f62, 0x634a40] } as const;

export function button(scene: Phaser.Scene, x: number, y: number, w: number, text: string, onClick: () => void): Phaser.GameObjects.Container {
  const bg = pill(scene.add.graphics(), w, 68, PILL.on);
  const zone = scene.add.zone(0, 0, w, 68).setInteractive({ useHandCursor: true }).on('pointerdown', onClick);
  return scene.add.container(x, y, [bg, label(scene, 0, -2, text, 30), zone]);
}
