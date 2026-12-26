import Phaser from 'phaser';

export const W = 1920;
export const H = 1080;
export const FONT = '"Jersey 10"';
export const C = {
  night: 0x2b2233, panel: 0x3b2d42, panelLight: 0x57435c, cream: 0xfff1cf, gold: 0xffc857, red: 0xd9596a, green: 0x7fc46b, ink: 0x2a1a22,
};
export const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

export function label(
  scene: Phaser.Scene, x: number, y: number, text: string, size = 32, colour: number = C.cream, origin = 0.5,
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, text, { fontFamily: FONT, fontSize: `${Math.round(size * 1.25)}px`, color: hex(colour), align: origin === 0.5 ? 'center' : 'left' }).setOrigin(origin, 0.5);
}

/** Chunky stepped-corner panel. */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, fill: number = C.panel, edge: number = C.panelLight): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  const s = 6;
  const block = (inset: number, colour: number) => {
    g.fillStyle(colour);
    g.fillRect(x - w / 2 + inset + s, y - h / 2 + inset, w - 2 * (inset + s), h - 2 * inset);
    g.fillRect(x - w / 2 + inset, y - h / 2 + inset + s, w - 2 * inset, h - 2 * (inset + s));
  };
  block(0, edge); block(s, fill);
  return g;
}

export function button(scene: Phaser.Scene, x: number, y: number, w: number, text: string, onClick: () => void, colour = 0x9c4a1c): Phaser.GameObjects.Container {
  const bg = panel(scene, 0, 0, w, 68, colour, C.gold);
  const zone = scene.add.zone(0, 0, w, 68).setInteractive({ useHandCursor: true }).on('pointerdown', onClick);
  return scene.add.container(x, y, [bg, label(scene, 0, -2, text, 30), zone]);
}
