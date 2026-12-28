import type { Definitions } from '../core/definitions.ts';
import { canSpell, type Lexicon } from '../core/words.ts';
import { T } from './text.ts';

export interface Played { who: string; /** Their animal's colour. */ colour: number; word: string }
/** The letters a duel was fought over and, if a person took part, what each side played. Two players have letters of their own, in the same order. */
export interface Duel { racks: string[]; played?: Played[] }
/** One entry on the banner. A side that found nothing has no word. */
export interface Item { tag: string; colour?: number; word: string; points: number; meaning: string }

const usesAll = (word: string, rack: string): boolean => word.length === rack.length && canSpell(word, rack);

/** What the banner says after a duel: what each side played, then the word that used every letter, unless somebody found it. */
export function recap({ racks, played = [] }: Duel, lex: Lexicon, defs?: Definitions): Item[] {
  const meaning = (word: string) => defs?.meaning(word) ?? '';
  const item = (tag: string, word: string, colour?: number): Item => ({ tag, colour, word: defs?.spelling(word) ?? word, points: lex.score(word), meaning: meaning(word) });
  const found = (rack: string) => played.some((p) => usesAll(p.word, rack));
  const words = [...new Set(played.map((p) => p.word))].map((word) => {
    // A word both sides played is only explained once.
    const by = played.filter((p) => p.word === word), who = T.both(by.map((p) => p.who));
    return item(racks.some((r) => usesAll(word, r)) ? T.withAnagram(who) : who, word, by.length > 1 ? undefined : by[0].colour);
  });
  const anagrams = racks.flatMap((rack, i) => {
    if (found(rack)) return [];
    // The most familiar with a known meaning, if there are several.
    const [full] = lex.solve(rack).filter((c) => c.word.length === rack.length).sort((a, b) => Number(!meaning(a.word)) - Number(!meaning(b.word)) || a.tier - b.tier);
    return full ? [item(!played.length ? '' : racks.length > 1 ? T.anagramOf(played[i].who) : T.anagram, full.word)] : [];
  });
  return [...words, ...anagrams];
}
