import Phaser from 'phaser';
import { ANIMALS } from '../core/animals.ts';
import { BIOMES, type Biome } from '../core/map.ts';
import type { MatchSetup } from './state.ts';
import { T } from './text.ts';
import { label, sharpen } from './theme.ts';

// The 3D toy art. The models live in art/toy.py, which renders the pictures loaded here.

/** Frames per second for a 16-frame loop. */
const POSES = { idle: 8, cheer: 26, run: 30, hit: 24, dizzy: 14, pull: 9, heave: 20, throw: 28 };
export type Pose = keyof typeof POSES;
/** Frames in every loop. */
const LOOP = 12;
/** How much ground one loop of running covers at size 1, so that feet never slide: `gait` in art/toy.py, stroke over duty. Short legs take short steps. */
const STRIDE: Record<string, number> = { penguin: 0.89, toucan: 1.26 }, LONG = 2.07;
/** The quickest legs go: five loops a second, a new picture for every one the screen shows. */
const FLAT_OUT = (5 * 16) / POSES.run;
/** How each animal lies on its belly, measured from its standing picture: how far over it settles, some on their snout and toes, and how high its middle is then. */
export const PRONE: Record<string, [number, number]> = { lion: [88, 0.66], bear: [88, 0.69], croc: [81, 0.67], fennec: [88, 0.55], penguin: [88, 0.47], toucan: [72, 0.59] };
/** The frame of a run with both feet off the ground. */
const AIRBORNE = 4;
const ACTS: Pose[] = ['idle', 'cheer', 'run', 'hit', 'dizzy'];
/** Each camera angle, mirroring art/toy.py: pixels to the model's 2.95 units, the size of a frame, how far below its centre the feet are in pixels, and the poses in the order they are stored. */
export const VIEWS: Record<'front' | 'near' | 'far' | 'map' | 'duel' | 'tug', { cell: number; w: number; h: number; feet: number; poses: Pose[] }> = {
  front: { cell: 512, w: 420, h: 532, feet: 204.8, poses: ['idle', 'cheer', 'hit', 'dizzy'] },
  near: { cell: 600, w: 492, h: 624, feet: 213.0, poses: ACTS },
  far: { cell: 360, w: 296, h: 374, feet: 140.8, poses: ACTS },
  map: { cell: 264, w: 216, h: 276, feet: 83.2, poses: ['idle', 'cheer', 'run'] },
  /** The same view as `front`, for the poses only a battle's ending needs. */
  duel: { cell: 512, w: 420, h: 532, feet: 204.8, poses: ['throw'] },
  tug: { cell: 512, w: 512, h: 512, feet: 194.6, poses: ['pull', 'heave'] },
};
export type View = keyof typeof VIEWS;
const sheet = (id: string, view: View): string => (view === 'front' ? `toy-${id}` : `toy-${id}-${view}`);
const PATCHES = Array.from({ length: 12 }, (_, i) => i);
/** Round corner buttons, drawn when first needed. */
export const ICONS = { settings: 'toy-gear', help: 'toy-help' } as const;
export const LAND_STEPS = 6;
/** Pictures of the two battle platforms sliding together, from apart to touching. */
export const JOIN_STEPS = 10;

/** What animals finish each other off with: how many units each picture is across, the height of its middle, and half its width. */
export const PROPS = {
  snowball: [1, 0.4, 0.33], coconut: [1, 0.4, 0.34], pineapple: [1.4, 0.5, 0.36], watermelon: [3.6, 1.2, 1.3], cannon: [3, 0.8, 1.1], jawlow: [4, 0.3, 1.8], jawtop: [4, 1.1, 1.8], cake: [1.2, 0.35, 0.42],
  cage: [4.4, 1.4, 1.75], ice: [3.6, 1.2, 1.6], crate: [2, 0.75, 0.62], glove: [2.4, 1.2, 0.9], spring: [3, 1.2, 1.5], pit: [4, 0, 1.8], mound: [1.6, 0, 0.6],
} as const satisfies Record<string, readonly [number, number, number]>;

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
const loadView = (scene: Phaser.Scene, id: string, view: View): void => { const { w, h } = VIEWS[view]; picture(scene, sheet(id, view), `${view === 'front' ? id : `${id}-${view}`}.webp`, { frameWidth: w, frameHeight: h }); };

/** Everything the menu needs. Each match brings its own art. */
export function loadToys(scene: Phaser.Scene): void {
  for (const { id } of ANIMALS) loadView(scene, id, 'front');
  for (const { id } of BIOMES) picture(scene, `toy-menu-${id}`, `${id}/menu.webp`);
  for (const part of ['rope', 'ribbon', 'logo']) scene.load.image(`toy-${part}`, url(`${part}.webp`));
  // For the tug of war's card on the menu.
  picture(scene, 'toy-menu-tug', 'menu-tug.webp');
  scene.load.json('toy-heads', url('heads.json'));
}

/** Where a head is in an animal's `front` pictures, in shares of a cell from the middle: the face and how far it reaches, and the top of the skull, with its tilt in degrees, in every frame of a cheer. */
export interface Head { face: [number, number, number]; crown: [number, number, number][] }
export const headOf = (scene: Phaser.Scene, id: string): Head => (scene.cache.json.get('toy-heads') as Record<string, Head>)[id];

/** Pictures held for the current match, to be let go when a different one starts. */
let held = new Set<string>();

/** Call from `preload`: fetches one match's map and animals, and drops whatever the last match had that this one does not. */
export function loadMatch(scene: Phaser.Scene, { biome: { id: biome }, seats }: Pick<MatchSetup, 'biome' | 'seats'>, game: 'conquest' | 'tug'): void {
  const cast = [...new Set(seats.map((s) => s.animal.id))], near = seats.find((s) => s.human === 0)!.animal.id,
    // Animals won over keep their looks, so any of them may be seen from behind in your squad.
    views: View[] = game === 'tug' ? ['tug'] : ['map', 'near', 'far', 'duel'];
  const images = new Map<string, string>(), key = (name: string) => `toy-${biome}-${name}`, want = (name: string) => images.set(key(name), `${biome}/${name}.webp`);
  if (game === 'tug') want('tug');
  else {
    want('board');
    for (let k = 0; k < JOIN_STEPS; k++) {
      want(`join-${k}`);
      for (const id of cast) want(`${id === near ? 'near' : 'far'}-${id}-${k}`);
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
    if (game === 'tug' && missing(`toy-${id}-grip`)) picture(scene, `toy-${id}-grip`, `${id}-grip.webp`, { frameWidth: VIEWS.tug.w, frameHeight: VIEWS.tug.h });
  }
  if (game === 'conquest') {
    for (const name of Object.keys(PROPS)) if (missing(`toy-${name}`)) picture(scene, `toy-${name}`, `props/${name}.webp`);
    const boxes = key('land'), land = () => { const sizes = scene.cache.json.get(boxes) as number[][]; for (const [i, id] of lands) { const k = key(`land-${i}-${id}`), [, , frameWidth, frameHeight] = sizes[i]; if (missing(k)) picture(scene, k, `${biome}/land-${i}-${id}.webp`, { frameWidth, frameHeight }); } };
    // The size of each patch's frames is only known once the list of boxes has loaded.
    if (scene.cache.json.exists(boxes)) land(); else { scene.load.once(`filecomplete-json-${boxes}`, land); scene.load.json(boxes, url(`${biome}/land.json`)); }
    if (!scene.cache.json.exists(key('join'))) scene.load.json(key('join'), url(`${biome}/join.json`));
    if (!scene.cache.binary.exists(key('song'))) scene.load.binary(key('song'), url(`${biome}/intro.ogg`));
    if (!scene.cache.video.exists(key('intro'))) scene.load.video(key('intro'), url(`${biome}/intro.webm`), true);
  }
  sharpen(scene);
  const note = label(scene, 960, 540, T.loading, 50).setAlpha(0);
  scene.tweens.add({ targets: note, alpha: 1, duration: 200, delay: 250 });
  scene.load.once('complete', () => { note.destroy(); for (const id of cast) for (const v of views) animate(scene, id, v); });
  // With nothing to fetch, 'complete' never comes.
  if (!scene.load.list.size) { note.destroy(); }
}

function animate(scene: Phaser.Scene, id: string, view: View): void {
  const key = sheet(id, view), { poses } = VIEWS[view], n = LOOP;
  poses.forEach((pose, row) => {
    if (!scene.anims.exists(`${key}-${pose}`)) scene.anims.create({ key: `${key}-${pose}`, frameRate: (POSES[pose] * n) / 16, repeat: -1, frames: scene.anims.generateFrameNumbers(key, { start: row * n, end: row * n + n - 1 }) });
  });
}

/** Adds an animal standing with its feet at `feet`. A scale of 1 makes its picture about 320 pixels tall. */
export function toy(scene: Phaser.Scene, id: string, feet: number, scale: number, flip: boolean, pose: Pose): Phaser.GameObjects.Sprite {
  const { cell, feet: down } = VIEWS.front, size = (scale * 320) / cell;
  const s = scene.add.sprite(0, feet - down * size, `toy-${id}`).setScale(size).setFlipX(flip);
  act(s, pose);
  return s;
}

/** Where flying bits vanish, so that none fall through the ground: `y` is where it is on screen. */
export const floor = (y: number): Phaser.Types.GameObjects.Particles.DeathZoneObject => ({ type: 'onEnter', source: { contains: (_: number, at: number) => at > y } });

/** What each map's ground throws up when it is landed on, and when it is dug into. */
export const SOIL: Record<Biome['id'], { dust: number[]; dirt: number[] }> = {
  savanna: { dust: [0xfff6e6, 0xead9bd, 0xd4bd98], dirt: [0xc99560, 0xa8723f, 0x7a4c28] }, tundra: { dust: [0xffffff, 0xeaf6ff, 0xcfe6f7], dirt: [0xffffff, 0xcfe9fa, 0x8fbfe0] },
  jungle: { dust: [0xefe9cf, 0xd9cfa6, 0xb9ac7e], dirt: [0x8a6a42, 0x6b4c2c, 0x4f8a3c] }, desert: { dust: [0xffeccb, 0xf2cf98, 0xdcae74], dirt: [0xefb872, 0xd0924e, 0xa66c34] },
};
/** Dust thrown up from the ground: it billows out sideways, slows down, swells and thins away. `reach` is how far it gets, in pixels. */
export function dust(scene: Phaser.Scene, x: number, y: number, n: number, reach: number, tint: number[], depth: number): Phaser.GameObjects.Image[] {
  return Array.from({ length: n }, (_, k) => {
    const far = (k % 2 ? 1 : -1) * reach * (0.15 + 0.85 * Math.random()), size = (0.35 + 0.65 * Math.random()) * Math.min(1.1, 0.35 + reach / 260), life = 480 + Math.random() * 480;
    const puff = scene.add.image(x + far * 0.12, y, 'toy-puff').setDepth(depth).setTint(tint[k % tint.length]).setAlpha(0.8).setScale(size * 0.4).setAngle(Math.random() * 360);
    scene.tweens.add({ targets: puff, x: x + far, y: y - Math.random() * reach * 0.3, scale: size * 1.5, angle: puff.angle + far * 0.2, duration: life, ease: 'Cubic.easeOut' });
    scene.tweens.add({ targets: puff, alpha: 0, duration: life * 0.7, delay: life * 0.3, onComplete: () => puff.destroy() });
    return puff;
  });
}

/** Changes what an animal is doing. */
export function act(img: Phaser.GameObjects.Image, pose: Pose): void {
  if (!img.active) return;
  const sprite = img as Phaser.GameObjects.Sprite, key = `${img.texture.key}-${pose}`;
  if (sprite.anims.getName() === key) { sprite.anims.resume(); return; }
  // Everyone starts at a different moment, so squads never move in step.
  sprite.play({ key, startFrame: Math.floor(Math.random() * LOOP) });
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
  tile(scene, 'toy-card-used', '#69739f', '#535d8c', '#363e68');
  tile(scene, 'toy-card-back', '#ff8a5c', '#e2493c', '#9c2836');
  paint(scene, 'toy-slot', 176, 192, (c) => {
    round(c, 4, 8, 168, 172, 36, 'rgba(20,20,52,.6)');
    c.strokeStyle = 'rgba(214,224,255,.75)'; c.lineWidth = 7; c.setLineDash([26, 16]);
    c.beginPath(); c.roundRect(10, 14, 156, 160, 32); c.stroke();
  });
  paint(scene, 'toy-marker', 192, 208, (c) => { c.strokeStyle = '#ffd21f'; c.lineWidth = 14; c.beginPath(); c.roundRect(9, 9, 174, 190, 42); c.stroke(); });
  for (const [key, on] of [['', false], ['-on', true]] as const) {
    const disc = (c: CanvasRenderingContext2D) => {
      c.fillStyle = 'rgba(14,12,34,.55)'; c.beginPath(); c.arc(64, 70, 56, 0, Math.PI * 2); c.fill();
      c.fillStyle = on ? '#ffdf98' : '#7f92d2'; c.beginPath(); c.arc(64, 64, 56, 0, Math.PI * 2); c.fill();
      c.fillStyle = on ? fade(c, 14, 114, '#ffc451', '#f47f27') : fade(c, 14, 114, '#5a6db0', '#2b376a'); c.beginPath(); c.arc(64, 64, 51, 0, Math.PI * 2); c.fill();
      c.fillStyle = c.strokeStyle = '#fff1cf';
    };
    paint(scene, `toy-gear${key}`, 128, 128, (c) => {
      disc(c); c.translate(64, 64);
      for (let k = 0; k < 8; k++) { c.rotate(Math.PI / 4); c.beginPath(); c.roundRect(-6.5, -32, 13, 16, 4); c.fill(); }
      c.beginPath(); c.arc(0, 0, 23, 0, Math.PI * 2); c.arc(0, 0, 9.5, 0, Math.PI * 2, true); c.fill();
    });
    paint(scene, `toy-help${key}`, 128, 128, (c) => { disc(c); c.font = '600 72px Fredoka'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', 64, 68); });
  }
  // Faces for the round badges, cut from the full pictures.
  const { cell, w, h } = VIEWS.front;
  for (const { id } of ANIMALS) paint(scene, `toy-face-${id}`, 256, 256, (c) => {
    const [x, y, r] = headOf(scene, id).face, reach = r * cell * (id === 'lion' ? 1.04 : 1.2);
    c.fillStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.arc(128, 128, 128, 0, Math.PI * 2); c.fill(); c.clip();
    c.drawImage(scene.textures.get(sheet(id, 'front')).getSourceImage() as CanvasImageSource, w / 2 + x * cell - reach, h / 2 + y * cell - reach, 2 * reach, 2 * reach, 6, 10, 244, 244);
  });
  paint(scene, 'toy-berry', 64, 48, (c) => {
    c.strokeStyle = '#4f9a3c'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(18, 26); c.quadraticCurveTo(24, 8, 36, 5); c.quadraticCurveTo(44, 12, 46, 26); c.stroke();
    for (const x of [18, 46]) { c.fillStyle = fade(c, 18, 46, '#ff6b86', '#c4224a'); c.beginPath(); c.arc(x, 32, 14, 0, Math.PI * 2); c.fill(); c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.arc(x - 5, 26, 4, 0, Math.PI * 2); c.fill(); }
  });
  paint(scene, 'toy-pixel', 32, 32, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(16, 16, 15, 0, Math.PI * 2); c.fill(); });
  paint(scene, 'toy-shade', 128, 128, (c) => { const g = c.createRadialGradient(64, 64, 6, 64, 64, 62); g.addColorStop(0, 'rgba(40,20,20,1)'); g.addColorStop(0.55, 'rgba(40,20,20,.62)'); g.addColorStop(1, 'rgba(40,20,20,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
  // A lit, lumpy cloud of dust, in greys to be tinted.
  paint(scene, 'toy-puff', 96, 96, (c) => {
    for (const [x, y, r] of [[34, 56, 24], [60, 58, 26], [48, 38, 26], [66, 40, 18], [30, 40, 17]]) { const g = c.createRadialGradient(x - r * 0.25, y - r * 0.35, r * 0.1, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.6, 'rgba(236,236,236,.75)'); g.addColorStop(1, 'rgba(205,205,205,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
  });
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

type Lens = (x: number, y: number, z: number) => { x: number; y: number; k: number };
/** A soft shadow on the ground, a little to the side the sun leaves dark. It shrinks and fades as whatever casts it rises. */
class Shade {
  readonly img: Phaser.GameObjects.Image;
  constructor(scene: Phaser.Scene) { this.img = scene.add.image(0, 0, 'toy-shade'); }
  place(at: Lens, x: number, y: number, ground: number, height: number, wide: number, alpha: number): void {
    const up = Math.max(0, height), p = at(x + 0.12 + up * 0.1, y + up * 0.05, ground), w = p.k * wide * (1 + up * 0.05);
    this.img.setPosition(p.x, p.y).setDisplaySize(w, w * 0.4).setAlpha(height < -0.6 ? 0 : ((0.55 * alpha) / (1 + up * 0.45)) * Math.max(0, 1 - up / 9));
  }
}

/** A thing standing, flying or rolling in a 3D scene. Works like `Toon`: change its numbers and call `place`. */
export class Prop {
  readonly img: Phaser.GameObjects.Image;
  readonly shade: Phaser.GameObjects.Image;
  x: number; y: number; hop = 0; spin = 0; give = 0; size = 1; alpha = 1;
  /** Extra width, for a spring. */
  wide = 1;
  readonly com: number; readonly half: number;
  private units: number; private ground: number; private under: Shade;
  constructor(scene: Phaser.Scene, name: keyof typeof PROPS, x: number, y: number, ground: number) {
    [this.units, this.com, this.half] = PROPS[name]; this.x = x; this.y = y; this.ground = ground;
    this.under = new Shade(scene); this.shade = this.under.img;
    // Pictures put the ground 0.4 of their width below the middle, seen from 15 degrees up. Things turn about their own middle.
    this.img = scene.add.image(0, 0, `toy-${name}`).setOrigin(0.5, 0.5 + ((0.4 * this.units - this.com) * 0.966) / this.units);
  }
  place(at: Lens): this {
    const p = at(this.x, this.y, this.ground + this.hop), s = (p.k * this.units * this.size) / this.img.width, tall = 1 + this.give;
    this.img.setPosition(p.x, p.y - this.com * 0.966 * p.k * this.size * tall).setScale(s * this.wide * (1 - this.give * 0.5), s * tall).setAngle(this.spin).setAlpha(this.alpha);
    this.under.place(at, this.x, this.y, this.ground, this.hop, this.half * 2.5 * this.size * this.wide, this.alpha);
    return this;
  }
  depth(d: number): this { this.shade.setDepth(d - 0.02); this.img.setDepth(d); return this; }
  destroy(): void { this.img.destroy(); this.shade.destroy(); }
}

/** An animal standing somewhere in a 3D scene. Move x, y and z in world units and call `place`. */
export class Toon {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly shadow: Phaser.GameObjects.Image;
  x = 0; y = 0; z = 0;
  /** Height above the ground, tilt in degrees, stretch, and size compared with the model. */
  hop = 0; spin = 0; give = 0; alpha = 1; size = 1;
  /** Its middle and half its width, which it tumbles about. */
  readonly com = 0.95; half = 0.5;
  /** How far below its spot the ground hides it, for whoever is down a hole. Null when it is out in the open. */
  sunk: number | null = null;
  /** Where it belongs when nothing is happening. */
  home = { x: 0, y: 0 };
  id: string;
  private view!: View;
  private scene: Phaser.Scene; private under: Shade;
  constructor(scene: Phaser.Scene, id: string, view: View, x: number, y: number, z: number, size: number) {
    this.scene = scene; this.id = id; this.x = x; this.y = y; this.z = z; this.size = size; this.home = { x, y };
    this.under = new Shade(scene); this.shadow = this.under.img;
    this.sprite = scene.add.sprite(0, 0, sheet(id, view));
    this.look(view); this.act('idle');
  }
  look(view: View): void {
    const { cell, feet, h } = VIEWS[view];
    this.view = view;
    // A fresh texture starts at its first picture, so the pose is taken up again, or the old one would flicker through.
    if (this.sprite.texture.key !== sheet(this.id, view)) {
      const pose = this.sprite.anims.getName().split('-').pop() as Pose | '';
      this.sprite.setTexture(sheet(this.id, view));
      if (pose) this.act(VIEWS[view].poses.includes(pose) ? pose : 'idle');
    }
    this.sprite.setOrigin(0.5, 0.5 + (feet - (this.com * cell) / 2.95) / h);
  }
  act(pose: Pose): void { act(this.sprite, pose); }
  /** Shapes it for lying on its belly, and says how far over that is. */
  prone(): number { const [tilt, high] = PRONE[this.id], a = Phaser.Math.DegToRad(tilt); this.half = (high - this.com * Math.cos(a)) / Math.sin(a); return tilt; }
  /** Runs a pose for a moment. */
  show(pose: Pose, ms: number, then: Pose): void { this.act(pose); this.scene.time.delayedCall(ms, () => { if (this.sprite.anims?.getName().endsWith(pose)) this.act(then); }); }
  /** Holds the middle of a stride, for as long as it is in the air. */
  leap(): void { this.act('run'); const { anims } = this.sprite; anims.pause(anims.currentAnim!.frames[AIRBORNE]); }
  /** Matches the running legs to the speed over the ground. */
  pace(v: number): void { this.sprite.anims.timeScale = this.sprite.anims.getName().endsWith('run') ? Math.min(FLAT_OUT, Math.max(0.35, (v / ((STRIDE[this.id] ?? LONG) * this.size)) * (16 / POSES.run))) : 1; }
  place(at: Lens): this {
    const p = at(this.x, this.y, this.z + this.hop), s = (p.k * 2.95 * this.size) / VIEWS[this.view].cell, tall = 1 + this.give;
    this.sprite.setPosition(p.x, p.y - this.com * p.k * this.size * tall).setScale(s * (1 - this.give * 0.5), s * tall).setAngle(this.spin).setAlpha(this.alpha);
    if (this.sunk === null) { if (this.sprite.isCropped) this.sprite.setCrop(); } else {
      const { w, h, cell, feet } = VIEWS[this.view];
      this.sprite.setCrop(0, 0, w, Math.min(h, Math.max(0, h / 2 + feet + ((this.hop + this.sunk) / (this.size * tall)) * (cell / 2.95))));
    }
    this.under.place(at, this.x, this.y, this.z, this.hop, 1.35 * this.size, this.sunk === null ? this.alpha : 0);
    return this;
  }
  depth(d: number): this { this.shadow.setDepth(d - 0.01); this.sprite.setDepth(d); return this; }
  destroy(): void { this.scene.tweens.killTweensOf(this); this.sprite.destroy(); this.shadow.destroy(); }
}
