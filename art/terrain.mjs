// Writes a biome's territory grid for art/toy.py:  node art/terrain.mjs <biome> <out.json>
import { writeFileSync } from 'node:fs';
import { BIOMES, SAVANNA, buildTerrain } from '../src/core/map.ts';
const [id, out] = process.argv.slice(2), t = buildTerrain(BIOMES.find((b) => b.id === id));
// Battle platforms are cut from the same two savanna patches everywhere, so that squads always have room.
writeFileSync(out, JSON.stringify({ id, w: t.width, h: t.height, cells: [...t.cells], centres: t.centres, shapes: [...buildTerrain(SAVANNA).cells] }));
