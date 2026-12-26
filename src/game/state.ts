import { ANIMALS, SKILLS, type Animal, type Skill } from '../core/animals.ts';
import { BIOMES, buildTerrain, type Biome, type Terrain } from '../core/map.ts';
import type { Lexicon } from '../core/words.ts';

/** Loaded once at start-up and shared by every scene. */
export const shared = {} as { lex: Lexicon };

const terrains = new Map<string, Terrain>();
export function terrainOf(biome: Biome): Terrain {
  let t = terrains.get(biome.id);
  if (!t) { t = buildTerrain(biome); terrains.set(biome.id, t); }
  return t;
}

/** `human` is 0 or 1 for a person at the controls, null for an AI. */
export interface Seat { animal: Animal; human: 0 | 1 | null; skill: Skill }
export interface MatchSetup { seats: Seat[]; biome: Biome; stop?: number }

export const animalById = (id: Animal['id']): Animal => ANIMALS.find((a) => a.id === id)!;
export const biomeById = (id: Biome['id']): Biome => BIOMES.find((b) => b.id === id)!;
export const isDuo = (seats: Seat[]): boolean => seats.filter((s) => s.human !== null).length === 2;
export const makeSeat = (animal: Animal, human: Seat['human'], skill = 0): Seat => ({ animal, human, skill: SKILLS[skill] });
