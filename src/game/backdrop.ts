import type Phaser from 'phaser';
import type { Biome } from '../core/map.ts';
import { makeRng } from '../core/rng.ts';
import { LOOKS, draw } from './sprites.ts';
import { C, H, W } from './theme.ts';

const SCALE = 5;
const BW = W / SCALE;
const BH = H / SCALE;
/** Rows where the land begins and where the darker foreground takes over. */
const HORIZON = 76;
const FRONT = 125;

interface Mood { sky: string[]; far: string; mid: string; ground: string[]; front: string[]; cloud: string }
const MOODS: Record<Biome['id'], Mood> = {
  savanna: { sky: ['#5b6fb5', '#9a7fb8', '#e8927c', '#f8b765', '#ffdf8e'], far: '#b5687a', mid: '#a8653f', ground: ['#e5b557', '#d9a548', '#f0c66c'], front: ['#6b3f2c', '#5d3527', '#7b4b31'], cloud: '#ffd9b0' },
  tundra: { sky: ['#1f2a5c', '#2f4683', '#4a72ad', '#7fabd2', '#c3e0ee'], far: '#7f9fc6', mid: '#a9c5de', ground: ['#a9c6e0', '#98b8d6', '#c3d9ec'], front: ['#36527d', '#2e476f', '#43638f'], cloud: '#dcebf7' },
  jungle: { sky: ['#2f8f96', '#4fb0a0', '#86cba0', '#bfe3a4', '#e9f3b8'], far: '#5aa583', mid: '#2f7f58', ground: ['#7fbf5a', '#70b04f', '#93cf68'], front: ['#234f3c', '#1d4434', '#2c6047'], cloud: '#f1f9dc' },
  desert: { sky: ['#3d8fc4', '#66b1d2', '#a3d2d2', '#f0dcb0', '#fbc48c'], far: '#d98a68', mid: '#c4623f', ground: ['#f2bd76', '#e8ae66', '#f9ce8c'], front: ['#7c3c34', '#6d332f', '#8e483b'], cloud: '#fff2dc' },
};

function paint(scene: Phaser.Scene, biome: Biome, key: string): void {
  const tex = scene.textures.createCanvas(key, BW, BH)!;
  const c = tex.context, mood = MOODS[biome.id], rng = makeRng(biome.seed + 9000);
  const dot = (x: number, y: number, colour: string, w = 1, h = 1) => { c.fillStyle = colour; c.fillRect(Math.round(x), Math.round(y), w, h); };

  // Sky: flat bands with a dithered seam between each pair.
  const band = HORIZON / mood.sky.length;
  for (let y = 0; y < HORIZON; y++) {
    const i = Math.min(mood.sky.length - 1, Math.floor(y / band)), into = y - i * band;
    dot(0, y, mood.sky[i], BW);
    if (i + 1 < mood.sky.length && into > band - 4) for (let x = (y % 2) * 2; x < BW; x += into > band - 2 ? 2 : 4) dot(x, y, mood.sky[i + 1]);
  }
  const disc = (cx: number, cy: number, r: number, colour: string) => {
    for (let y = -r; y <= r; y++) { const half = Math.floor(Math.sqrt(r * r - y * y)); dot(cx - half, cy + y, colour, half * 2 + 1); }
  };
  if (biome.id === 'savanna') { disc(192, 66, 27, '#ffcf6e'); disc(192, 66, 22, '#ffe9a8'); }
  if (biome.id === 'desert') { disc(316, 28, 13, '#ffe7a6'); disc(316, 28, 10, '#fffbe2'); }
  if (biome.id === 'tundra') {
    for (let i = 0; i < 70; i++) dot(rng() * BW, rng() * 34, rng() < 0.3 ? '#ffffff' : '#9db6de');
    for (const [base, colour, phase] of [[22, '#58d6a8', 0], [30, '#7f8ff0', 1.7]] as const) {
      for (let x = 0; x < BW; x += 2) {
        const y = base + Math.sin(x / 31 + phase) * 7 + Math.sin(x / 13) * 2, tall = 8 + Math.sin(x / 9 + phase) * 4;
        c.globalAlpha = 0.45; dot(x, y, colour, 2, tall); c.globalAlpha = 0.2; dot(x, y - 6, colour, 2, 6); c.globalAlpha = 1;
      }
    }
  }

  // Two ranges of hills; flat-topped mesas in the desert.
  const range = (colour: string, base: number, height: number, stretch: number, seed: number) => {
    for (let x = 0; x < BW; x++) {
      let lift = (Math.sin(x / stretch + seed) + Math.sin(x / (stretch * 0.43) + seed * 2) * 0.5 + 1.5) / 3;
      if (biome.id === 'desert') lift = lift > 0.62 ? 1 : lift > 0.5 ? 0.6 : 0.2;
      if (biome.id === 'tundra') lift = Math.abs(((x / stretch + seed) % 2) - 1) * 0.8 + lift * 0.2;
      const top = Math.round(base - lift * height);
      dot(x, top, colour, 1, HORIZON - top + 1);
      if (biome.id === 'tundra' && lift > 0.55) dot(x, top, '#f4faff', 1, Math.round((lift - 0.5) * 14));
    }
  };
  range(mood.far, HORIZON, 30, 34, 1.3);
  range(mood.mid, HORIZON, 14, 21, 4.1);
  if (biome.id === 'jungle') {
    // Tall trunks behind the clearing and leaves hanging into frame.
    for (let i = 0; i < 13; i++) { const x = i * 31 + rng() * 14; dot(x, 0, '#3c7a5a', 5 + rng() * 4, HORIZON); dot(x, 0, '#4d8f68', 2, HORIZON); }
    for (let x = 0; x < BW; x++) { const y = 7 + Math.sin(x / 7) * 3 + Math.sin(x / 19) * 5; dot(x, 0, '#1f5b43', 1, y); dot(x, y - 3, '#2f7f58', 1, 3); }
  }

  // Sunlit ground, with a wavy edge into the shaded foreground.
  for (let y = HORIZON; y < BH; y++) {
    for (let x = 0; x < BW; x++) {
      const near = y > FRONT + Math.sin(x / 17) * 2 + Math.sin(x / 5) * 1.2, set = near ? mood.front : mood.ground, r = rng();
      dot(x, y, r < 0.05 ? set[1] : r < 0.09 ? set[2] : set[0]);
    }
  }
  for (let i = 0; i < 16; i++) dot(rng() * BW, HORIZON + 4 + rng() * 38, mood.ground[1], 14 + rng() * 26, 1);

  // Scenery: small along the horizon, large at the edges to frame the fight.
  const { scenery } = LOOKS[biome.id];
  const plant = (i: number, x: number, foot: number, size: number) => {
    const art = scenery[i % scenery.length], wide = Math.max(...art.rows.map((r) => r.length)) * size;
    c.globalAlpha = 0.22; dot(x + size, foot - 1, '#2a1a22', wide - size * 2, size + 1); c.globalAlpha = 1;
    c.save(); c.translate(Math.round(x), foot - art.rows.length * size); c.scale(size, size); draw(c, art, 0, 0); c.restore();
  };
  for (let i = 0; i < 15; i++) plant(Math.floor(rng() * 4), i * 26 + rng() * 10, HORIZON + 1 + Math.floor(rng() * 4), 1);
  plant(0, -14, 100, 4); plant(1, BW - 44, 102, 4);
  plant(2, 178, 93, 2); plant(3, 200, 91, 2);
  tex.refresh();
}

/** Adds the biome's landscape with drifting clouds, shaded below so letters stay easy to read. */
export function addBackdrop(scene: Phaser.Scene, biome: Biome): void {
  const key = `backdrop-${biome.id}`;
  if (!scene.textures.exists(key)) paint(scene, biome, key);
  scene.add.image(0, 0, key).setOrigin(0).setScale(SCALE);
  for (let i = 0; i < 3; i++) {
    const cloud = scene.add.container(200 + i * 680, 236 + (i % 2) * 50), colour = Number(`0x${MOODS[biome.id].cloud.slice(1)}`);
    for (const [x, y, w] of [[0, 0, 170], [25, -15, 100], [45, -30, 45]]) cloud.add(scene.add.rectangle(x, y, w, 15, colour, 0.75).setOrigin(0));
    scene.tweens.add({ targets: cloud, x: cloud.x + 130, duration: 24_000 + i * 6000, yoyo: true, repeat: -1 });
  }
  scene.add.rectangle(0, 625, W, H - 625, C.night, 0.3).setOrigin(0);
}
