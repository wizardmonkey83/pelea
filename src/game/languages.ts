import type { Language } from '../core/definitions.ts';

/**
 * Every language the game can be played in, in the order the pop-up lists them: its own name for itself, and a letter to stand for it.
 * To add one, add its code to `Language`. The type checker then asks for its wording (text.ts), files (dictionary.ts) and word relations (definitions.ts).
 * Letters such as Ł, Č and Ğ also need the font's latin-ext files, imported in main.ts beside the latin ones.
 */
export const LANGUAGES: { id: Language; name: string; letter: string }[] = [{ id: 'en', name: 'English', letter: 'E' }, { id: 'es', name: 'Español', letter: 'Ñ' }];

/** The language with this code, or the first one if there is none. */
export const languageOf = (id: unknown): (typeof LANGUAGES)[number] => LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0];
