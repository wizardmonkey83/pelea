import { Definitions, type Language } from '../core/definitions.ts';
import { Lexicon } from '../core/words.ts';
import spanish from '../core/letter-values-es.json' with { type: 'json' };
import { options } from './save.ts';
import { shared } from './state.ts';

/** What each language is played with. English has the letter values that `Lexicon` starts with. */
const FILES: Record<Language, { words: string; meanings: string; values?: Record<string, number> }> = {
  en: { words: 'words.txt', meanings: 'definitions.txt' }, es: { words: 'words-es.txt', meanings: 'definitions-es.txt', values: spanish },
};
/** Spanish takes about a second to take in, so it is done a few milliseconds at a time and the screen never freezes. */
const SLICE_MS = 7, BITE = 400;

interface Book { lex: Lexicon; defs?: Definitions }
/** Kept once loaded, so that changing back and forth costs nothing. */
const books = new Map<Language, Promise<Book>>();

async function lines(file: string): Promise<string[]> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${file}`);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  return (await res.text()).split('\n');
}
/** Lets the page draw. Unlike a timer, this is not slowed down while the window is hidden. */
const breathe = (): Promise<void> => new Promise((then) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); then(); }; port2.postMessage(0); });
async function fill<T extends { add(lines: string[]): void }>(into: T, from: Promise<string[]>): Promise<T> {
  const all = await from;
  for (let i = 0; i < all.length;) {
    for (const until = performance.now() + SLICE_MS; i < all.length && performance.now() < until; i += BITE) into.add(all.slice(i, i + BITE));
    await breathe();
  }
  return into;
}
async function load(language: Language): Promise<Book> {
  const { words, meanings, values } = FILES[language];
  // Meanings are a nicety: without them the game still plays.
  const told = fill(new Definitions('', language), lines(meanings)).catch((err: unknown) => { console.error(err); return undefined; });
  const lex = await fill(new Lexicon('', values), lines(words));
  return { lex, defs: await told };
}

/** Gets the words of the language being played ready. Can be tried again if it fails. */
export async function openDictionary(): Promise<void> {
  const { language } = options();
  let book = books.get(language);
  if (!book) { book = load(language); books.set(language, book); book.catch(() => books.delete(language)); }
  const { lex, defs } = await book;
  if (options().language === language) Object.assign(shared, { lex, defs });
}
