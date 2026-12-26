import { makeRng } from './rng.ts';

export interface PatchSeed { name: string; x: number; y: number }
export interface Biome { name: string; seed: number; patches: PatchSeed[]; water: { x: number; y: number; r: number } }
export interface Terrain {
  width: number; height: number;
  /** Per pixel: patch index, or LAND_NONE outside the map, or WATER. */
  cells: Int8Array;
  neighbours: number[][];
  centres: { x: number; y: number }[];
}
export const LAND_NONE = -1;
export const WATER = -2;
export const MAP_W = 352;
export const MAP_H = 164;

export const SAVANNA: Biome = {
  name: 'Goldgrass Savanna', seed: 71,
  water: { x: 186, y: 82, r: 19 },
  patches: [
    { name: 'Dustwing Flats', x: 52, y: 42 },
    { name: 'Thorn Hollow', x: 122, y: 32 },
    { name: 'Kopje Crown', x: 196, y: 30 },
    { name: 'Longshade', x: 284, y: 38 },
    { name: 'Emberfield', x: 58, y: 110 },
    { name: 'Reedbank', x: 132, y: 88 },
    { name: 'Mudprint Bend', x: 238, y: 88 },
    { name: 'Whistling Ridge', x: 306, y: 98 },
    { name: 'Termite Towers', x: 150, y: 136 },
    { name: 'Baobab Rest', x: 236, y: 138 },
  ],
};

/** Smooth value noise in -1..1. */
function makeNoise(seed: number, cell: number) {
  const rng = makeRng(seed);
  const cols = Math.ceil(MAP_W / cell) + 2;
  const grid = Array.from({ length: cols * (Math.ceil(MAP_H / cell) + 2) }, () => rng() * 2 - 1);
  return (x: number, y: number) => {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    const fx = x / cell - gx, fy = y / cell - gy;
    const at = (i: number, j: number) => grid[(gy + j) * cols + gx + i];
    const top = at(0, 0) * (1 - fx) + at(1, 0) * fx;
    const bottom = at(0, 1) * (1 - fx) + at(1, 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

/** Grows wobbly-edged patches around hand-placed seeds; adjacency is read back from the pixels. */
export function buildTerrain(biome: Biome): Terrain {
  const nx = makeNoise(biome.seed, 14), ny = makeNoise(biome.seed + 1, 14), edge = makeNoise(biome.seed + 2, 20);
  const cells = new Int8Array(MAP_W * MAP_H).fill(LAND_NONE);
  const count = biome.patches.length;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const ex = (x - MAP_W / 2) / (MAP_W / 2 - 6), ey = (y - MAP_H / 2) / (MAP_H / 2 - 5);
      if (ex ** 4 + ey ** 4 > 0.88 + edge(x, y) * 0.16) continue;
      const wx = x + nx(x, y) * 11, wy = y + ny(x, y) * 11;
      const { water } = biome;
      if (Math.hypot(wx - water.x, (wy - water.y) * 1.35) < water.r) { cells[y * MAP_W + x] = WATER; continue; }
      let best = 0, bestD = Infinity;
      biome.patches.forEach((p, i) => {
        const d = Math.hypot(wx - p.x, (wy - p.y) * 1.15);
        if (d < bestD) { bestD = d; best = i; }
      });
      cells[y * MAP_W + x] = best;
    }
  }

  const shared = Array.from({ length: count }, () => new Array<number>(count).fill(0));
  for (let y = 0; y < MAP_H - 1; y++) {
    for (let x = 0; x < MAP_W - 1; x++) {
      const a = cells[y * MAP_W + x];
      for (const b of [cells[y * MAP_W + x + 1], cells[(y + 1) * MAP_W + x]]) {
        if (a >= 0 && b >= 0 && a !== b) { shared[a][b]++; shared[b][a]++; }
      }
    }
  }
  return {
    width: MAP_W, height: MAP_H, cells,
    // A few touching pixels at a corner should not read as a border.
    neighbours: shared.map((row) => row.flatMap((n, i) => (n >= 10 ? [i] : []))),
    centres: biome.patches.map(({ x, y }) => ({ x, y })),
  };
}
