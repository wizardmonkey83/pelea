// Builds the Spanish word list, meanings and letter values: public/data/words-es.txt, public/data/definitions-es.txt and src/core/letter-values-es.json.
// The formats are those of the English files. Accents are dropped from words, as in most Spanish word games, but Ñ is a letter of its own.
//
// Words come from the RLA-ES spelling dictionary and Spanish Wiktionary, meanings from Wiktionary, and tiers from how often films use each word.
// Players may use any of them. Rivals only choose words with a meaning, and never verbs with pronouns attached, such as "dímelo".
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { group, letterValues, type Meaning } from './shared.ts';
import { plain } from '../src/core/words.ts';

const DIR = '.cache/es';
const SOURCES = {
  'index.dic': 'https://raw.githubusercontent.com/wooorm/dictionaries/main/dictionaries/es/index.dic',
  'index.aff': 'https://raw.githubusercontent.com/wooorm/dictionaries/main/dictionaries/es/index.aff',
  'es_full.txt': 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/es/es_full.txt',
  // About 100 MB.
  'eswiktionary.jsonl.gz': 'https://kaikki.org/eswiktionary/raw-wiktextract-data.jsonl.gz',
};
mkdirSync(DIR, { recursive: true });
for (const [file, from] of Object.entries(SOURCES)) {
  if (existsSync(`${DIR}/${file}`)) continue;
  const res = await fetch(from);
  if (!res.ok) throw new Error(`${from} failed: ${res.status}`);
  writeFileSync(`${DIR}/${file}`, new Uint8Array(await res.arrayBuffer()));
}

const VOWEL = /[aeiouáéíóúüy]/;
const SPELLED = /^[a-záéíóúüñ]+$/, FITS = /^[a-zñ]{2,8}$/;

// ---- how common each word is ----
const uses = new Map<string, number>(), total = new Map<string, number>();
for (const line of readFileSync(`${DIR}/es_full.txt`, 'utf8').split('\n')) {
  const [word, n] = line.split(' ');
  if (!SPELLED.test(word)) continue;
  uses.set(word, Number(n)); total.set(plain(word), (total.get(plain(word)) ?? 0) + Number(n));
}

// ---- Wiktionary ----
type Sense = [gloss: string, tags: string[], formOf: string];
type Entry = [word: string, pos: string, senses: Sense[], forms: string[]];
/** Reading the whole file takes half a minute, so the useful part of it is kept. */
const SHORT = `${DIR}/short.jsonl`;
if (!existsSync(SHORT)) {
  const out: string[] = [];
  for await (const line of createInterface({ input: createReadStream(`${DIR}/eswiktionary.jsonl.gz`).pipe(createGunzip()) })) {
    const e = JSON.parse(line) as { lang_code: string; word: string; pos: string; senses?: { glosses?: string[]; tags?: string[]; form_of?: { word: string }[] }[]; forms?: { form: string }[] };
    if (e.lang_code !== 'es' || e.word.length > 13 || !SPELLED.test(e.word)) continue;
    const senses = (e.senses ?? []).map((s): Sense => [s.glosses?.at(-1) ?? '', s.tags ?? [], s.form_of?.[0]?.word ?? '']);
    out.push(JSON.stringify([e.word, e.pos, senses, (e.forms ?? []).map((f) => f.form).filter((f) => SPELLED.test(f))] satisfies Entry));
  }
  writeFileSync(SHORT, out.join('\n'));
}
const NOT_WORDS = new Set(['abbrev', 'prefix', 'suffix', 'infix', 'symbol', 'character', 'syllable', 'name', 'unknown', 'phrase', 'proverb']);
const entries = readFileSync(SHORT, 'utf8').split('\n').map((l) => JSON.parse(l) as Entry).filter((e) => !NOT_WORDS.has(e[1]));

const RUDE = /\b(vulgar|obscen\w*|despectiv\w*|sexual\w*|coito|copular|fornicar|pene|vagina|vulva|genital\w*|semen|testículos?|prostitu\w*|burdel|excrement\w*|heces|ano|nalgas|orinar?|er[oó]tic\w*|homosexual\w*|violaci[oó]n|violar|masturba\w*|orgasmo)\b/i;
/** Everyday kinds of sense. Anything else, such as a country or "outdated", means that only some people use it. */
const USUAL = new Set(['colloquial', 'figurative', 'pronominal', 'transitive', 'masculine', 'feminine', 'noun', 'adjective', 'adverb', 'plural', 'literary', 'formal', 'academic', 'euphemism', 'jocular', 'childish', 'lower case', 'vocative']);
const MAX = 84;
/** Trims a dictionary entry to one plain phrase. */
function tidy(gloss: string): string {
  let t = gloss.replace(/\s+/g, ' ').replace(/^\([^)]*\)[.:]?\s*/, '').split(/(?<=[a-záéíóúñ)»]{3})\.\s/)[0].trim().replace(/[:,;.]$/, '');
  if (t.length > MAX) t = t.replace(/\s*\([^)]*\)/g, '');
  if (t.length > MAX) {
    const cut = t.slice(0, MAX), comma = Math.max(cut.lastIndexOf(','), cut.lastIndexOf(';'));
    t = comma > 40 ? cut.slice(0, comma) : `${cut.replace(/[\s,;.]+\S*$/, '')}...`;
  }
  // Little numbers tell apart meanings of a word in Wiktionary itself.
  t = t.replaceAll('|', '/').replace(/[₀-₋]/g, '').replace(/^[.,;:\s]+/, '');
  // Meanings follow a word or a colon, so they start small, as the English ones do. Initials and names of species stay as they are.
  return /^[A-ZÁÉÍÓÚÑ][a-záéíóúüñ]*(?:[\s,;:]|$)/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
}

interface Own { text: string; usual: boolean }
/** Words with meanings of their own, and words that are a form of another. Both keep their accents. */
const own = new Map<string, Own[]>(), forms = new Map<string, { base: string; how: string }[]>();
/** Forms worked out from an ending or a list, for words that no entry explains. */
const guesses: typeof forms = new Map();
/** Words with nothing but crude meanings, and those with at least one that is not. */
const rude = new Set<string>(), decent = new Set<string>(), inWiktionary = new Set<string>();
const push = <T>(map: Map<string, T[]>, key: string, value: T) => { const list = map.get(key); if (list) list.push(value); else map.set(key, [value]); };
/** How a form relates to its base, as a code from src/core/definitions.ts. */
const relation = (gloss: string): string =>
  /participio/i.test(gloss) ? 'r' : /gerundio/i.test(gloss) ? 'g' : /persona|infinitivo|imperativo/i.test(gloss) ? 'v'
    : /femenino/i.test(gloss) ? (/plural/i.test(gloss) ? 'q' : 'f') : /plural/i.test(gloss) ? 'p' : 'v';
/** Entries that only point to another word, and what they call it. */
const POINTERS: [RegExp, string][] = [
  [/^(?:Participio|Gerundio|Forma|Infinitivo)\b.* de ([a-záéíóúüñ]+)\.?$/, ''], [/^Diminutivo (?:irregular )?de ([a-záéíóúüñ]+)\.?$/, 'd'],
  [/^(?:Grafía|Variante|Forma)\b.* de ([a-záéíóúüñ]+)\.?$/, 'a'], [/^([A-ZÁÉÍÓÚ]?[a-záéíóúüñ]+), con el (?:pronombre )?enclítico/, 'v'],
];
for (const [word, pos, senses] of entries) {
  // Units, such as "nm", have no vowels. Neither does "psst", which is a word.
  if (pos !== 'intj' && !VOWEL.test(word)) continue;
  if (FITS.test(plain(word))) inWiktionary.add(plain(word));
  let clean = false;
  senses.forEach(([gloss, tags, formOf]) => {
    if (formOf) { clean = true; if (formOf !== word) push(forms, word, { base: formOf, how: relation(gloss) }); return; }
    // A "¦" is a table of endings that was read as a meaning.
    if (!gloss || gloss.includes('¦') || tags.includes('no-gloss')) return;
    if (tags.some((t) => t === 'vulgar' || t === 'derogatory' || t === 'slur') || RUDE.test(gloss)) return;
    clean = true;
    const pointer = POINTERS.map(([like, how]) => ({ base: like.exec(gloss)?.[1].toLowerCase(), how: how || relation(gloss) })).find((x) => x.base && x.base !== word);
    if (pointer) push(forms, word, { base: pointer.base!, how: pointer.how });
    const text = tidy(gloss);
    if (text.length > 3) push(own, word, { text, usual: !pointer && tags.every((t) => USUAL.has(t)) });
  });
  if (clean) decent.add(plain(word)); else if (senses.some(([, tags]) => tags.some((t) => t === 'vulgar' || t === 'derogatory'))) rude.add(plain(word));
}
for (const [word, pos, , others] of entries) for (const f of others) {
  if (f !== word) push(guesses, f, { base: word, how: pos === 'verb' ? 'v' : /as$/.test(f) && /o$/.test(word) ? 'q' : /s$/.test(f) ? 'p' : 'f' });
}
// Everyday words that Wiktionary lists without a meaning, or not at all.
for (const line of readFileSync('scripts/spanish-extra.txt', 'utf8').trim().split('\n')) { const [word, text] = line.trim().split(/: (.*)/); own.set(word, [{ text, usual: true }]); }

// ---- the spelling dictionary, with every ending its rules allow ----
interface Rule { suffix: boolean; cut: string; add: string; more: string; when: RegExp | null }
const rules = new Map<string, Rule[]>();
for (const line of readFileSync(`${DIR}/index.aff`, 'utf8').split(/\r?\n/)) {
  const m = /^(SFX|PFX) (\S) (\S+) (\S+) (\S+)/.exec(line);
  if (!m) continue;
  const [, kind, flag, cut, ending, when] = m, [add, more = ''] = ending.split('/'), suffix = kind === 'SFX';
  push(rules, flag, { suffix, cut: cut === '0' ? '' : cut, add: add === '0' ? '' : add, more, when: when === '.' ? null : new RegExp(suffix ? `${when}$` : `^${when}`) });
}
function apply(word: string, { suffix, cut, add, when }: Rule): string | null {
  if (when && !when.test(word)) return null;
  if (suffix) return word.endsWith(cut) ? word.slice(0, word.length - cut.length) + add : null;
  return word.startsWith(cut) ? add + word.slice(cut.length) : null;
}
const spelled = new Set<string>();
const VERB = /[aeií]r$/;
/** Pronouns written on to the end of a verb: always after "-ar" or "-ando", and anywhere else if Wiktionary does not know the word. */
const PRONOUNS = /(?:me|te|se|nos|os|l[aeo]s?)$/, SURELY = /(?:[aei]r|ndo)(?:me|te|nos|os|l[aeo]s?)$/;
function grow(word: string, flags: string, root: string, deep: number): void {
  spelled.add(word);
  for (const flag of flags) for (const rule of rules.get(flag) ?? []) {
    const made = apply(word, rule);
    if (!made || made === word) continue;
    // A prefix makes a new word, whose own endings follow from it.
    const from = rule.suffix ? root : made;
    if (rule.suffix) push(guesses, made, { base: root, how: flag === 'S' ? 'p' : flag === 'G' ? (made.endsWith('s') ? 'q' : 'f') : VERB.test(root) ? 'v' : 'p' });
    grow(made, deep ? '' : rule.more + (rule.suffix ? '' : [...flags].filter((f) => rules.get(f)?.[0].suffix).join('')), from, deep + 1);
  }
}
for (const line of readFileSync(`${DIR}/index.dic`, 'utf8').split(/\r?\n/).slice(1)) {
  const [word, flags = ''] = line.split('/');
  if (SPELLED.test(word) && VOWEL.test(word)) grow(word, flags, word, 0);
}

// ---- choosing a meaning ----
/** Everything spelled alike once accents are dropped, the most used first. */
const alike = new Map<string, string[]>();
for (const w of new Set([...spelled, ...own.keys(), ...forms.keys(), ...guesses.keys()])) if (FITS.test(plain(w))) push(alike, plain(w), w);
for (const list of alike.values()) list.sort((a, b) => (uses.get(b) ?? 0) - (uses.get(a) ?? 0) || Number(own.has(b)) - Number(own.has(a)));
const best = (word: string): Own | undefined => own.get(word)?.find((s) => s.usual) ?? own.get(word)?.[0];
/** Words that are far better known as part of a verb than as the noun of the same name: "son" is from "ser" before it is a kind of music. */
const VERBS_FIRST = new Set(`he han son era ve vamos quiero van debe mira dije oye vaya venga haya cree dime pienso dan sale dale anda alegro busca llega alegra ama dejo pido toca depende oiga bebe huele mata pongo saca corta dudo busco
odia miras mato envía abra acepto suelta pare echa quita acabe manda conté pon quedo hayan habían tira cuesta recibí vale sigue debes unes sanes tones
queda regala gobierna rema saluda salva mida pincha comporta enseña borra acabo empiece`.split(/\s+/));
const count = (word: string): number => uses.get(word) ?? 0;
function meaning(word: string): Meaning | null {
  for (const w of alike.get(word)!) {
    const mine = best(w);
    // "Siento" could come from "sentir" or "sentar": the commoner verb is likelier.
    const known = (list: { base: string; how: string }[] = []) => list.filter((f) => own.has(f.base)).sort((a, b) => Number(best(b.base)!.usual) - Number(best(a.base)!.usual) || Number(a.base.endsWith('rse')) - Number(b.base.endsWith('rse')) || count(b.base) - count(a.base))[0];
    const listed = known(forms.get(w)), guessed = known(guesses.get(w));
    // Wiktionary has "brujas" from the rare verb "brujir", but not that it is the plural of "bruja".
    const plural = listed?.how === 'v' && guessed?.how === 'p' && !VERBS_FIRST.has(w) && best(guessed.base)!.usual && count(guessed.base) > 10 * count(listed.base);
    // "Doctoras" are more than one "doctora", not "doctor".
    const from = plural ? { base: guessed.base, how: /as$/.test(w) && !/a$/.test(guessed.base) ? 'q' : 'p' } : listed ?? guessed;
    // A plural or feminine means what its base does unless it is much the commoner of the two, as "gracias" is.
    const plainly = !!from && forms.has(w) && (/[fpq]/.test(from.how) ? count(from.base) > 0.3 * count(w) : from.how === 'v' && VERBS_FIRST.has(w));
    if (mine?.usual && !plainly) return { word: w, base: w, how: '', text: mine.text };
    if (from) {
      // "Amarrada" is from "amarrado", which is itself only from "amarrar".
      const further = best(from.base)!.usual ? undefined : known(forms.get(from.base)?.filter((f) => f.base !== w));
      return further ? { word: w, base: further.base, how: further.how, text: best(further.base)!.text } : { word: w, base: from.base, how: from.how, text: best(from.base)!.text };
    }
    if (mine) return { word: w, base: w, how: '', text: mine.text };
  }
  return null;
}

// ---- how familiar each word is ----
/** Crude words and slurs. The package used for English lists too few of them, and too many innocent ones. */
const CRUDE = new RegExp(`^(${[
  'cabron\\w*', 'caga\\w*', 'cagu(e|es|en|emos)', 'ching\\w*', 'cipote\\w*', 'cojon\\w*', 'cojud\\w*', 'coñ\\w*', 'culo\\w*', 'cule[ar]\\w*', 'culiao\\w*', 'encula\\w*', 'esperma\\w*', 'foll(a|as|an|ar|amos|ada|ado|adas|ados|ando|e|es|en|emos|o|on|ones)', 'furcia\\w*', 'gilipoll\\w*',
  'incest\\w*', 'jod(a|as|an|amos|e|es|en|er|ed|emos|o|io|ia|ian|ido|ida|idos|idas|iste|iendo|ete|eos|erse|ienda|iendas)', 'mamad(a|as|or|ora|ores)', 'mamon\\w*', 'mea(r|n|s|da|das|do|dos|ba|ban|ndo|dero|deros)?', 'mierd\\w*', 'ojete\\w*', 'orgasm\\w*', 'orgias?', 'ortos?', 'paj(ea|eo|er|il)\\w*', 'pedofil\\w*', 'pendej\\w*', 'penes?', 'pij[ao]s?', 'pingas?',
  'pollas?', 'pollon\\w*', 'porno\\w*', 'prostit\\w*', 'put(a|as|o|os|on|ones|ita|itas|ito|itos|ada|adas|ea|ear|ero|eros|erio|erios|illa|illas)', 'ramer\\w*', 'sodomi\\w*', 'tet(a|as|on|ona|onas|ones|uda|udas)', 'vagina\\w*', 'verg(a|as|on|ones|uita|azo)', 'viol(a|as|an|ar|e|es|en|o|ado|ada|ados|adas|ador|adora|aron|aba|ando|aste|acion)', 'zorr(a|as|on|ona)',
  'bastard\\w*', 'bollera\\w*', 'chochos?', 'enan[ao]s?', 'gabach\\w*', 'gitan\\w*', 'gring\\w*', 'judi[ao]s?', 'judiadas?', 'machorr\\w*', 'maric\\w*', 'mariqui\\w*', 'mongol\\w*', 'moros?', 'nazis?', 'negrat\\w*', 'negr(ita|itas|ito|itos)', 'pakis?', 'panchit\\w*', 'retrasad\\w*', 'subnorm\\w*', 'sudac\\w*', 'tortiller\\w*', 'travel\\w*', 'lesbian\\w*',
].join('|')})$`);
const crude = (w: string) => (rude.has(w) && !decent.has(w)) || CRUDE.test(w);
const speller = new Set([...spelled].map(plain));
/** How many of the commonest words are in tiers 1 to 7, much as in the English list. */
const SIZES = [3000, 7500, 22000, 28000, 36000, 46000, 72000];

const words = [...alike.keys()].sort(), meanings: Meaning[] = [], tiers = new Map<string, number>(), ranked: string[] = [];
for (const word of words) {
  const m = meaning(word);
  if (m) meanings.push(m);
  const attached = m?.how === 'v' && (SURELY.test(word) || (PRONOUNS.test(word) && !inWiktionary.has(word)));
  if (!m || attached || crude(word)) tiers.set(word, 9); else ranked.push(word);
}
ranked.sort((a, b) => (total.get(b) ?? 0) - (total.get(a) ?? 0));
ranked.forEach((word, i) => {
  const rank = SIZES.findIndex((n) => i < n), tier = rank < 0 ? 8 : rank + 1;
  // Films are full of names and English, so a word that only Wiktionary has may owe its place to a Bob or a Karen.
  tiers.set(word, speller.has(word) ? tier : Math.max(6, tier));
});

mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/words-es.txt', words.map((w) => `${w}${tiers.get(w)}`).join('\n'));
writeFileSync('public/data/definitions-es.txt', group(meanings));
const values = letterValues(ranked.filter((w) => tiers.get(w)! <= 5), 'abcdefghijklmnñopqrstuvwxyz');
writeFileSync('src/core/letter-values-es.json', JSON.stringify(values, null, 2) + '\n');
console.log(`${words.length} words, ${meanings.length} with a meaning`, JSON.stringify(values));
