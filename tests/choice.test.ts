import { beforeEach, describe, expect, it } from 'vitest';
import { ANIMALS } from '../src/core/animals.ts';
import { choice, settle, slots, step } from '../src/game/choice.ts';

describe('setting up a match', () => {
  beforeEach(() => { Object.assign(choice, { game: 'conquest', duo: false, animal: 1, second: 5, rivals: [0, null, null] }); });

  it('offers three rivals in conquest, one in tug-of-war, and none to two players', () => {
    const names = () => slots().map((s) => s.name);
    expect(names()).toEqual(['You', 'Rival 1', 'Rival 2', 'Rival 3']);
    choice.game = 'tug'; expect(names()).toEqual(['You', 'Rival']);
    choice.duo = true; expect(names()).toEqual(['Player 1', 'Player 2']);
  });
  it('never gives two the same animal, and lets only spare rivals be nobody', () => {
    const all = slots(), seen = [new Set<number | null>(), new Set<number | null>(), new Set<number | null>(), new Set<number | null>()];
    for (let i = 0; i < 400; i++) {
      step(all, i % 4, i % 7 < 4 ? 1 : -1);
      const now = all.map((s) => s.get()), here = now.filter((a) => a !== null);
      expect(new Set(here).size).toBe(here.length);
      now.forEach((a, k) => seen[k].add(a));
    }
    expect(seen.map((s) => s.has(null))).toEqual([false, false, true, true]);
    expect(seen[0].size).toBe(ANIMALS.length);
  });
  it('moves the later one on when a change of game leaves two alike', () => {
    choice.second = choice.animal; choice.duo = true;
    const all = slots(); settle(all);
    expect(choice.animal).toBe(1);
    expect(choice.second).not.toBe(1);
  });
});
