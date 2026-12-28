// Writes a biome's territory grid for art/toy.py:  node art/terrain.mjs <biome> <out.json>
import { writeFileSync } from 'node:fs';
import { BIOMES, buildTerrain, drawOrder } from '../src/core/map.ts';
const [id, out] = process.argv.slice(2), biome = BIOMES.find((b) => b.id === id), t = buildTerrain(biome);
writeFileSync(out, JSON.stringify({ id, w: t.width, h: t.height, cells: [...t.cells], centres: t.centres, order: drawOrder(biome) }));
