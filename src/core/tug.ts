import type { Animal } from './animals.ts';
import { chooseWord, huntMs } from './ai.ts';
import type { Rng } from './rng.ts';
import { RACK_SIZE, canSpell, scoreWord, type Lexicon } from './words.ts';

export const TUG_MS = 90_000;
export const TUG_RACK_MS = 20_000;
/** How far ahead you must be, in points, to pull your rival over. */
export const ROPE = 40;

/** A rival's pace here, as a share of the time it would take over the same word in battle. */
const PULL = 0.48;

export type ClaimResult = 'claimed' | 'taken' | 'invalid' | 'over';
export type TugEvent = 'rack' | 'over';
export interface Claim { word: string; score: number; player: number }

/** A word that uses every letter counts double. */
export const isAnagram = (word: string): boolean => word.length === RACK_SIZE;
export const tugScore = (word: string): number => scoreWord(word) * (isAnagram(word) ? 2 : 1);

/** Tug-of-war on one shared rack, where each word belongs to whoever claims it first. */
export class Tug {
  readonly claims: Claim[] = [];
  readonly totals = [0, 0];
  rack = '';
  over = false;
  private used = new Set<string>();
  /** How many claims came before these letters. */
  private dealtAt = 0;
  private endsAt = Infinity;
  private changeAt = Infinity;
  private lex: Lexicon;
  private rng: Rng;

  constructor(lex: Lexicon, rng: Rng) { this.lex = lex; this.rng = rng; this.deal(); }

  start(now: number): void { this.endsAt = now + TUG_MS; this.changeAt = now + TUG_RACK_MS; }

  /** Words a player has claimed from the letters on show. */
  taken(player: number): Claim[] { return this.claims.slice(this.dealtAt).filter((c) => c.player === player); }
  /** How long until fresh letters. */
  rackLeft(now: number): number { return Math.max(0, Math.min(this.changeAt, this.endsAt) - now); }
  timeLeft(now: number): number { return Math.max(0, this.endsAt - now); }

  update(now: number): TugEvent[] {
    if (this.over) return [];
    if (Math.abs(this.lead) >= ROPE || now >= this.endsAt) { this.over = true; return ['over']; }
    if (now < this.changeAt) return [];
    this.changeAt = now + TUG_RACK_MS; this.deal();
    return ['rack'];
  }

  submit(player: number, word: string): ClaimResult {
    if (this.over) return 'over';
    if (!canSpell(word, this.rack) || !this.lex.has(word)) return 'invalid';
    if (this.used.has(word)) return 'taken';
    this.used.add(word);
    const score = tugScore(word);
    this.claims.push({ word, score, player });
    this.totals[player] += score;
    return 'claimed';
  }

  /** Points player 1 is ahead by, which is also where the rope is. */
  get lead(): number { return this.totals[0] - this.totals[1]; }
  get winner(): number | null { return this.lead === 0 ? null : this.lead > 0 ? 0 : 1; }

  aiWord(animal: Animal): string | null {
    const left = this.lex.solve(this.rack).filter((c) => !this.used.has(c.word) && c.word.length > 2);
    return chooseWord(left, animal, this.rng)?.word ?? null;
  }
  /** How long a rival takes to play a word. */
  aiPause(animal: Animal, word: string | null): number { return PULL * huntMs(animal, word?.length ?? 3, this.rng); }

  private deal(): void { this.rack = this.lex.dealRack(this.rng, 40); this.used.clear(); this.dealtAt = this.claims.length; }
}
