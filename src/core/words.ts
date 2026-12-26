import { pick, shuffle, type Rng } from './rng.ts';
import values from './letter-values.json' with { type: 'json' };

export const LETTER_VALUES = values as Record<string, number>;
export const RACK_SIZE = 8;

/** Words up to this tier are familiar enough to base a rack on. */
const RACK_TIER = 4;
export const NEVER_CHOSEN = 9;

export interface Candidate { word: string; score: number; tier: number }

export const scoreWord = (word: string): number =>
  [...word].reduce((sum, c) => sum + (LETTER_VALUES[c] ?? 0), 0);

const keyOf = (letters: Iterable<string>): string => [...letters].sort().join('');

export class Lexicon {
  private tiers = new Map<string, number>();
  private byKey = new Map<string, Candidate[]>();
  private rackWords: string[] = [];

  constructor(data: string) {
    for (const line of data.split('\n')) {
      const word = line.slice(0, -1);
      const tier = Number(line.slice(-1));
      if (word.length < 2) continue;
      this.tiers.set(word, tier);
      const key = keyOf(word);
      const entry = { word, score: scoreWord(word), tier };
      const group = this.byKey.get(key);
      if (group) group.push(entry);
      else this.byKey.set(key, [entry]);
      if (word.length === RACK_SIZE && tier <= RACK_TIER) this.rackWords.push(word);
    }
  }

  get size(): number { return this.tiers.size; }
  has(word: string): boolean { return this.tiers.has(word); }

  /** Every word the letters can spell, best score first. */
  solve(letters: string, maxLength = letters.length): Candidate[] {
    const sorted = [...letters].sort();
    const seen = new Set<string>();
    const found: Candidate[] = [];
    for (let mask = 1; mask < 1 << sorted.length; mask++) {
      let key = '';
      for (let i = 0; i < sorted.length; i++) if (mask & (1 << i)) key += sorted[i];
      if (key.length < 2 || key.length > maxLength || seen.has(key)) continue;
      seen.add(key);
      const group = this.byKey.get(key);
      if (group) found.push(...group);
    }
    return found.sort((a, b) => b.score - a.score || a.tier - b.tier || (a.word < b.word ? -1 : 1));
  }

  /** Eight letters that always spell at least one familiar word, never dealt in solved order. */
  dealRack(rng: Rng, minWords = 0): string {
    for (;;) {
      const word = pick(this.rackWords, rng);
      const rack = shuffle([...word], rng).join('');
      if (this.has(rack)) continue;
      if (minWords && this.solve(word).filter((c) => c.tier <= 5).length < minWords) continue;
      return rack;
    }
  }
}

export function canSpell(word: string, letters: string): boolean {
  const pool = [...letters];
  return [...word].every((c) => {
    const i = pool.indexOf(c);
    if (i < 0) return false;
    pool.splice(i, 1);
    return true;
  });
}
