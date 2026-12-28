import { makeRng } from './rng.ts';

export interface PatchSeed { name: string; x: number; y: number }
export interface Biome {
  id: 'savanna' | 'tundra' | 'jungle' | 'desert'; name: string;
  seed: number; patches: PatchSeed[]; water: { x: number; y: number; r: number };
}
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

// Every biome has 12 patches, so two, three or four players can share it evenly.
export const SAVANNA: Biome = {
  id: 'savanna', name: 'Goldgrass Savanna',
  seed: 71, water: { x: 186, y: 84, r: 17 },
  patches: [
    { name: 'Dustwing Flats', x: 44, y: 46 },
    { name: 'Thorn Hollow', x: 108, y: 32 },
    { name: 'Kopje Crown', x: 178, y: 29 },
    { name: 'Longshade', x: 246, y: 32 },
    { name: 'Sunset Ledge', x: 310, y: 52 },
    { name: 'Emberfield', x: 50, y: 102 },
    { name: 'Reedbank', x: 122, y: 82 },
    { name: 'Mudprint Bend', x: 246, y: 84 },
    { name: 'Whistling Ridge', x: 308, y: 108 },
    { name: 'Termite Towers', x: 108, y: 136 },
    { name: 'Hyena Steps', x: 178, y: 134 },
    { name: 'Baobab Rest', x: 246, y: 136 },
  ],
};

export const TUNDRA: Biome = {
  id: 'tundra', name: 'Hushwind Tundra',
  seed: 212, water: { x: 132, y: 80, r: 17 },
  patches: [
    { name: 'Palefall', x: 50, y: 40 },
    { name: 'Icicle Row', x: 122, y: 30 },
    { name: 'Drift Harbour', x: 196, y: 32 },
    { name: 'Snowblind Pass', x: 264, y: 32 },
    { name: 'Cold Lantern', x: 314, y: 70 },
    { name: 'Huddle Rock', x: 56, y: 96 },
    { name: 'Mitten Bay', x: 194, y: 82 },
    { name: 'Bluecrack', x: 256, y: 86 },
    { name: 'Sleet Shelf', x: 62, y: 138 },
    { name: 'Slippery Quay', x: 130, y: 132 },
    { name: 'Aurora Steps', x: 206, y: 136 },
    { name: 'Whitewhisker', x: 284, y: 132 },
  ],
};

export const JUNGLE: Biome = {
  id: 'jungle', name: 'Tanglewild Jungle',
  seed: 355, water: { x: 226, y: 78, r: 17 },
  patches: [
    { name: 'Mosswater', x: 46, y: 52 },
    { name: 'Vine Gate', x: 106, y: 30 },
    { name: 'Parrot Loft', x: 172, y: 32 },
    { name: 'Steamroot', x: 242, y: 28 },
    { name: 'Orchid Drop', x: 308, y: 42 },
    { name: 'Humming Dell', x: 94, y: 86 },
    { name: 'Fern Maze', x: 162, y: 84 },
    { name: 'Beetle Court', x: 290, y: 92 },
    { name: 'Puddle Trail', x: 56, y: 130 },
    { name: 'Canopy Fall', x: 126, y: 138 },
    { name: 'Drumwood', x: 198, y: 134 },
    { name: 'Firefly Bank', x: 270, y: 138 },
  ],
};

export const DESERT: Biome = {
  id: 'desert', name: 'Emberdune Desert',
  seed: 498, water: { x: 172, y: 78, r: 15 },
  patches: [
    { name: 'Scorpion Gap', x: 48, y: 38 },
    { name: 'Mirage Flat', x: 118, y: 34 },
    { name: 'Old Caravan', x: 188, y: 30 },
    { name: 'Saltpan', x: 254, y: 40 },
    { name: 'Red Needle', x: 314, y: 48 },
    { name: 'Cactus Yard', x: 44, y: 92 },
    { name: 'Dry Well', x: 108, y: 86 },
    { name: 'Lizard Slab', x: 236, y: 88 },
    { name: 'Glass Dunes', x: 306, y: 104 },
    { name: 'Bone Orchard', x: 84, y: 136 },
    { name: 'Echo Arch', x: 160, y: 132 },
    { name: 'Nightcool', x: 240, y: 138 },
  ],
};

export const BIOMES: Biome[] = [SAVANNA, TUNDRA, JUNGLE, DESERT];

/** Smooth value noise in -1..1. */
function makeNoise(seed: number, cell: number) {
  const rng = makeRng(seed);
  const cols = Math.ceil(MAP_W / cell) + 2;
  const grid = Array.from({ length: cols * (Math.ceil(MAP_H / cell) + 2) }, () => rng() * 2 - 1);
  return (x: number, y: number) => {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    // Eased, so that slopes do not kink from one square to the next.
    const ease = (t: number) => t * t * (3 - 2 * t), fx = ease(x / cell - gx), fy = ease(y / cell - gy);
    const at = (i: number, j: number) => grid[(gy + j) * cols + gx + i];
    const top = at(0, 0) * (1 - fx) + at(1, 0) * fx;
    const bottom = at(0, 1) * (1 - fx) + at(1, 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

/** How much taller than wide the distance between patches counts, which makes them wider than they are tall. */
const SQUASH = 1.15;
/** How far borders stray from straight lines, and over what distance. */
const BEND = 7, BEND_CELL = 60;

/**
 * Grows patches around hand-placed seeds; adjacency is read back from the pixels. Borders bend only gently: were two patches
 * to interlock, each would stand in front of the other somewhere, and no drawing order could be right once they rise.
 */
export function buildTerrain(biome: Biome): Terrain {
  const nx = makeNoise(biome.seed, BEND_CELL), ny = makeNoise(biome.seed + 1, BEND_CELL), edge = makeNoise(biome.seed + 2, 32);
  const cells = new Int8Array(MAP_W * MAP_H).fill(LAND_NONE);
  const count = biome.patches.length;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const ex = (x - MAP_W / 2) / (MAP_W / 2 - 6), ey = (y - MAP_H / 2) / (MAP_H / 2 - 5);
      if (ex ** 4 + ey ** 4 > 0.88 + edge(x, y) * 0.16) continue;
      const wx = x + nx(x, y) * BEND, wy = y + ny(x, y) * BEND;
      const { water } = biome;
      if (Math.hypot(wx - water.x, (wy - water.y) * 1.35) < water.r) { cells[y * MAP_W + x] = WATER; continue; }
      let best = 0, bestD = Infinity;
      biome.patches.forEach((p, i) => {
        const d = Math.hypot(wx - p.x, (wy - p.y) * SQUASH);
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

/** The map's cell directly below the camera in art/toy.py. */
const EYE = { x: MAP_W / 2, y: MAP_H / 2 + 295 };
/** Each patch's place in the drawing order: whatever can hide another patch comes after it. */
export function drawOrder({ patches }: Biome): number[] {
  const far = patches.map(({ x, y }) => Math.hypot(x - EYE.x, (y - EYE.y) * SQUASH));
  return far.map((d) => far.filter((e) => e > d).length);
}
