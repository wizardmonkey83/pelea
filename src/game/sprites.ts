import type Phaser from 'phaser';
import { LAND_NONE, WATER, type Terrain } from '../core/map.ts';
import { makeRng } from '../core/rng.ts';

type Palette = Record<string, string>;
interface Art { rows: string[]; palette: Palette }

const LION: Art = {
  palette: {
    m: '#7a2f22', M: '#b04a26', y: '#f2b23e', Y: '#ffe0a0', s: '#cf8a2a', w: '#fff8e8', k: '#2a1a22', n: '#5a2230', t: '#7a2f22',
  },
  rows: [
    '....m.mm.mm.m.......',
    '..mmMmMMmMMmMmm.....',
    '.mMyyMMMMMMMyyMm....',
    '.mMysyyyyyyysyMm....',
    'mMMyyyyyyyyyyyMMm...',
    'mMyywkyyyyywkyyMm...',
    'mMyykkyyyyykkyyMm...',
    'mMMyyyYnnnYyyyMMm...',
    '.mMyyYYYnYYYyyMm..tt',
    '.mMMyYYkkkYYyMMm..tt',
    '..mmMMYYYYYMMmm...s.',
    '...mmMMMMMMMmmyy..s.',
    '....yyMMMMMyyyyyys..',
    '....yyyYYYyyyyyyy...',
    '....yyyYYYyyy.yyy...',
    '....sss...sss.sss...',
  ],
};

const CROC: Art = {
  palette: {
    g: '#4fb870', G: '#2f8054', d: '#1f5a45', l: '#c9e39a', w: '#fffbe0', k: '#16252b', r: '#d9596a',
  },
  rows: [
    '....................',
    '..........ggg.......',
    '.........gwkgg......',
    '.........gkkggg.....',
    '...d.d..ggggggggggg.',
    '..dGdGdgggggggggggGg',
    '..GgGgGggggggggggggg',
    '.dGgggggggwgwgwgwgw.',
    '.GggggggggrrrrrrrrG.',
    'dGgggggggggwgwgwgw..',
    'GgggggglllggggggggG.',
    'GgggggllllggG.......',
    'dGgggglllllgg.......',
    '.dGggglllllgG.......',
    '...ggG...ggG........',
    '...GGG...GGG........',
  ],
};

const ACACIA: Art = {
  palette: { a: '#6f8a3a', A: '#4d6b34', b: '#8fa648', t: '#5b3b2a' },
  rows: [
    '....bbbbbbb....', '..bbaaaaaaabb..', '.baaaaaaaaaaab.', 'AaaaAAaaaAAaaaA', '.AAA.tAAAt.AAA.',
    '......t.t......', '......ttt......', '.......t.......', '.......t.......', '......ttt......',
  ],
};
const ROCK: Art = {
  palette: { a: '#a08a78', b: '#c2ab92', c: '#6e5a55' },
  rows: ['...bb....', '..baab...', '.baaaabb.', 'baaacaaac', 'caaccaacc', '.ccccccc.'],
};
const MOUND: Art = {
  palette: { a: '#a4572f', b: '#c87843', c: '#74381f' },
  rows: ['...b...', '..bab..', '..bac..', '.bbaac.', '.baaac.', 'bbaaacc', 'baacaac'],
};
const BERRY: Art = {
  palette: { r: '#d8405f', R: '#97264a', w: '#ffc2c8', g: '#5e9440' },
  rows: ['...gg...', '..g.g...', '.rr..rr.', 'rwrrrwrr', 'rrrRrrrR', '.rR..rR.'],
};

function draw(ctx: CanvasRenderingContext2D, art: Art, ox: number, oy: number, shut = false): void {
  art.rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '.') return;
    // Blinking swaps the eye whites for fur and keeps the lower lid.
    const eye = shut && c === 'w' && y < 7;
    ctx.fillStyle = eye ? (art.palette.y ?? art.palette.g) : art.palette[c];
    ctx.fillRect(ox + x, oy + y, 1, 1);
  }));
}

function addArt(scene: Phaser.Scene, key: string, art: Art, shut = false): void {
  const tex = scene.textures.createCanvas(key, Math.max(...art.rows.map((r) => r.length)), art.rows.length)!;
  draw(tex.context, art, 0, 0, shut);
  tex.refresh();
}

function addCard(scene: Phaser.Scene, key: string, face: string, light: string, shade: string): void {
  const tex = scene.textures.createCanvas(key, 22, 24)!;
  const c = tex.context;
  c.fillStyle = shade; c.fillRect(1, 1, 20, 23); c.fillRect(0, 2, 22, 21);
  c.fillStyle = face; c.fillRect(1, 0, 20, 21); c.fillRect(0, 1, 22, 19);
  c.fillStyle = light; c.fillRect(1, 0, 20, 1); c.fillRect(0, 1, 1, 18);
  tex.refresh();
}

export function makeSprites(scene: Phaser.Scene): void {
  addArt(scene, 'lion', LION); addArt(scene, 'lion-shut', LION, true);
  addArt(scene, 'croc', CROC); addArt(scene, 'croc-shut', CROC, true);
  addArt(scene, 'berry', BERRY);
  addCard(scene, 'card', '#fff1cf', '#ffffff', '#c79a5b');
  addCard(scene, 'card-used', '#6b5560', '#7d6672', '#4a3a48');
  addCard(scene, 'card-back', '#b04a56', '#d06a6a', '#6f2a42');
  addCard(scene, 'slot', '#3b2d42', '#4d3c55', '#2a2032');
}

const mix = (a: number[], k: number) => `rgb(${a.map((v) => Math.round(v * k)).join(',')})`;

/** Paints the savanna at one canvas pixel per map cell, plus a tintable mask and outline for each patch. */
export function makeTerrain(scene: Phaser.Scene, t: Terrain): void {
  const { width: w, height: h, cells } = t;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? LAND_NONE : cells[y * w + x]);
  const rng = makeRng(404);
  const cliff = 6;
  const base = scene.textures.createCanvas('terrain', w, h + cliff)!;
  const c = base.context;
  for (let y = 0; y < h + cliff; y++) {
    for (let x = 0; x < w; x++) {
      const cell = at(x, y), r = rng();
      if (cell === LAND_NONE) {
        // Earthen cliff under the southern edge.
        for (let d = 1; d <= cliff; d++) {
          if (at(x, y - d) !== LAND_NONE) { c.fillStyle = d < 3 ? '#8a4a30' : r < 0.2 ? '#6e3829' : '#5a2d28'; c.fillRect(x, y, 1, 1); break; }
        }
        continue;
      }
      if (cell === WATER) {
        const shore = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y - 2), at(x, y + 1)].some((n) => n !== WATER);
        c.fillStyle = shore ? '#c9955a' : (y % 5 === 0 && r < 0.4) ? '#8fd3d6' : '#3f97ad';
      } else {
        const blade = r < 0.05 ? 0.8 : r < 0.1 ? 1.1 : 1;
        c.fillStyle = mix([226, 182, 96], blade * (0.97 + 0.03 * ((x + y) % 2)));
      }
      c.fillRect(x, y, 1, 1);
    }
  }
  // Dark seams between patches.
  c.fillStyle = '#7d4f33';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = at(x, y);
      if (a >= 0 && [at(x + 1, y), at(x, y + 1)].some((b) => b >= 0 && b !== a)) c.fillRect(x, y, 1, 1);
    }
  }
  base.refresh();

  // Scenery sits above the ownership tint, away from patch centres and seams.
  const scenery = scene.textures.createCanvas('scenery', w, h)!;
  const placed: { x: number; y: number }[] = [];
  for (let tries = 0; tries < 3000 && placed.length < 26; tries++) {
    const x = Math.floor(rng() * (w - 16)), y = Math.floor(rng() * (h - 10));
    const art = [ACACIA, ACACIA, ROCK, MOUND][Math.floor(rng() * 4)];
    const id = at(x, y);
    if (id < 0) continue;
    const inside = [[14, 0], [0, 9], [14, 9], [7, 11]].every(([dx, dy]) => at(x + dx, y + dy) === id);
    const cx = x + 7, cy = y + 5;
    if (!inside || t.centres.some((p) => Math.abs(p.x - cx) < 34 && Math.abs(p.y - cy) < 19)) continue;
    if (placed.some((p) => Math.hypot(p.x - cx, p.y - cy) < 17)) continue;
    placed.push({ x: cx, y: cy });
    draw(scenery.context, art, x, y);
  }
  scenery.refresh();

  t.centres.forEach((_, id) => {
    const mask = scene.textures.createCanvas(`patch-${id}`, w, h)!;
    const line = scene.textures.createCanvas(`edge-${id}`, w, h)!;
    mask.context.fillStyle = line.context.fillStyle = '#fff';
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (at(x, y) !== id) continue;
        mask.context.fillRect(x, y, 1, 1);
        const rim = [[-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0], [0, -2], [0, 2]].some(([dx, dy]) => at(x + dx, y + dy) !== id);
        if (rim) line.context.fillRect(x, y, 1, 1);
      }
    }
    mask.refresh(); line.refresh();
  });
}
