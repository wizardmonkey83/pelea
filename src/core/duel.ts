import type { Animal, Skill } from './animals.ts';
import { chooseWord } from './ai.ts';
import type { Twist } from './map.ts';
import type { Rng } from './rng.ts';
import { canSpell, scoreWord, type Lexicon } from './words.ts';

export type DuelMode = 'blitz' | 'tug' | 'last' | 'biome';

export const BLITZ_MS = 30_000;
export const TUG_MS = 90_000;
export const TUG_RACK_MS = 20_000;
/** How far ahead you must be, in points, to pull your rival over. */
export const ROPE = 40;
export const BIOME_MS = 45_000;
export const TWIST_MS = 7000;
export const ROUNDS_TO_WIN = 2;
export const LAST_WORD_MIN = 3;
const FIRST_TURN_MS = 14_000;
const SHORTEST_TURN_MS = 5000;
const TURN_SHRINK_MS = 700;
/** Breathing space to read fresh letters at the start of a Last Word round. */
const ROUND_GRACE_MS = 2000;

export type ClaimResult = 'claimed' | 'taken' | 'invalid' | 'short' | 'wait' | 'frozen';
export type DuelEvent = 'rack' | 'twist' | 'shuffle' | 'round' | 'over';
export interface Claim { word: string; score: number; player: number }

/** A head-to-head on one shared rack, where each word belongs to whoever claims it first. */
export class Duel {
  readonly mode: DuelMode;
  readonly twist: Twist | null;
  readonly claims: Claim[] = [];
  readonly totals = [0, 0];
  readonly rounds = [0, 0];
  rack = '';
  /** Whose turn it is in Last Word. */
  active = 0;
  /** Rack position that is burning or frozen. */
  special: number | null = null;
  over = false;
  private used = new Set<string>();
  private endsAt = Infinity;
  private changeAt = Infinity;
  private lex: Lexicon;
  private rng: Rng;

  constructor(lex: Lexicon, mode: DuelMode, rng: Rng, twist: Twist | null = null) {
    this.lex = lex; this.mode = mode; this.rng = rng; this.twist = mode === 'biome' ? twist : null;
    this.deal();
    if (mode === 'last') this.active = rng() < 0.5 ? 0 : 1;
    this.moveSpecial();
  }

  start(now: number): void {
    if (this.mode === 'last') { this.endsAt = now + ROUND_GRACE_MS + FIRST_TURN_MS; return; }
    this.endsAt = now + { blitz: BLITZ_MS, tug: TUG_MS, biome: BIOME_MS }[this.mode];
    if (this.mode === 'tug') this.changeAt = now + TUG_RACK_MS;
    if (this.twist && this.twist !== 'long') this.changeAt = now + TWIST_MS;
  }

  timeLeft(now: number): number { return Math.max(0, this.endsAt - now); }

  update(now: number): DuelEvent[] {
    if (this.over) return [];
    if (this.mode === 'tug' && Math.abs(this.lead) >= ROPE) return this.finish();
    if (now >= this.endsAt) {
      if (this.mode !== 'last') return this.finish();
      // Out of time: the round goes to the other player, and the loser opens the next one.
      const loser = this.active;
      this.rounds[1 - loser]++;
      if (this.rounds[1 - loser] >= ROUNDS_TO_WIN) return this.finish();
      this.deal();
      this.endsAt = now + ROUND_GRACE_MS + FIRST_TURN_MS;
      return ['round', 'rack'];
    }
    if (now >= this.changeAt) {
      if (this.mode === 'tug') { this.changeAt = now + TUG_RACK_MS; this.deal(); return ['rack']; }
      this.changeAt = now + TWIST_MS;
      if (this.twist === 'storm') return ['shuffle'];
      this.moveSpecial();
      return ['twist'];
    }
    return [];
  }

  submit(player: number, word: string, now: number): ClaimResult {
    if (this.over || (this.mode === 'last' && player !== this.active)) return 'wait';
    if (!canSpell(word, this.rack) || !this.lex.has(word)) return 'invalid';
    if (!canSpell(word, this.letters)) return 'frozen';
    if (this.mode === 'last' && word.length < LAST_WORD_MIN) return 'short';
    if (this.used.has(word)) return 'taken';
    this.used.add(word);
    const score = this.value(word);
    this.claims.push({ word, score, player });
    this.totals[player] += score;
    if (this.mode === 'last') {
      this.active = 1 - player;
      this.endsAt = now + Math.max(SHORTEST_TURN_MS, FIRST_TURN_MS - TURN_SHRINK_MS * this.used.size);
    }
    return 'claimed';
  }

  /** What a word is worth right now, including the biome's twist. */
  value(word: string): number {
    const hot = this.twist === 'heat' && this.special !== null && word.includes(this.rack[this.special]);
    const long = this.twist === 'long' && word.length >= 5;
    return scoreWord(word) * (hot || long ? 2 : 1);
  }

  /** Points player 1 is ahead by; the rope's position in Tug-of-war. */
  get lead(): number { return this.totals[0] - this.totals[1]; }

  get winner(): number | null {
    const [a, b] = this.mode === 'last' ? this.rounds : this.totals;
    return a === b ? null : a > b ? 0 : 1;
  }

  /** Letters that can be used at the moment. */
  get letters(): string {
    return this.twist === 'freeze' ? [...this.rack].filter((_, i) => i !== this.special).join('') : this.rack;
  }

  aiWord(animal: Animal, skill: Skill): string | null {
    const left = this.lex.solve(this.letters)
      .filter((c) => !this.used.has(c.word) && c.word.length > 2)
      .map((c) => ({ ...c, score: this.value(c.word) }))
      .sort((a, b) => b.score - a.score);
    return chooseWord(left, animal, skill, this.rng)?.word ?? null;
  }

  aiPause(animal: Animal, skill: Skill): number {
    // In Last Word the easy finds run out, so each turn takes longer to answer.
    const strain = this.mode === 'last' ? 0.8 + this.used.size * 0.07 : 1;
    return skill.thinkMs * animal.pace * 0.38 * (0.7 + this.rng() * 0.6) * strain;
  }

  private finish(): DuelEvent[] { this.over = true; return ['over']; }
  private deal(): void { this.rack = this.lex.dealRack(this.rng, 40); this.used.clear(); }
  private moveSpecial(): void {
    if (this.twist !== 'heat' && this.twist !== 'freeze') return;
    const step = 1 + Math.floor(this.rng() * 7);
    this.special = this.special === null ? step : (this.special + step) % 8;
  }
}
