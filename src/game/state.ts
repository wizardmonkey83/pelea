import type { Animal } from '../core/animals.ts';
import { buildTerrain, type Biome, type Terrain } from '../core/map.ts';
import type { Definitions } from '../core/definitions.ts';
import type { Lexicon } from '../core/words.ts';

/** The words of the language being played, ready before any match begins: see dictionary.ts. */
export const shared = {} as { lex: Lexicon; /** Missing if the meanings could not be loaded. */ defs?: Definitions };
/** A word as it is properly written, accents and all. */
export const written = (word: string): string => shared.defs?.spelling(word) ?? word;

const terrains = new Map<string, Terrain>();
export function terrainOf(biome: Biome): Terrain {
  let t = terrains.get(biome.id);
  if (!t) { t = buildTerrain(biome); terrains.set(biome.id, t); }
  return t;
}

/** `human` is 0 or 1 for a person at the controls, null for an AI. */
export interface Seat { animal: Animal; human: 0 | 1 | null }
export interface MatchSetup { seats: Seat[]; biome: Biome }

/** Each biome plays its tunes in a different key. */
const KEYS: Record<Biome['id'], number> = { savanna: 0, tundra: 3, jungle: -2, desert: -4 };
export const keyOf = (biome: Biome): number => KEYS[biome.id];

export const isDuo = (seats: Seat[]): boolean => seats.filter((s) => s.human !== null).length === 2;
export const makeSeat = (animal: Animal, human: Seat['human']): Seat => ({ animal, human });
