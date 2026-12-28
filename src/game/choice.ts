import { ANIMALS } from '../core/animals.ts';
import { T } from './text.ts';

/** Everything picked on the way to a match, kept so that the next one starts from the same choices. Animals and maps are numbered as in their lists. */
export const choice = {
  game: 'conquest' as 'conquest' | 'tug', duo: false, biome: 0,
  /** Player 1's animal and player 2's. */
  animal: 1, second: 5,
  /** The computer's animals. Only the first has to be there. */
  rivals: [0, null, null] as [number, number | null, number | null],
};

/** One animal's place on the setup screen. `player` is 0 or 1 for a person, or null for the computer. */
export interface Slot { name: string; player: 0 | 1 | null; optional: boolean; get: () => number | null; set: (animal: number | null) => void }

/** Who takes part in the match being set up. */
export function slots(): Slot[] {
  const first: Slot = { name: choice.duo ? T.player(1) : T.you, player: 0, optional: false, get: () => choice.animal, set: (a) => { choice.animal = a!; } };
  if (choice.duo) return [first, { name: T.player(2), player: 1, optional: false, get: () => choice.second, set: (a) => { choice.second = a!; } }];
  const rivals = choice.game === 'tug' ? [0] : [0, 1, 2];
  return [first, ...rivals.map((i): Slot => ({ name: rivals.length > 1 ? T.rivalNumber(i + 1) : T.rival, player: null, optional: i > 0, get: () => choice.rivals[i], set: (a) => { choice.rivals[i] = a; } }))];
}

/** Steps a place on to the next animal nobody else has. An optional rival can also be nobody, which comes before the first animal. */
export function step(all: Slot[], at: number, by: 1 | -1): void {
  const slot = all[at], taken = all.flatMap((s, i) => (i === at ? [] : [s.get()])), size = ANIMALS.length + 1;
  let n = (slot.get() ?? -1) + 1;
  do n = (n + by + size) % size; while (n === 0 ? !slot.optional : taken.includes(n - 1));
  slot.set(n ? n - 1 : null);
}

/** Two can end up with one animal when the game or the number of players changes. Whoever comes later moves on. */
export function settle(all: Slot[]): void {
  all.forEach((s, i) => { const a = s.get(); if (a !== null && all.slice(0, i).some((o) => o.get() === a)) step(all, i, 1); });
}
