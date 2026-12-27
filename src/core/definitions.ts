import type { Candidate, Lexicon } from './words.ts';

/** Words up to this tier are familiar enough to be worth showing. */
const SHOW_TIER = 5;

/** Whether one word is just a longer form of the other, as "pillaged" is of "pillage". */
const akin = (a: string, b: string): boolean => Math.min(a.length, b.length) > 3 && (a.startsWith(b) || b.startsWith(a));

export interface Entry extends Candidate { meaning: string }

/** One short meaning for each familiar word. The file is built by scripts/build-definitions.ts. */
export class Definitions {
  private entries = new Map<string, { base: string; meaning: string }>();
  constructor(data: string) {
    for (const line of data.split('\n')) {
      const [word, base, meaning] = line.split('|');
      if (meaning) this.entries.set(word, { base: base || word, meaning });
    }
  }
  meaning(word: string): string | null { return this.entries.get(word)?.meaning ?? null; }

  /** The best familiar words in some letters: any that use them all come first, then by score. Skips variants such as "beards" after "beard". */
  best(lex: Lexicon, letters: string, count: number): Entry[] {
    const shown = new Set<string>(), found: Entry[] = [];
    const all = (c: Candidate) => Number(c.word.length === letters.length);
    for (const c of lex.solve(letters).filter((w) => w.tier <= SHOW_TIER).sort((a, b) => all(b) - all(a) || b.score - a.score || a.tier - b.tier)) {
      const entry = this.entries.get(c.word);
      if (!entry || shown.has(entry.base) || found.some((f) => akin(f.word, c.word))) continue;
      shown.add(entry.base); found.push({ ...c, meaning: entry.meaning });
      if (found.length === count) break;
    }
    return found;
  }
}
