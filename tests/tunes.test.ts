import { describe, expect, it } from 'vitest';
import { TUNES, midi, triad } from '../src/game/tunes.ts';

describe.each(Object.entries(TUNES))('tune: %s', (_name, tune) => {
  it('has eight full bars of real notes, each with a chord', () => {
    expect(tune.chords).toHaveLength(tune.lead.length);
    for (const bar of tune.lead) {
      const notes = bar.split(' ');
      expect(notes, bar).toHaveLength(8);
      for (const n of notes) if (n !== '.' && n !== '-') expect(midi(n), `${n} in ${bar}`).toBeGreaterThan(50);
    }
    for (const c of tune.chords) expect(triad(c).every(Number.isFinite), c).toBe(true);
  });
});
