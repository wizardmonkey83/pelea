import type { Animal, Skill } from '../core/animals.ts';
import type { Terrain } from '../core/map.ts';
import type { Lexicon } from '../core/words.ts';

/** Loaded once at start-up and shared by every scene. */
export const shared = {} as { lex: Lexicon; terrain: Terrain };
export interface MatchSetup { human: Animal; rival: Animal; skill: Skill }
