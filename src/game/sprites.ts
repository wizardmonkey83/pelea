import type Phaser from 'phaser';
import { ANIMALS } from '../core/animals.ts';
import { LAND_NONE, WATER, type Biome, type Terrain } from '../core/map.ts';
import { makeRng } from '../core/rng.ts';

export type Palette = Record<string, string>;
/** `lid` replaces eye whites ('w') above row `eyes` when blinking. */
export interface Art { rows: string[]; palette: Palette; lid?: string; eyes?: number }

const CROWN: Art = {
  palette: { y: '#ffc857', Y: '#fff1a8', o: '#c9822a', r: '#e0455e' },
  rows: ['y...y...y', 'yy.yyy.yy', 'yYyyYyyYy', 'yyryyyryy', 'ooooooooo'],
};
const STAR: Art = { palette: { y: '#ffc857', Y: '#fff6c8' }, rows: ['..y..', '.yYy.', 'yYYYy', '.yYy.', '..y..'] };

const LION: Art = {
  lid: '#f2b23e',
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
  lid: '#4fb870',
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

const PENGUIN: Art = {
  lid: '#e4eef7',
  palette: { k: '#23365e', K: '#3a568c', W: '#f4f8ff', w: '#ffffff', p: '#141a2e', o: '#f59b36', s: '#c9d8ea' },
  rows: [
    '.......kkkkkk.......', '.....kkKKkkkkkk.....', '....kkKkkkkkkkkk....', '....kWWWkkkkWWWk....',
    '....kWwpWkkWwpWk....', '....kWppWooWppWk....', '....kWWWooooWWWk....', '....kkWWWooWWWkk....',
    '...kkkWWWWWWWWkkk...', '..kKkWWWWWWWWWWkkk..', '..kk.WWWWWWWWWW.kk..', '..k..WWWWWWWWWs..k..',
    '.....WWWWWWWWss.....', '.....kWWWWWWssk.....', '.....kkWWWWsskk.....', '.....ooo....ooo.....',
  ],
};
const BEAR: Art = {
  lid: '#e6eff8',
  palette: { b: '#e6eff8', B: '#e9a9b4', s: '#aebfd4', w: '#ffffff', p: '#1c2438', n: '#27304a', m: '#f8fbff', r: '#d8495c', R: '#a02f48', k: '#27304a' },
  rows: [
    '..bbb........bbb....', '..bBBbbbbbbbbBBb....', '..bBbbbbbbbbbbBb....', '...bbbbbbbbbbbb.....',
    '..bbbbbbbbbbbbbb....', '..bbwpbbbbbbwpbb....', '..bbppbbbbbbppbb....', '..bbbbmnnnnmbbbb....',
    '..bbbmmmnnmmmbbb....', '...bbmmkkkkmmbb.....', '...rrrrrrrrrrrr.....', '..bbRRRRRRRrrRbbbb..',
    '..bbbbbbbbbrrbbbbbb.', '..bbbbbbbbbrRbbbbbb.', '..bbbb.bbbb.bbbbbs..', '..sss..ssss..ssss...',
  ],
};
const TOUCAN: Art = {
  lid: '#ffd84f', eyes: 5,
  palette: { k: '#2b2342', K: '#4b3a75', y: '#ffd84f', w: '#ffffff', p: '#1a1428', o: '#ff8b2e', O: '#d95a2a', t: '#2f9fb0', r: '#d8405f', f: '#7a6aa8' },
  rows: [
    '......kkkkk.........', '.....kkkkkkk........', '....kkkkyyyyyooooo..', '....kkkyywpyyoooooo.',
    '....kkyyyppyyooooott', '....kkyyyyyyyOOOOOtt', '....kkyyyyyyOOOOO.t.', '....kkkyyyyyy.......',
    '...kkkkkyyykk.......', '..kkKKkkkkkkk.......', '..kKKKKkkkkkk.......', '.kkkKKKKkkkkk.......',
    '.kkkkKKKkkkk........', 'kkk..kkkrrr.........', 'kk....rrrr..........', '......ff.ff.........',
  ],
};
const FENNEC: Art = {
  lid: '#f4c987', eyes: 9,
  palette: { f: '#f4c987', i: '#e78f8f', c: '#fff3dc', w: '#ffffff', p: '#2b1b26', n: '#3a2230', s: '#cf9a5c', t: '#6b3f35' },
  rows: [
    '.ff............ff...', '.fif..........fif...', '.fiif........fiif...', '.fiiif......fiiif...',
    '..fiiff.ff.ffiif....', '...fffffffffffff....', '...ffffffffffff.....', '...ffwpffffwpff.....',
    '...ffppffffppff.....', '...ccfffnnfffcc.....', '....cccncccncc......', '.....ccccccc....tt..',
    '.....fffcccfff.tft..', '.....ffcccfffffff...', '.....ff.ffff.ffs....', '.....cc..cc..cc.....',
  ],
};
const CAST = { lion: LION, croc: CROC, penguin: PENGUIN, bear: BEAR, toucan: TOUCAN, fennec: FENNEC };

const PINE: Art = {
  palette: { a: '#3f7068', b: '#f7fbff', c: '#2d524f', t: '#5b4038' },
  rows: ['.....b.....', '....bab....', '....aac....', '...bbaac...', '..baaaacc..', '...baaac...', '..bbaaacc..', '.baaaaaacc.', '.....t.....', '.....t.....'],
};
const ICE: Art = {
  palette: { a: '#8ccbe6', b: '#dcf5ff', c: '#5a9cc4' },
  rows: ['...bb....', '..bbaa...', '..baaac..', '.bbaaac.b', '.baaaccba', 'baaaccbac'],
};
const DRIFT: Art = { palette: { a: '#ffffff', b: '#bccfe2' }, rows: ['...aaaa....', '.aaaaaaaa..', 'aaaaaaaaaab', '.bbbbbbbbb.'] };
const PALM: Art = {
  palette: { a: '#2f8f4e', b: '#58bb5d', c: '#1f6641', t: '#6b4630' },
  rows: ['..bb...bbb...', '.baabbbaaab..', 'baaaaabaaaab.', 'ac.caatac.cab', 'c..catacc..c.', '.....t.......', '.....tt......', '......t......', '......t......', '.....ttt.....'],
};
const FERN: Art = { palette: { a: '#57b35a', b: '#2c7a47' }, rows: ['a...a...a', '.a.aaa.a.', 'aaabababa', '.babbbab.', '..bbbbb..'] };
const BLOOM: Art = { palette: { a: '#ff7fa8', b: '#ffd84f', c: '#2c7a47' }, rows: ['.aa.aa.', 'aaabaaa', '.abbba.', 'aaabaaa', '.aacaa.', '..ccc..'] };
const CACTUS: Art = {
  palette: { a: '#4c9a5b', b: '#79c06b', c: '#2f6e4a', p: '#ff7fa8' },
  rows: ['...pp....', '...bac...', 'ba.bac...', 'ba.bac.ba', 'bacbac.ba', '.aabacbac', '...bacaa.', '...bac...', '...bac...', '...bac...'],
};
const BONES: Art = { palette: { a: '#fff6e2', b: '#c9ae8c' }, rows: ['.a.a.a.aa.', 'a.a.a.aaaa', 'aaaaaaabaa', 'b.b.b.baab'] };
const SPIRE: Art = { palette: { a: '#c0603a', b: '#e38b52', c: '#8a3f30' }, rows: ['...ba...', '..bbac..', '..baac..', '...ac...', '..baac..', '.bbaaac.', 'bbaaaacc'] };

export interface Look { ground: [number, number, number]; cliff: [string, string, string]; seam: string; shore: string; water: string; ripple: string; scenery: Art[] }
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

export function draw(ctx: CanvasRenderingContext2D, art: Art, ox: number, oy: number, shut = false): void {
  art.rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '.') return;
    // Blinking swaps the eye whites for fur and keeps the lower lid.
    const eye = shut && c === 'w' && y < (art.eyes ?? 7);
    ctx.fillStyle = eye && art.lid ? art.lid : art.palette[c];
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
  for (const { id } of ANIMALS) { addArt(scene, id, CAST[id]); addArt(scene, `${id}-shut`, CAST[id], true); }
  addArt(scene, 'berry', BERRY); addArt(scene, 'crown', CROWN); addArt(scene, 'star', STAR);
  addArt(scene, 'pixel', { palette: { w: '#ffffff' }, rows: ['wwww', 'wwww', 'wwww', 'wwww'] });
  addCard(scene, 'card', '#fff1cf', '#ffffff', '#c79a5b');
  addCard(scene, 'card-used', '#6b5560', '#7d6672', '#4a3a48');
  addCard(scene, 'card-back', '#b04a56', '#d06a6a', '#6f2a42');
  addCard(scene, 'slot', '#3b2d42', '#4d3c55', '#2a2032');
}

export const LOOKS: Record<Biome['id'], Look> = {
  savanna: { ground: [226, 182, 96], cliff: ['#8a4a30', '#6e3829', '#5a2d28'], seam: '#7d4f33', shore: '#c9955a', water: '#3f97ad', ripple: '#8fd3d6', scenery: [ACACIA, ACACIA, ROCK, MOUND] },
  tundra: { ground: [226, 236, 244], cliff: ['#8fb4d0', '#6f94b8', '#58799f'], seam: '#6f8bab', shore: '#ffffff', water: '#6fb9dc', ripple: '#c8ecf8', scenery: [PINE, PINE, ICE, DRIFT] },
  jungle: { ground: [128, 176, 92], cliff: ['#5d4a34', '#4a3a2e', '#3a2f2a'], seam: '#3d6340', shore: '#b59a62', water: '#2f8a86', ripple: '#7fd0b4', scenery: [PALM, PALM, FERN, BLOOM] },
  desert: { ground: [238, 176, 112], cliff: ['#b3563c', '#94432f', '#7a3630'], seam: '#a3593c', shore: '#7fae5a', water: '#35a7b8', ripple: '#a6e6e0', scenery: [CACTUS, CACTUS, BONES, SPIRE] },
};
const RIM = [[-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0], [0, -2], [0, 2]];

const mix = (a: number[], k: number) => `rgb(${a.map((v) => Math.min(255, Math.round(v * k))).join(',')})`;

/** Paints a biome at one canvas pixel per map cell, plus a tintable mask and outline for each patch. */
export function makeTerrain(scene: Phaser.Scene, biome: Biome, t: Terrain): void {
  const look = LOOKS[biome.id];
  if (scene.textures.exists(`terrain-${biome.id}`)) return;
  const { width: w, height: h, cells } = t;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? LAND_NONE : cells[y * w + x]);
  const rng = makeRng(biome.seed + 333);
  const cliff = 6;
  const base = scene.textures.createCanvas(`terrain-${biome.id}`, w, h + cliff)!;
  const c = base.context;
  for (let y = 0; y < h + cliff; y++) {
    for (let x = 0; x < w; x++) {
      const cell = at(x, y), r = rng();
      if (cell === LAND_NONE) {
        // Earthen cliff under the southern edge.
        for (let d = 1; d <= cliff; d++) {
          if (at(x, y - d) !== LAND_NONE) { c.fillStyle = look.cliff[d < 3 ? 0 : r < 0.2 ? 1 : 2]; c.fillRect(x, y, 1, 1); break; }
        }
        continue;
      }
      if (cell === WATER) {
        const shore = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y - 2), at(x, y + 1)].some((n) => n !== WATER);
        c.fillStyle = shore ? look.shore : (y % 5 === 0 && r < 0.4) ? look.ripple : look.water;
      } else {
        const blade = r < 0.05 ? 0.8 : r < 0.1 ? 1.1 : 1;
        c.fillStyle = mix(look.ground, blade * (0.97 + 0.03 * ((x + y) % 2)));
      }
      c.fillRect(x, y, 1, 1);
    }
  }
  // Dark seams between patches.
  c.fillStyle = look.seam;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = at(x, y);
      if (a >= 0 && [at(x + 1, y), at(x, y + 1)].some((b) => b >= 0 && b !== a)) c.fillRect(x, y, 1, 1);
    }
  }
  base.refresh();

  // Scenery sits above the ownership tint, away from patch centres and seams.
  const scenery = scene.textures.createCanvas(`scenery-${biome.id}`, w, h)!;
  const placed: { x: number; y: number }[] = [];
  for (let tries = 0; tries < 3000 && placed.length < 26; tries++) {
    const x = Math.floor(rng() * (w - 16)), y = Math.floor(rng() * (h - 10));
    const art = look.scenery[Math.floor(rng() * look.scenery.length)];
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

  // Several matches may use different maps, so masks are keyed by biome too.
  const sheets = t.centres.map((_, id) => {
    const mask = scene.textures.createCanvas(`patch-${biome.id}-${id}`, w, h)!;
    const line = scene.textures.createCanvas(`edge-${biome.id}-${id}`, w, h)!;
    mask.context.fillStyle = line.context.fillStyle = '#fff';
    return { mask, line };
  });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const id = at(x, y);
      if (id < 0) continue;
      sheets[id].mask.context.fillRect(x, y, 1, 1);
      if (RIM.some(([dx, dy]) => at(x + dx, y + dy) !== id)) sheets[id].line.context.fillRect(x, y, 1, 1);
    }
  }
  sheets.forEach(({ mask, line }) => { mask.refresh(); line.refresh(); });
}
