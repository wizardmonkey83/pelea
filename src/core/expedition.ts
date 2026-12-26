import type { Animal } from './animals.ts';
import type { DuelMode } from './duel.ts';
import type { Biome } from './map.ts';

export interface Stop { name: string; biome: Biome['id']; kind: 'conquest' | DuelMode; rivals: Animal['id'][]; skill: number }

/** Twelve stops across the four biomes; winning one opens the next. */
export const EXPEDITION: Stop[] = [
  { name: 'First Pounce', biome: 'savanna', kind: 'blitz', rivals: ['croc'], skill: 0 },
  { name: 'Goldgrass Rumble', biome: 'savanna', kind: 'conquest', rivals: ['croc'], skill: 0 },
  { name: 'Heat of the Moment', biome: 'savanna', kind: 'biome', rivals: ['lion'], skill: 0 },
  { name: 'Cold Shoulder', biome: 'tundra', kind: 'biome', rivals: ['penguin'], skill: 0 },
  { name: 'Ice Breakers', biome: 'tundra', kind: 'conquest', rivals: ['penguin', 'bear'], skill: 0 },
  { name: 'Slippery Rope', biome: 'tundra', kind: 'tug', rivals: ['bear'], skill: 1 },
  { name: 'Loud and Clear', biome: 'jungle', kind: 'last', rivals: ['toucan'], skill: 1 },
  { name: 'Root and Branch', biome: 'jungle', kind: 'conquest', rivals: ['toucan', 'croc'], skill: 1 },
  { name: 'Overgrown', biome: 'jungle', kind: 'biome', rivals: ['toucan'], skill: 1 },
  { name: 'Eye of the Storm', biome: 'desert', kind: 'biome', rivals: ['fennec'], skill: 2 },
  { name: 'Last Oasis', biome: 'desert', kind: 'last', rivals: ['fennec'], skill: 2 },
  { name: 'King of the Dunes', biome: 'desert', kind: 'conquest', rivals: ['fennec', 'lion', 'bear'], skill: 2 },
];
