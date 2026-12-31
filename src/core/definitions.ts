import { plain } from './words.ts';

export type Language = 'en' | 'es';

/** How a word relates to its base, by the codes in the definitions files. */
const RELATIONS: Record<Language, Record<string, string>> = {
  en: {
    p: 'plural of %', v: 'form of %', m: 'more %', s: 'most %', y: 'in a % way', n: 'being %', l: 'without %', k: 'like %', b: 'possible to %', e: 'a person or thing that can %', u: 'not %', r: 'to % again',
  },
  es: { p: 'plural de %', f: 'femenino de %', q: 'femenino plural de %', v: 'forma de %', r: 'participio de %', g: 'gerundio de %', d: 'diminutivo de %', a: 'variante de %' },
};

interface Entry { /** With its accents. */ spelled: string; how: string; base: string; text: string }

/** One short meaning for each word. The files are built by scripts/build-definitions.ts and scripts/build-spanish.ts, and scripts/shared.ts describes them. */
export class Definitions {
  private entries = new Map<string, Entry>();
  private relations: Record<string, string>;
  constructor(data: string, language: Language = 'en') {
    this.relations = RELATIONS[language];
    this.add(data.split('\n'));
  }
  /** Takes in more of a file, so that a long one can be read a little at a time. */
  add(lines: string[]): void {
    for (const rawLine of lines) {
      const [text, base, words = ''] = rawLine.replace(/\r$/, '').split('|');
      for (const entry of words.split(' ')) {
        const [spelled, how = ''] = entry.split('/');
        if (spelled) this.entries.set(plain(spelled), { spelled, how, base, text });
      }
    }
  }
  /** What a word means, or an empty string if that is not known. */
  meaning(word: string): string {
    const e = this.entries.get(word);
    return e ? (e.how ? `${this.relations[e.how].replace('%', e.base)}: ` : '') + e.text : '';
  }
  /** A word as it is properly written: tiles have no accents. */
  spelling(word: string): string { return this.entries.get(word)?.spelled ?? word; }
}
