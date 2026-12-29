import Phaser from 'phaser';

export const W = 1920;
export const H = 1080;
/**
 * How many real pixels the picture has for each of its own, so that it stays sharp on screens larger than 1080p.
 * Going past 1.5 is hard to see, and costs a small computer on a 4K screen a lot.
 * Everything is still placed on a 1920 x 1080 grid: see `sharpen`.
 */
export const FINE = Math.min(1.5, Math.max(1, Number(import.meta.env.DEV && new URLSearchParams(location.search).get('fine')) || Math.min(screen.width / W, screen.height / H) * devicePixelRatio));
/** Points a scene's camera at that grid. Each scene calls it before drawing anything. */
export const sharpen = (scene: Phaser.Scene): void => { scene.cameras.main.setOrigin(0).setZoom(FINE); };
/** Where the mouse is on the grid. */
export const spot = (p: Phaser.Input.Pointer): { x: number; y: number } => ({ x: p.x / FINE, y: p.y / FINE });
export const FONT = 'Fredoka';
export const C = {
  night: 0x141a36, panel: 0x2a3666, panelLight: 0x5c70b4, cream: 0xfff1cf, gold: 0xffc857, red: 0xe0566a, green: 0x63c46f, ink: 0x211a30, /** Quieter words on a dark panel. */ mist: 0xb4c0e6,
};
export const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

export function label(
  scene: Phaser.Scene, x: number, y: number, text: string, size = 32, colour: number = C.cream, origin = 0.5,
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, text, { fontFamily: FONT, fontStyle: '600', fontSize: `${Math.round(size * 0.96)}px`, color: hex(colour), resolution: FINE, align: origin === 0.5 ? 'center' : 'left' }).setOrigin(origin, 0.5);
}

/** A title in heavier, shaded letters. */
export function title(scene: Phaser.Scene, x: number, y: number, text: string, size: number, [from, to]: readonly [string, string] = ['#fff3c4', '#ffb93b'], origin = 0.5): Phaser.GameObjects.Text {
  const t = label(scene, x, y, text, size, C.gold, origin).setFontStyle('700').setStroke(hex(C.ink), Math.max(6, size * 0.14)).setShadow(0, size * 0.06, 'rgba(18,12,34,.75)', size * 0.05, true, false).setPadding(0, size * 0.16);
  const g = t.context.createLinearGradient(0, t.height * 0.25, 0, t.height * 0.78); g.addColorStop(0, from); g.addColorStop(1, to);
  return t.setFill(g);
}

// ---- panels, cards and buttons: all of them drawn once and kept as pictures ----
/** How a surface looks: shaded from `top` to `bottom`, with an outline, and a lip underneath that makes it stand up. */
export interface Look { top: number; bottom: number; edge?: number; line?: number; r?: number; lip?: number; under?: number; /** Strength of its shadow, and of the light along its top. */ shade?: number; sheen?: number; /** Shines, for whatever is chosen. */ glow?: number }
/** Room round the edge for shadows and glows. */
const MARGIN = 44;
const mix = (a: number, b: number, k: number): number => [16, 8, 0].reduce((n, s) => n | (Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s), 0);
export const tint = (c: number, k: number): number => mix(c, k > 0 ? 0xffffff : 0x0a0a22, Math.abs(k));
const rgba = (c: number, a: number): string => `rgba(${c >> 16},${(c >> 8) & 255},${c & 255},${a})`;

/** Draws a picture once, at the screen's own sharpness, on a grid of its own. */
export function drawn(scene: Phaser.Scene, key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): string {
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.createCanvas(key, Math.ceil(w * FINE), Math.ceil(h * FINE))!;
    tex.context.scale(FINE, FINE); draw(tex.context); tex.refresh();
  }
  return key;
}
export const place = (scene: Phaser.Scene, x: number, y: number, key: string): Phaser.GameObjects.Image => scene.add.image(x, y, key).setScale(1 / FINE);

export function surface(scene: Phaser.Scene, w: number, h: number, look: Look): string {
  const { top, bottom, edge = top, line = 3, r = 28, lip = 0, under = bottom, shade = 0.45, sheen = 0.12, glow } = look;
  return drawn(scene, `ui-${w}x${h}-${JSON.stringify(look)}`, w + 2 * MARGIN, h + 2 * MARGIN, (c) => {
    const face = h - lip, round = (inset: number, tall: number, fill: string | CanvasGradient) => { c.fillStyle = fill; c.beginPath(); c.roundRect(inset, inset, w - 2 * inset, tall - 2 * inset, Math.max(2, Math.min(r, face / 2, w / 2) - inset)); c.fill(); };
    c.translate(MARGIN, MARGIN);
    if (glow !== undefined) { c.shadowColor = rgba(glow, 0.95); c.shadowBlur = 34 * FINE; round(0, h, hex(glow)); round(0, h, hex(glow)); }
    c.shadowColor = `rgba(10,8,30,${shade})`; c.shadowBlur = 24 * FINE; c.shadowOffsetY = 10 * FINE; round(0, h, hex(under)); c.shadowColor = 'transparent';
    round(0, face, hex(edge));
    const g = c.createLinearGradient(0, 0, 0, face); g.addColorStop(0, hex(top)); g.addColorStop(1, hex(bottom)); round(line, face, g);
    // Light falls on the top edge and fades down the front.
    const s = c.createLinearGradient(0, 0, 0, face); s.addColorStop(0, `rgba(255,255,255,${sheen})`); s.addColorStop(0.5, 'rgba(255,255,255,0)'); round(line, face, s);
    const l = c.createLinearGradient(0, 0, 0, face); l.addColorStop(0, `rgba(255,255,255,${Math.min(1, sheen * 3.2)})`); l.addColorStop(0.4, 'rgba(255,255,255,0)');
    c.strokeStyle = l; c.lineWidth = 2; c.beginPath(); c.roundRect(line + 1, line + 1, w - 2 * line - 2, face - 2 * line - 2, Math.max(2, Math.min(r, face / 2, w / 2) - line - 1)); c.stroke();
  });
}
export const plate = (scene: Phaser.Scene, x: number, y: number, w: number, h: number, look: Look): Phaser.GameObjects.Image => place(scene, x, y, surface(scene, Math.round(w), Math.round(h), look));

/** A dark panel, for anything laid over the picture. */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, fill: number = C.panel, edge: number = C.panelLight): Phaser.GameObjects.Image {
  return plate(scene, x, y, w, h, { top: tint(fill, 0.08), bottom: tint(fill, -0.3), edge, line: h < 70 ? 2.5 : 4, r: Math.min(30, h * 0.36), shade: h < 70 ? 0.3 : 0.5 });
}
/** The cream of the letter tiles, for results and anything to be read at leisure. */
export const TILE: Look = { top: 0xfffdf6, bottom: 0xffefd0, edge: 0xffffff, line: 4, r: 44, lip: 16, under: 0xdd9b4b, shade: 0.5, sheen: 0 };

export const FACE = {
  on: { top: 0xffc451, bottom: 0xf47f27, edge: 0xffdf98, line: 3, r: 24, lip: 9, under: 0xa9461a, shade: 0.4, sheen: 0.22 },
  off: { top: 0x5a6db0, bottom: 0x3d4c88, edge: 0x7f92d2, line: 3, r: 24, lip: 9, under: 0x222c58, shade: 0.35, sheen: 0.14 },
} as const satisfies Record<string, Look>;
/** The words on a button, sunk a little into it. */
export const buttonText = (scene: Phaser.Scene, x: number, y: number, text: string, size: number): Phaser.GameObjects.Text => label(scene, x, y - 5, text, size, 0xffffff).setShadow(0, 3, 'rgba(34,14,40,.55)', 0, false, true);

export function button(scene: Phaser.Scene, x: number, y: number, w: number, text: string, onClick: () => void, { h = 76, size = 32, face = FACE.on }: { h?: number; size?: number; face?: Look } = {}): Phaser.GameObjects.Container {
  const box = scene.add.container(x, y), zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
  zone.on('pointerdown', () => { box.setY(y + 4); onClick(); }).on('pointerover', () => box.setScale(1.03)).on('pointerout', () => box.setScale(1).setY(y)).on('pointerup', () => box.setY(y));
  return box.add([plate(scene, 0, 0, w, h, face), buttonText(scene, 0, 0, text, size), zone]);
}

/** A bar that empties: a rounded trough with a glossy fill. */
export class Gauge {
  readonly root: Phaser.GameObjects.Container;
  private fill: Phaser.GameObjects.Graphics;
  private w: number; private h: number;
  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    this.w = w; this.h = h; this.fill = scene.add.graphics();
    this.root = scene.add.container(x, y, [place(scene, 0, 0, drawn(scene, `ui-trough-${w}x${h}`, w + 12, h + 12, (c) => {
      const g = c.createLinearGradient(0, 0, 0, h + 12); g.addColorStop(0, '#0b0f28'); g.addColorStop(1, '#202a58');
      c.fillStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.roundRect(0, 0, w + 12, h + 12, h / 2 + 6); c.fill(); c.fillStyle = g; c.beginPath(); c.roundRect(2, 2, w + 8, h + 8, h / 2 + 4); c.fill();
    })), this.fill]);
    this.set(1);
  }
  set(share: number, colour: number = C.gold): this {
    const { w, h, fill } = this, long = Math.max(h, w * share);
    fill.clear(); if (share <= 0) return this;
    fill.fillStyle(tint(colour, -0.22)).fillRoundedRect(-w / 2, -h / 2, long, h, h / 2).fillStyle(colour).fillRoundedRect(-w / 2, -h / 2, long, h * 0.8, h * 0.4);
    if (long > h * 1.2) fill.fillStyle(0xffffff, 0.4).fillRoundedRect(-w / 2 + h * 0.35, -h * 0.34, long - h * 0.7, h * 0.2, h * 0.1);
    return this;
  }
}

/** A map behind a menu: softened, darkened towards the edges, and never quite still. */
export function backdrop(scene: Phaser.Scene, map: string, dim = 0.5, blur = 5): Phaser.GameObjects.Image {
  const back = scene.add.image(W / 2, H / 2, soften(scene, map, dim, blur)).setDisplaySize(W * 1.05, H * 1.05), { scaleX, scaleY } = back;
  scene.tweens.add({ targets: back, scaleX: scaleX * 1.05, scaleY: scaleY * 1.05, duration: 16000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  // Motes in the light.
  scene.add.particles(0, 0, 'toy-pixel', { x: { min: 0, max: W }, y: { min: H * 0.2, max: H + 40 }, lifespan: 9000, speedY: { min: -34, max: -10 }, speedX: { min: -14, max: 14 }, scale: { min: 0.08, max: 0.26 }, alpha: { onEmit: () => 0, onUpdate: (_p: unknown, _k: unknown, t: number) => 0.5 * Math.sin(t * Math.PI) }, tint: 0xfff0c0, blendMode: 'ADD', frequency: 240, advance: 9000 });
  return back;
}
export function soften(scene: Phaser.Scene, map: string, dim = 0.5, blur = 5): string {
  const key = `ui-back-${map}-${dim}-${blur}`;
  if (scene.textures.exists(key)) return key;
  const w = W / 2, h = H / 2, tex = scene.textures.createCanvas(key, w, h)!, c = tex.context;
  c.filter = blur ? `blur(${blur}px) saturate(1.12)` : 'none'; c.drawImage(scene.textures.get(map).getSourceImage() as CanvasImageSource, -16, -9, w + 32, h + 18); c.filter = 'none';
  c.fillStyle = rgba(0x16204a, dim); c.fillRect(0, 0, w, h);
  const g = c.createRadialGradient(w / 2, h * 0.45, h * 0.3, w / 2, h / 2, w * 0.66); g.addColorStop(0, 'rgba(12,14,40,0)'); g.addColorStop(1, 'rgba(12,14,40,.62)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  tex.refresh(); return key;
}
/** Part of a picture in a frame with round corners. `focus` is the middle of the part shown, as shares of the picture, and `zoom` how closely. */
export function framed(scene: Phaser.Scene, x: number, y: number, w: number, h: number, picture: string, { r = 20, zoom = 1, focus = [0.5, 0.5], fade = 0 }: { r?: number; zoom?: number; focus?: [number, number]; /** Darkens the foot, for words to go on. */ fade?: number } = {}): Phaser.GameObjects.Image {
  return place(scene, x, y, drawn(scene, `ui-pic-${picture}-${w}x${h}-${r}-${zoom}-${focus.join()}-${fade}`, w, h, (c) => {
    const from = scene.textures.get(picture).getSourceImage() as HTMLImageElement, k = Math.max(w / from.width, h / from.height) * zoom, at = (size: number, whole: number, f: number) => Math.min(0, Math.max(size - whole, size / 2 - whole * f));
    c.beginPath(); c.roundRect(0, 0, w, h, r); c.clip(); c.imageSmoothingQuality = 'high';
    c.drawImage(from, at(w, from.width * k, focus[0]), at(h, from.height * k, focus[1]), from.width * k, from.height * k);
    if (fade) { const g = c.createLinearGradient(0, h * 0.45, 0, h); g.addColorStop(0, 'rgba(14,16,44,0)'); g.addColorStop(1, `rgba(14,16,44,${fade})`); c.fillStyle = g; c.fillRect(0, 0, w, h); }
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 3; c.beginPath(); c.roundRect(1.5, 1.5, w - 3, h - 3, r - 1.5); c.stroke();
  }));
}
/** A round stand for an animal, in its own colour. */
export function stand(scene: Phaser.Scene, x: number, y: number, wide: number, colour: number): Phaser.GameObjects.Image {
  const w = Math.round(wide), h = Math.round(wide * 0.36), deep = Math.round(wide * 0.09);
  return place(scene, x, y + deep / 2 + 10, drawn(scene, `ui-stand-${w}-${colour}`, w + 40, h + deep + 60, (c) => {
    const oval = (dy: number, k: number, fill: string | CanvasGradient) => { c.fillStyle = fill; c.beginPath(); c.ellipse(w / 2 + 20, h / 2 + 20 + dy, (w / 2) * k, (h / 2) * k, 0, 0, Math.PI * 2); c.fill(); };
    c.shadowColor = 'rgba(10,8,30,.6)'; c.shadowBlur = 20 * FINE; c.shadowOffsetY = 8 * FINE; oval(deep, 1, hex(tint(colour, -0.5))); c.shadowColor = 'transparent';
    c.fillStyle = hex(tint(colour, -0.5)); c.fillRect(20, h / 2 + 20, w, deep); oval(deep, 1, hex(tint(colour, -0.5)));
    oval(0, 1, hex(tint(colour, 0.35))); const g = c.createRadialGradient(w / 2 + 20, h / 2 + 10, 10, w / 2 + 20, h / 2 + 20, w * 0.5); g.addColorStop(0, hex(tint(colour, 0.3))); g.addColorStop(1, hex(tint(colour, -0.12))); oval(0, 0.93, g);
    // Where whoever stands on it touches down.
    c.save(); c.translate(w / 2 + 20, h / 2 + 26); c.scale(1, 0.34); const d = c.createRadialGradient(0, 0, 0, 0, 0, w * 0.3); d.addColorStop(0, 'rgba(30,14,30,.62)'); d.addColorStop(0.5, 'rgba(30,14,30,.34)'); d.addColorStop(1, 'rgba(30,14,30,0)'); c.fillStyle = d; c.beginPath(); c.arc(0, 0, w * 0.3, 0, Math.PI * 2); c.fill(); c.restore();
  }));
}
/** A controller or a keyboard, in one colour. */
export function device(scene: Phaser.Scene, x: number, y: number, kind: 'pad' | 'keys', size: number, colour: number = C.cream): Phaser.GameObjects.Image {
  return place(scene, x, y, drawn(scene, `ui-${kind}`, 200, 130, (c) => {
    c.fillStyle = '#fff';
    if (kind === 'pad') {
      c.beginPath(); c.moveTo(56, 18); c.bezierCurveTo(74, 14, 78, 24, 100, 24); c.bezierCurveTo(122, 24, 126, 14, 144, 18); c.bezierCurveTo(176, 24, 190, 72, 188, 100); c.bezierCurveTo(186, 126, 160, 126, 148, 104); c.bezierCurveTo(140, 90, 132, 86, 100, 86); c.bezierCurveTo(68, 86, 60, 90, 52, 104); c.bezierCurveTo(40, 126, 14, 126, 12, 100); c.bezierCurveTo(10, 72, 24, 24, 56, 18); c.fill();
      c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.roundRect(52, 38, 10, 32, 3); c.roundRect(41, 49, 32, 10, 3); c.fill();
      for (const [dx, dy] of [[0, -13], [13, 0], [0, 13], [-13, 0]]) { c.beginPath(); c.arc(144 + dx, 53 + dy, 6.2, 0, Math.PI * 2); c.fill(); }
    } else {
      c.beginPath(); c.roundRect(8, 22, 184, 88, 14); c.fill(); c.globalCompositeOperation = 'destination-out';
      for (let r = 0; r < 3; r++) for (let k = 0; k < 9; k++) { if (r === 2 && (k < 2 || k > 6)) continue; if (r === 2 && k > 2) continue; c.beginPath(); c.roundRect(20 + k * 18, 34 + r * 23, r === 2 ? 88 : 13, 15, 3); c.fill(); }
    }
  })).setScale(size / 200 / FINE).setTint(colour);
}

/** A tick in a green circle. */
export function tickMark(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Image {
  return place(scene, x, y, drawn(scene, 'ui-tick', 52, 52, (c) => {
    c.fillStyle = '#fff'; c.beginPath(); c.arc(26, 26, 23, 0, Math.PI * 2); c.fill(); c.fillStyle = '#3fae57'; c.beginPath(); c.arc(26, 26, 19, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 5.5; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(17, 27); c.lineTo(24, 34); c.lineTo(36, 19); c.stroke();
  }));
}
/** A small letter tile. */
export function letterTile(scene: Phaser.Scene, x: number, y: number, letter: string): Phaser.GameObjects.GameObject[] {
  const face = drawn(scene, 'ui-letter', 56, 56, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(3, 3, 50, 50, 13); c.fill(); });
  return [place(scene, x, y, face).setTint(C.cream), label(scene, x, y - 1, letter, 34, C.ink)];
}
