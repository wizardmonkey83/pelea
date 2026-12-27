import Phaser from 'phaser';
import { ANIMALS } from '../core/animals.ts';
import { BIOMES } from '../core/map.ts';
import type { MatchSetup } from './state.ts';

// The 3D toy art. The models live in art/toy.py, which renders the pictures loaded here.

/** Frames per second for a 16-frame loop. */
const POSES = { idle: 8, think: 7, cheer: 26, run: 30, hit: 24, dizzy: 14, pull: 9, heave: 20 };
export type Pose = keyof typeof POSES;
/** Each camera angle: frame size, frames per loop, how far below the centre the feet are, and the poses in the order they are stored. */
const ALL: Pose[] = ['idle', 'think', 'cheer', 'run', 'hit', 'dizzy'];
export const VIEWS: Record<'front' | 'near' | 'far' | 'map' | 'tug', { cell: number; frames: number; feet: number; poses: Pose[] }> = {
  front: { cell: 320, frames: 16, feet: 0.38, poses: ALL },
  near: { cell: 400, frames: 12, feet: 0.335, poses: ALL },
  far: { cell: 208, frames: 12, feet: 0.371, poses: ALL },
  map: { cell: 176, frames: 12, feet: 0.295, poses: ['idle', 'cheer'] },
  tug: { cell: 320, frames: 12, feet: 0.38, poses: ['pull', 'heave'] },
};
export type View = keyof typeof VIEWS;
const sheet = (id: string, view: View): string => (view === 'front' ? `toy-${id}` : `toy-${id}-${view}`);
const PATCHES = Array.from({ length: 12 }, (_, i) => i);
/** Round corner buttons, drawn when first needed. */
export const ICONS = { settings: 'toy-gear', help: 'toy-help' } as const;
export const LAND_STEPS = 6;
/** Pictures of the two battle platforms sliding together, from apart to touching. */
export const JOIN_STEPS = 10;

const url = (file: string): string => `${import.meta.env.BASE_URL}toy/${file}`;
/** A picture unpacked off the main thread. Phaser's own loader unpacks them one by one, which takes several times as long. */
class Picture extends Phaser.Loader.File {
  private frame: Phaser.Types.Textures.SpriteSheetConfig | undefined;
  constructor(scene: Phaser.Scene, key: string, from: string, frame?: Phaser.Types.Textures.SpriteSheetConfig) {
    super(scene.load, { type: 'image', cache: scene.textures, extension: 'webp', responseType: 'blob', key, url: from } as Phaser.Types.Loader.FileConfig);
    this.frame = frame;
  }
  override onProcess(): void {
    this.state = Phaser.Loader.FILE_PROCESSING;
    createImageBitmap(this.xhrLoader!.response as Blob).then((b) => { this.data = b; this.onProcessComplete(); }, () => this.onProcessError());
  }
  override addToCache(): void {
    const image = this.data as HTMLImageElement, { textures } = this.loader.scene.sys;
    if (this.frame) textures.addSpriteSheet(this.key, image, this.frame); else textures.addImage(this.key, image);
  }
}
const picture = (scene: Phaser.Scene, key: string, file: string, frame?: Phaser.Types.Textures.SpriteSheetConfig): void => { scene.load.addFile(new Picture(scene, key, url(file), frame)); };
const loadView = (scene: Phaser.Scene, id: string, view: View): void => { const { cell } = VIEWS[view]; picture(scene, sheet(id, view), `${view === 'front' ? id : `${id}-${view}`}.webp`, { frameWidth: cell, frameHeight: cell }); };

/** Everything the menu needs. Each match brings its own art. */
export function loadToys(scene: Phaser.Scene): void {
  for (const { id } of ANIMALS) loadView(scene, id, 'front');
  for (const { id } of BIOMES) picture(scene, `toy-menu-${id}`, `${id}/menu.webp`);
  for (const part of ['rope', 'ribbon']) scene.load.image(`toy-${part}`, url(`${part}.webp`));
}

/** Pictures held for the current match, to be let go when a different one starts. */
let held = new Set<string>();

/** Call from `preload`: fetches one match's map and animals, and drops whatever the last match had that this one does not. */
export function loadMatch(scene: Phaser.Scene, { biome: { id: biome }, seats }: Pick<MatchSetup, 'biome' | 'seats'>, game: 'conquest' | 'tug'): void {
  const cast = [...new Set(seats.map((s) => s.animal.id))], me = seats.filter((s) => s.human !== null).map((s) => s.animal.id),
    // Animals won over keep their looks, so any of them may be seen from behind in your squad.
    views: View[] = game === 'tug' ? ['tug'] : ['map', 'near', 'far'];
  const images = new Map<string, string>(), key = (name: string) => `toy-${biome}-${name}`, want = (name: string) => images.set(key(name), `${biome}/${name}.webp`);
  if (game === 'tug') want('tug');
  else {
    want('board');
    for (let k = 0; k < JOIN_STEPS; k++) {
      want(`join-${k}`);
      for (const id of cast) want(`${me.includes(id) ? 'near' : 'far'}-${id}-${k}`);
    }
  }
  const lands = game === 'tug' ? [] : PATCHES.flatMap((i) => [...cast, 'bare'].map((id) => [i, id] as const));
  const need = new Set([...images.keys(), ...lands.map(([i, id]) => key(`land-${i}-${id}`)), ...cast.flatMap((id) => [...views.map((v) => sheet(id, v)), ...(game === 'tug' ? [`toy-${id}-grip`] : [])])]);
  for (const old of held) {
    if (need.has(old)) continue;
    for (const pose of Object.keys(POSES)) scene.anims.remove(`${old}-${pose}`);
    if (scene.textures.exists(old)) scene.textures.remove(old);
  }
  held = need;
  const missing = (k: string) => !scene.textures.exists(k);
  images.forEach((file, k) => { if (missing(k)) picture(scene, k, file); });
  for (const id of cast) {
    for (const v of views) if (missing(sheet(id, v))) loadView(scene, id, v);
    if (game === 'tug' && missing(`toy-${id}-grip`)) picture(scene, `toy-${id}-grip`, `${id}-grip.webp`, { frameWidth: 320, frameHeight: 320 });
  }
  if (game === 'conquest') {
    const boxes = key('land'), land = () => { const sizes = scene.cache.json.get(boxes) as number[][]; for (const [i, id] of lands) { const k = key(`land-${i}-${id}`), [, , frameWidth, frameHeight] = sizes[i]; if (missing(k)) picture(scene, k, `${biome}/land-${i}-${id}.webp`, { frameWidth, frameHeight }); } };
    // The size of each patch's frames is only known once the list of boxes has loaded.
    if (scene.cache.json.exists(boxes)) land(); else { scene.load.once(`filecomplete-json-${boxes}`, land); scene.load.json(boxes, url(`${biome}/land.json`)); }
    if (!scene.cache.json.exists(key('join'))) scene.load.json(key('join'), url(`${biome}/join.json`));
    if (!scene.cache.binary.exists(key('song'))) scene.load.binary(key('song'), url(`${biome}/intro.ogg`));
    if (!scene.cache.video.exists(key('intro'))) scene.load.video(key('intro'), url(`${biome}/intro.webm`), true);
  }
  const note = scene.add.text(960, 540, 'Loading...', { fontFamily: 'Fredoka', fontStyle: '600', fontSize: '48px', color: '#fff1cf' }).setOrigin(0.5).setAlpha(0);
  scene.tweens.add({ targets: note, alpha: 1, duration: 200, delay: 250 });
  scene.load.once('complete', () => { note.destroy(); for (const id of cast) for (const v of views) animate(scene, id, v); });
  // With nothing to fetch, 'complete' never comes.
  if (!scene.load.list.size) { note.destroy(); }
}

function animate(scene: Phaser.Scene, id: string, view: View): void {
  const key = sheet(id, view), { frames: n, poses } = VIEWS[view];
  poses.forEach((pose, row) => {
    if (!scene.anims.exists(`${key}-${pose}`)) scene.anims.create({ key: `${key}-${pose}`, frameRate: (POSES[pose] * n) / 16, repeat: -1, frames: scene.anims.generateFrameNumbers(key, { start: row * n, end: row * n + n - 1 }) });
  });
}

/** Adds an animal standing with its feet at `feet`. */
export function toy(scene: Phaser.Scene, id: string, feet: number, scale: number, flip: boolean, pose: Pose): Phaser.GameObjects.Sprite {
  const s = scene.add.sprite(0, feet - VIEWS.front.feet * VIEWS.front.cell * scale, `toy-${id}`).setScale(scale).setFlipX(flip);
  act(s, pose);
  return s;
}

/** Changes what an animal is doing. */
export function act(img: Phaser.GameObjects.Image, pose: Pose): void {
  if (!img.active) return;
  const sprite = img as Phaser.GameObjects.Sprite, key = `${img.texture.key}-${pose}`;
  if (sprite.anims.getName() === key) return;
  // Everyone starts at a different moment, so squads never move in step.
  sprite.play({ key, startFrame: Math.floor(Math.random() * 12) });
}

type Ctx = CanvasRenderingContext2D;
function paint(scene: Phaser.Scene, key: string, w: number, h: number, draw: (c: Ctx) => void): void {
  const tex = scene.textures.createCanvas(key, w, h)!;
  draw(tex.context); tex.refresh();
}
function fade(c: Ctx, y0: number, y1: number, from: string, to: string): CanvasGradient {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, from); g.addColorStop(1, to);
  return g;
}
function round(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient): void {
  c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
}

/** A thick, shiny letter tile. */
function tile(scene: Phaser.Scene, key: string, top: string, bottom: string, side: string): void {
  paint(scene, key, 176, 192, (c) => {
    round(c, 4, 12, 168, 176, 36, side);
    round(c, 4, 4, 168, 162, 36, fade(c, 4, 166, top, bottom));
    round(c, 18, 12, 140, 40, 20, fade(c, 12, 52, 'rgba(255,255,255,.75)', 'rgba(255,255,255,0)'));
  });
}

export function makeToys(scene: Phaser.Scene): void {
  for (const { id } of ANIMALS) animate(scene, id, 'front');
  tile(scene, 'toy-card', '#fffdf2', '#ffe9b8', '#d99a4e');
  tile(scene, 'toy-card-used', '#8d6a58', '#77543f', '#573a2c');
  tile(scene, 'toy-card-back', '#ff8a5c', '#e2493c', '#9c2836');
  paint(scene, 'toy-slot', 176, 192, (c) => {
    round(c, 4, 8, 168, 172, 36, 'rgba(60,28,20,.62)');
    c.strokeStyle = 'rgba(255,236,190,.75)'; c.lineWidth = 7; c.setLineDash([26, 16]);
    c.beginPath(); c.roundRect(10, 14, 156, 160, 32); c.stroke();
  });
  paint(scene, 'toy-marker', 192, 208, (c) => { c.strokeStyle = '#ffd21f'; c.lineWidth = 14; c.beginPath(); c.roundRect(9, 9, 174, 190, 42); c.stroke(); });
  for (const [key, on] of [['', false], ['-on', true]] as const) {
    const disc = (c: CanvasRenderingContext2D) => {
      c.fillStyle = 'rgba(42,26,34,.45)'; c.beginPath(); c.arc(64, 69, 56, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffc857'; c.beginPath(); c.arc(64, 64, 56, 0, Math.PI * 2); c.fill();
      c.fillStyle = on ? '#9c4a1c' : '#3b2d42'; c.beginPath(); c.arc(64, 64, 48, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,.14)'; c.beginPath(); c.ellipse(64, 38, 32, 14, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = c.strokeStyle = '#fff1cf';
    };
    paint(scene, `toy-gear${key}`, 128, 128, (c) => {
      disc(c); c.translate(64, 64);
      for (let k = 0; k < 8; k++) { c.rotate(Math.PI / 4); c.beginPath(); c.roundRect(-6.5, -32, 13, 16, 4); c.fill(); }
      c.beginPath(); c.arc(0, 0, 23, 0, Math.PI * 2); c.arc(0, 0, 9.5, 0, Math.PI * 2, true); c.fill();
    });
    paint(scene, `toy-help${key}`, 128, 128, (c) => { disc(c); c.font = '600 72px Fredoka'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', 64, 68); });
  }
  // Faces for the round badges: where each head is in its picture, and how far it reaches.
  const heads: Record<string, [number, number, number]> = { lion: [155, 102, 86], croc: [180, 112, 78], penguin: [164, 108, 74], bear: [160, 108, 76], toucan: [178, 108, 80], fennec: [164, 100, 86] };
  for (const { id } of ANIMALS) paint(scene, `toy-face-${id}`, 160, 160, (c) => {
    const [x, y, r] = heads[id];
    c.fillStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.arc(80, 80, 80, 0, Math.PI * 2); c.fill(); c.clip();
    c.drawImage(scene.textures.get(sheet(id, 'front')).getSourceImage() as CanvasImageSource, x - r, y - r, 2 * r, 2 * r, 4, 6, 152, 152);
  });
  paint(scene, 'toy-berry', 64, 48, (c) => {
    c.strokeStyle = '#4f9a3c'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(18, 26); c.quadraticCurveTo(24, 8, 36, 5); c.quadraticCurveTo(44, 12, 46, 26); c.stroke();
    for (const x of [18, 46]) { c.fillStyle = fade(c, 18, 46, '#ff6b86', '#c4224a'); c.beginPath(); c.arc(x, 32, 14, 0, Math.PI * 2); c.fill(); c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.arc(x - 5, 26, 4, 0, Math.PI * 2); c.fill(); }
  });
  paint(scene, 'toy-pixel', 32, 32, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(16, 16, 15, 0, Math.PI * 2); c.fill(); });
  paint(scene, 'toy-star', 40, 40, (c) => {
    c.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 8 : 17; c.lineTo(20 + Math.cos(a) * r, 21 + Math.sin(a) * r); }
    c.closePath(); c.lineJoin = 'round'; c.lineWidth = 5; c.strokeStyle = '#d97a14'; c.stroke(); c.fillStyle = fade(c, 4, 36, '#fff3a6', '#ffbe2e'); c.fill();
  });
  paint(scene, 'toy-crown', 72, 46, (c) => {
    c.beginPath(); c.moveTo(8, 38);
    for (const [x, y] of [[5, 12], [21, 24], [36, 6], [51, 24], [67, 12], [64, 38]]) c.lineTo(x, y);
    c.closePath(); c.lineJoin = 'round'; c.lineWidth = 6; c.strokeStyle = '#b4600f'; c.stroke(); c.fillStyle = fade(c, 6, 40, '#fff0a0', '#ffb01f'); c.fill();
    for (const [x, colour] of [[21, '#38b6e8'], [36, '#ef3f5b'], [51, '#38b6e8']] as const) { c.fillStyle = colour; c.beginPath(); c.arc(x, 31, 4.5, 0, Math.PI * 2); c.fill(); }
  });
}

/** An animal standing somewhere in a 3D scene. Move x, y and z in world units and call `place`. */
export class Toon {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly shadow: Phaser.GameObjects.Ellipse;
  x = 0; y = 0; z = 0;
  /** Height above the ground, tilt in degrees, and size compared with the model. */
  hop = 0; spin = 0; alpha = 1; size = 1;
  /** Where it belongs when nothing is happening. */
  home = { x: 0, y: 0 };
  id: string;
  private view!: View;
  private scene: Phaser.Scene;
  constructor(scene: Phaser.Scene, id: string, view: View, x: number, y: number, z: number, size: number) {
    this.scene = scene; this.id = id; this.x = x; this.y = y; this.z = z; this.size = size; this.home = { x, y };
    this.shadow = scene.add.ellipse(0, 0, 100, 100, 0x3a1a08, 0.3);
    this.sprite = scene.add.sprite(0, 0, sheet(id, view));
    this.look(view); this.act('idle');
  }
  look(view: View): void {
    this.view = view;
    this.sprite.setTexture(sheet(this.id, view)).setOrigin(0.5, 0.5 + VIEWS[view].feet);
  }
  act(pose: Pose): void { act(this.sprite, pose); }
  /** Runs a pose for a moment. */
  show(pose: Pose, ms: number, then: Pose): void { this.act(pose); this.scene.time.delayedCall(ms, () => { if (this.sprite.anims?.getName().endsWith(pose)) this.act(then); }); }
  place(at: (x: number, y: number, z: number) => { x: number; y: number; k: number }): this {
    const p = at(this.x, this.y, this.z + this.hop), g = at(this.x, this.y, this.z);
    this.sprite.setPosition(p.x, p.y).setScale((p.k * 2.95 * this.size) / VIEWS[this.view].cell).setAngle(this.spin).setAlpha(this.alpha);
    const wide = g.k * 1.15 * this.size * Math.max(0.5, 1 - this.hop * 0.12);
    this.shadow.setPosition(g.x, g.y).setScale(wide / 100, (wide * 0.38) / 100).setAlpha(0.3 * this.alpha * Math.max(0.3, 1 - this.hop * 0.2));
    return this;
  }
  depth(d: number): this { this.shadow.setDepth(d - 0.01); this.sprite.setDepth(d); return this; }
  destroy(): void { this.scene.tweens.killTweensOf(this); this.sprite.destroy(); this.shadow.destroy(); }
}
