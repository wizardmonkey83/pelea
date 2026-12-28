// Builds public/data/definitions.txt: one short meaning for each word, from WordNet 3.1 and, for the likes of "with", scripts/english-extra.txt.
// The format is described in scripts/shared.ts. The base is what "beards" shares with "beard".
// WordNet counts how often each sense turns up in real text, so the commonest one is used. Failing that,
// a sense the word is the main name for beats one where it is only a synonym: a pipeline is a pipe before it is gossip.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { group, type Meaning } from './shared.ts';

const dict = join(dirname(createRequire(import.meta.url).resolve('wordnet-db/package.json')), 'dict');
const read = (file: string) => readFileSync(join(dict, file), 'utf8').split('\n').filter((l) => l && !l.startsWith(' '));

type Pos = 'noun' | 'verb' | 'adj' | 'adv';
const POS: Pos[] = ['noun', 'verb', 'adj', 'adv'];
/** Word types as WordNet numbers them; 5 is a kind of adjective. */
const TYPE: Record<string, Pos> = { 1: 'noun', 2: 'verb', 3: 'adj', 4: 'adv', 5: 'adj' };
const RUDE = /\b(slang|obscene|vulgar|offensive|disparag\w*|derogat\w*|slur|sexual\w*|genital\w*|penis|vagina|prostitut\w*|excre\w+|feces|faeces|ethnic|racial|intercourse|coitus|semen|erotic|anal|rape|raped|brothel|sex upon|sexual relations|anus|buttocks)\b/i;
const MAX = 84;

/** Synset address -> its meaning and the lower-case words in it. Names such as "Paris" are left out. */
const synsets = new Map<string, { gloss: string; words: Set<string>; first: string }>();
for (const pos of POS) {
  for (const line of read(`data.${pos}`)) {
    const [head, gloss] = line.split(' | '), f = head.split(' '), n = parseInt(f[3], 16);
    const words = new Set(Array.from({ length: n }, (_, i) => f[4 + 2 * i].replace(/\(.*\)$/, '')).filter((w) => /^[a-z]+$/.test(w)));
    if (words.size) synsets.set(`${pos}${f[0]}`, { gloss: gloss.trim(), words, first: f[4].replace(/\(.*\)$/, '') });
  }
}

/** Trims a dictionary entry to one plain phrase. */
function tidy(gloss: string): string {
  let t = gloss.split(/;?\s*"/)[0].split(';')[0].trim().replace(/[:,;.]$/, '');
  const bare = t.replace(/^\([^)]*\)\s*/, '');
  if (bare.length > 8) t = bare;
  if (t.length > MAX) t = t.replace(/\s*\([^)]*\)/g, '');
  if (t.length > MAX) t = `${t.slice(0, MAX).replace(/[\s,]+\S*$/, '')}...`;
  return t.replaceAll('|', '/').replaceAll('`', "'");
}

/** `main` is whether the word is the usual name for this meaning, rather than one of its synonyms. */
interface Sense { main: boolean; count: number; order: number; pos: Pos; text: string }
const senses = new Map<string, Sense[]>();
for (const line of read('index.sense')) {
  const [key, offset, order, count] = line.trim().split(' '), [lemma, rest] = key.split('%'), pos = TYPE[rest[0]];
  const s = synsets.get(`${pos}${offset}`);
  if (!s?.words.has(lemma) || RUDE.test(s.gloss)) continue;
  const text = tidy(s.gloss);
  if (text.length < 4) continue;
  const list = senses.get(lemma) ?? [];
  list.push({ main: s.first === lemma, count: Number(count), order: Number(order), pos, text });
  senses.set(lemma, list);
}
const best = (lemma: string, pos?: Pos): Sense | undefined =>
  senses.get(lemma)?.filter((s) => !pos || s.pos === pos).sort((a, b) => b.count - a.count || (a.count ? 0 : Number(b.main) - Number(a.main)) || a.order - b.order || POS.indexOf(a.pos) - POS.indexOf(b.pos))[0];

// "base: forms", for the everyday words that do not follow the rules.
const VERBS = `arise: arose arisen, awake: awoke awoken, bear: bore borne, beat: beaten, become: became, begin: began begun, bend: bent, bind: bound, bite: bit bitten, bleed: bled, blow: blew blown,
break: broke broken, breed: bred, bring: brought, build: built, burn: burnt, buy: bought, catch: caught, choose: chose chosen, cling: clung, come: came, creep: crept, deal: dealt, dig: dug, do: did done does, draw: drew drawn,
dream: dreamt, drink: drank drunk, drive: drove driven, eat: ate eaten, fall: fell fallen, feed: fed, feel: felt, fight: fought, find: found, flee: fled, fling: flung, fly: flew flown flies, forget: forgot, forgive: forgave, freeze: froze frozen,
get: got gotten, give: gave given, go: went gone goes, grind: ground, grow: grew grown, hang: hung, have: had has having, hear: heard, hide: hid hidden, hold: held, keep: kept, kneel: knelt, know: knew known, lay: laid, lead: led, lean: leant, leap: leapt,
learn: learnt, leave: left, lend: lent, lie: lain lying, light: lit, lose: lost, make: made, mean: meant, meet: met, mistake: mistook, mow: mown, pay: paid, prove: proven, ride: rode ridden, ring: rang rung, rise: rose risen, run: ran, say: said, see: saw seen, seek: sought,
sell: sold, send: sent, sew: sewn, shake: shook shaken, shine: shone, shoot: shot, show: shown, shrink: shrank shrunk, sing: sang sung, sink: sank sunk, sit: sat, sleep: slept, slide: slid, sling: slung, smell: smelt, sow: sown, speak: spoke spoken, speed: sped, spell: spelt,
spend: spent, spill: spilt, spin: spun, spit: spat, spring: sprang sprung, stand: stood, steal: stole stolen, stick: stuck, sting: stung, stink: stank stunk, strike: struck, string: strung, swear: swore sworn, sweep: swept, swell: swollen,
swim: swam swum, swing: swung, take: took taken, teach: taught, tear: tore torn, tell: told, think: thought, throw: threw thrown, tie: tying, wake: woke woken, wear: wore worn, weave: wove woven, weep: wept, win: won, wind: wound, wring: wrung, write: wrote written, die: dying, be: was were been, beseech: besought, bestride: bestrode, bid: bade bidden, forsake: forsook forsaken, hie: hying, mimic: mimicked, partake: partook partaken, relay: relaid, rend: rent, rive: riven, shoe: shod,
slink: slunk, smite: smote smitten, strew: strewn, stride: strode stridden, strive: strove striven, dwell: dwelt, gird: girt, gainsay: gainsaid, backslide: backslid, backbite: backbit, tread: trod trodden, vie: vying, waylay: waylaid`;
const NOUNS = `man: men, woman: women, child: children, foot: feet, tooth: teeth, goose: geese, mouse: mice, louse: lice, ox: oxen, die: dice, penny: pence, leaf: leaves, loaf: loaves, knife: knives, life: lives, wife: wives, wolf: wolves, half: halves, calf: calves, shelf: shelves,
self: selves, thief: thieves, scarf: scarves, elf: elves, hoof: hooves, wharf: wharves, medium: media, datum: data, cactus: cacti, fungus: fungi, nucleus: nuclei, radius: radii, stimulus: stimuli, larva: larvae, crisis: crises, thesis: theses, axis: axes, oasis: oases, basis: bases,
criterion: criteria, phenomenon: phenomena, automaton: automata, ganglion: ganglia, taxon: taxa, lexicon: lexica, oxymoron: oxymora, aphelion: aphelia, amnion: amnia, etymon: etyma, noumenon: noumena, asyndeton: asyndeta, protozoon: protozoa, entozoon: entozoa, contagion: contagia, organon: organa`;
const COMPARED = `good: better best, bad: worse worst, far: further farther furthest farthest, little: less least`;
const irregular = new Map<string, { base: string; pos: Pos }[]>();
for (const [table, pos] of [[VERBS, 'verb'], [NOUNS, 'noun'], [COMPARED, 'adj']] as const) for (const row of table.split(/,\s*/)) {
  const [base, forms] = row.trim().split(': ');
  for (const form of forms.split(' ')) irregular.set(form, [...(irregular.get(form) ?? []), { base, pos }]);
}
const ENDINGS: [Pos, string, string[]][] = [
  ['noun', 'men', ['man']], ['noun', 'ae', ['a']], ['noun', 'i', ['us']], ['noun', 'a', ['um']], ['noun', 'ices', ['ex', 'ix']], ['noun', 'ses', ['sis']], ['noun', 'zzes', ['z']], ['noun', 'ves', ['f', 'fe']], ['noun', 'ies', ['y']], ['noun', 'es', ['', 'e']], ['noun', 's', ['']],
  ['verb', 'ies', ['y']], ['verb', 'es', ['', 'e']], ['verb', 's', ['']], ['verb', 'ied', ['y']], ['verb', 'ed', ['', 'e']], ['verb', 'ing', ['', 'e']],
  ['adj', 'iest', ['y', 'ey']], ['adj', 'ier', ['y', 'ey']], ['adj', 'est', ['', 'e']], ['adj', 'er', ['', 'e']],
];
/** Minerals and the like, which only look like the plurals of words in "-um". */
const NOT_PLURAL = new Set('alba alumina platina ceria curia lithia scandia strontia thoria thulia terbia urania yttria ytterbia'.split(' '));
const PREFIXES = /^(un|re|over|under|out|mis|fore|with|pre|up|off|in|on|a|be|by|down|for)(.{3,})$/;
function bases(word: string): { base: string; pos: Pos }[] {
  const found = [...(irregular.get(word) ?? [])];
  // "Undid" is from "undo" as "did" is from "do".
  const [, before, rest] = PREFIXES.exec(word) ?? [];
  for (const { base, pos } of irregular.get(rest) ?? []) if (pos === 'verb') found.push({ base: before + base, pos });
  for (const [pos, end, swaps] of ENDINGS) {
    if (!word.endsWith(end) || word.endsWith('ss') || (pos === 'noun' && NOT_PLURAL.has(word))) continue;
    const stem = word.slice(0, -end.length);
    for (const s of swaps) if ((stem + s).length > 2) found.push({ base: stem + s, pos });
    // "running" comes from "run".
    if (/([^aeiou])\1$/.test(stem) && pos !== 'noun') found.push({ base: stem.slice(0, -1), pos });
  }
  return found;
}
/** How a form relates to its base, as a code from src/core/definitions.ts. */
const relation = (word: string, pos: Pos): string => (pos === 'noun' ? 'p' : pos === 'adj' ? (word.endsWith('st') ? 's' : 'm') : 'v');

/** Longer words made from shorter ones, for those WordNet leaves out: what they add, what it stood in place of, the kind of word it goes on, and its code. */
const MADE: [RegExp, string[], Pos, string][] = [
  [/ily$/, ['y'], 'adj', 'y'], [/ally$/, ['', 'al'], 'adj', 'y'], [/ly$/, ['', 'le', 'l'], 'adj', 'y'], [/iness$/, ['y'], 'adj', 'n'], [/ness$/, [''], 'adj', 'n'],
  [/less$/, [''], 'noun', 'l'], [/like$/, [''], 'noun', 'k'], [/i?able$/, ['', 'e', 'y'], 'verb', 'b'], [/[eo]r$/, ['', 'e'], 'verb', 'e'], [/^un/, [''], 'adj', 'u'], [/^non/, [''], 'adj', 'u'], [/^re/, [''], 'verb', 'r'],
];
function made(word: string): { base: string; how: string; text: string; count: number } | undefined {
  for (const [part, swaps, pos, how] of MADE) {
    if (!part.test(word)) continue;
    const stem = word.replace(part, ''), tries = swaps.map((s) => stem + s);
    if (how === 'e' && /([^aeiou])\1$/.test(stem)) tries.push(stem.slice(0, -1));
    for (const base of tries) { const sense = base.length > 2 ? best(base, pos) : undefined; if (sense) return { base, how, text: sense.text, count: sense.count }; }
  }
  return undefined;
}

const extra = new Map(readFileSync('scripts/english-extra.txt', 'utf8').trim().split('\n').map((l) => l.trim().split(/: (.*)/) as [string, string]));
const lines = readFileSync('public/data/words.txt', 'utf8').split('\n');
const found: Meaning[] = [], missing: string[][] = Array.from({ length: 9 }, () => []);
for (const entry of lines) {
  const word = entry.slice(0, -1), tier = Number(entry.slice(-1));
  if (tier > 8) continue;
  const written = extra.get(word), own = written ? undefined : best(word), forms = written ? [] : bases(word).filter((b) => b.base !== word);
  const from = forms.map((b) => ({ ...b, sense: best(b.base, b.pos) })).filter((b) => b.sense).sort((a, b) => b.sense!.count - a.sense!.count)[0];
  if (written) found.push({ word, base: word, how: '', text: written });
  // "saw" is far more often a form of "see" than a tool.
  else if (from && (!own || from.sense!.count > 3 * own.count + 2)) found.push({ word, base: from.base, how: relation(word, from.pos), text: from.sense!.text });
  else if (own) found.push({ word, base: word, how: '', text: own.text });
  else {
    // "Pebbled" and "illegals" come from a noun and an adjective, whatever their endings say.
    const kin = forms.map((f) => ({ ...f, text: extra.get(f.base) ?? best(f.base, f.pos === 'adj' ? 'adj' : undefined)?.text, count: best(f.base)?.count ?? 0 })).filter((f) => f.text).sort((a, b) => b.count - a.count)[0];
    const longer = made(word) ?? forms.map((f) => made(f.base)).filter((m) => m !== undefined).sort((a, b) => b.count - a.count)[0];
    if (kin) found.push({ word, base: kin.base, how: relation(word, kin.pos), text: kin.text! });
    else if (longer) found.push({ word, base: longer.base, how: longer.how, text: longer.text });
    else missing[tier].push(word);
  }
}
writeFileSync('public/data/definitions.txt', group(found));
// The game shows what everyone played and what it means, so rivals only choose words that have a meaning. Tier 9 is never chosen.
const defined = new Set(found.map((f) => f.word));
writeFileSync('public/data/words.txt', lines.map((l) => (defined.has(l.slice(0, -1)) ? l : `${l.slice(0, -1)}9`)).join('\n'));
// WordNet asks for its notice to travel with every copy.
writeFileSync('public/data/definitions-licence.txt', readFileSync(join(dict, '../LICENSE')));
console.log(`${found.length} words defined; without a meaning, by tier: ${missing.map((m) => m.length).slice(1).join(', ')}`);
if (process.argv.includes('--missing')) console.log(missing.slice(1).map((m, i) => `${i + 1}: ${m.join(' ')}`).join('\n'));
