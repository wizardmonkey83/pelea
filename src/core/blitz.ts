import type { Animal, Skill } from './animals.ts';
import { chooseWord } from './ai.ts';
import type { Rng } from './rng.ts';
import { canSpell, scoreWord, type Lexicon } from './words.ts';

export const BLITZ_MS = 30_000;

export type ClaimResult = 'claimed' | 'taken' | 'invalid';
export interface Claim { word: string; score: number; player: number }

/** Both players share one rack, and each word belongs to whoever claims it first. */
export class Blitz {
  readonly claims: Claim[] = [];
  readonly totals = [0, 0];
  readonly rack: string;
  private lex: Lexicon;

  constructor(lex: Lexicon, rack: string) { this.lex = lex; this.rack = rack; }

  submit(player: number, word: string): ClaimResult {
    if (!canSpell(word, this.rack) || !this.lex.has(word)) return 'invalid';
    if (this.claims.some((c) => c.word === word)) return 'taken';
    const score = scoreWord(word);
    this.claims.push({ word, score, player });
    this.totals[player] += score;
    return 'claimed';
  }

  get leader(): number | null {
    const [a, b] = this.totals;
    return a === b ? null : a > b ? 0 : 1;
  }

  aiWord(animal: Animal, skill: Skill, rng: Rng): string | null {
    const taken = new Set(this.claims.map((c) => c.word));
    const left = this.lex.solve(this.rack).filter((c) => !taken.has(c.word) && c.word.length > 2);
    return chooseWord(left, animal, skill, rng)?.word ?? null;
  }
}

export const blitzPause = (animal: Animal, skill: Skill, rng: Rng): number =>
  skill.thinkMs * animal.pace * 0.38 * (0.7 + rng() * 0.6);
