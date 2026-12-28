// Builds public/data/words.txt from ENABLE (public domain).
// Each line is a word followed by a tier digit: 1 = everyday ... 8 = obscure, 9 = never chosen by the game.
// Tiers come from the SCOWL-based wordlist-english package. Players may use any ENABLE word.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SOURCE = 'https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt';
const CACHE = '.cache/enable1.txt';

if (!existsSync(CACHE)) {
  mkdirSync('.cache', { recursive: true });
  const res = await fetch(SOURCE);
  if (!res.ok) throw new Error(`ENABLE download failed: ${res.status}`);
  writeFileSync(CACHE, await res.text());
}

const lists: Record<string, string[]> = require('wordlist-english');
const levels = ['10', '20', '35', '40', '50', '55', '60', '70'];
const tierOf = new Map<string, number>();
levels.forEach((level, i) => {
  for (const group of ['english', 'english/american', 'english/british']) {
    for (const w of lists[`${group}/${level}`] ?? []) if (!tierOf.has(w)) tierOf.set(w, i + 1);
  }
});

const blocked = new Set<string>(require('naughty-words').en);
// Slurs and crude words that the package leaves out, and other forms of ones it has.
const RUDE = new RegExp(`^(${[
  'abos?', 'boches?', 'bohunks?', 'buckras?', 'chink(s|y|ier)?', 'chinam[ae]n', 'cholos?', 'coloreds', 'cool(y|ies?)', 'dago(e?s)?', 'dark(e?y|eys|ies?)', 'golliwogs?', 'gooks?',
  'goys?', 'gyp(s|ped|pers?|ping)?', 'haoles?', 'hebes?', 'honk(y|ies?)', 'injuns?', 'japs?', 'jew(s|ed|ing)?', 'jigaboos?', 'kaff?irs?', 'kanakas?', 'krauts?', 'mongols?', 'mulattos?', 'nazi.*',
  'niggards?', 'octoroons?', 'ofays?', 'polacks?', 'quadroons?', 'redskins?', 'sambos?', 'sheen(y|ies)', 'shegetz', 'shiksas?', 'shylock.*', 'spicks?', 'squaws?', 'welsh(ed|ers?|es|ing)?', 'wogs?', 'wops?', 'yids?',
  'catamites?', 'd[iy]key', 'dyke[ds]?', 'fagg.*', 'fagot.*', 'homos?', 'homosex', 'lesbos?', 'lez.*', 'poof(s|y|tahs?|ters?)', 'queers',
  'cretins?', 'crippl.*', 'gimp.*', 'midgets?', 'retard(s|ed|ers?)?', 'spaz.*',
  '(out)?bitch.*', 'boob(ed|ies?|ing|ish)', 'bugger.*', 'cummers?', 'dick(ed|ing)', 'dildoes?', 'fellat.*', 'fuck.*', 'jisms?', 'molest.*', 'orgies', 'piss.*', 'porn.*', 'rap(ed|ers?|ing|ists?)', 'shit(head|ted|tier|ting)',
  'slut.*', 'sodom.*', 'titt(y|ies?)', 'whor(ed?|es|edom|eson|ing|ish)',
].join('|')})$`);
const isBlocked = (w: string) =>
  blocked.has(w) || blocked.has(w.replace(/s$/, '')) || blocked.has(w.replace(/es$/, '')) || RUDE.test(w);

const words = readFileSync(CACHE, 'utf8').split(/\s+/).filter((w) => /^[a-z]{2,8}$/.test(w));
const lines = words.map((w) => `${w}${isBlocked(w) ? 9 : (tierOf.get(w) ?? 8)}`);
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/words.txt', lines.join('\n'));

// Letter values: 1 for the commonest letters up to 15 for the rarest, by how many familiar words use each.
const familiar = words.filter((w) => (tierOf.get(w) ?? 9) <= 5);
const share = (c: string) => familiar.filter((w) => w.includes(c)).length / familiar.length;
const shares = [...'abcdefghijklmnopqrstuvwxyz'].map((c) => [c, share(c)] as const);
const max = Math.max(...shares.map(([, s]) => s));
const values = Object.fromEntries(
  shares.map(([c, s]) => [c, Math.min(15, Math.max(1, Math.round(1 + 0.85 * Math.log(max / s) ** 2)))]),
);
writeFileSync('src/core/letter-values.json', JSON.stringify(values, null, 2) + '\n');
console.log(`${lines.length} words`, JSON.stringify(values));
