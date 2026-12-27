// Builds public/data/definitions.txt: one short meaning for each familiar word, from WordNet 3.1.
// Each line is word|base|meaning. The base is what "beards" shares with "beard", or empty for a word that stands alone.
// WordNet counts how often each sense turns up in real text, so the commonest one is used. Failing that,
// a sense the word is the main name for beats one where it is only a synonym: a pipeline is a pipe before it is gossip.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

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
spend: spent, spill: spilt, spin: spun, spit: spat, spring: sprang sprung, stand: stood, steal: stole stolen, stick: stuck, sting: stung, stink: stank stunk, stride: strode, strike: struck, string: strung, strive: strove, swear: swore sworn, sweep: swept, swell: swollen,
swim: swam swum, swing: swung, take: took taken, teach: taught, tear: tore torn, tell: told, think: thought, throw: threw thrown, tie: tying, tread: trod trodden, wake: woke woken, wear: wore worn, weave: wove woven, weep: wept, win: won, wind: wound, wring: wrung, write: wrote written, die: dying, be: was were been`;
const NOUNS = `man: men, woman: women, child: children, foot: feet, tooth: teeth, goose: geese, mouse: mice, louse: lice, ox: oxen, die: dice, penny: pence, leaf: leaves, loaf: loaves, knife: knives, life: lives, wife: wives, wolf: wolves, half: halves, calf: calves, shelf: shelves,
self: selves, thief: thieves, scarf: scarves, elf: elves, hoof: hooves, wharf: wharves, medium: media, datum: data, cactus: cacti, fungus: fungi, nucleus: nuclei, radius: radii, stimulus: stimuli, larva: larvae, crisis: crises, thesis: theses, axis: axes, oasis: oases, basis: bases`;
const COMPARED = `good: better best, bad: worse worst, far: further farther furthest farthest, little: less least`;
const irregular = new Map<string, { base: string; pos: Pos }[]>();
for (const [table, pos] of [[VERBS, 'verb'], [NOUNS, 'noun'], [COMPARED, 'adj']] as const) for (const row of table.split(/,\s*/)) {
  const [base, forms] = row.trim().split(': ');
  for (const form of forms.split(' ')) irregular.set(form, [...(irregular.get(form) ?? []), { base, pos }]);
}
const ENDINGS: [Pos, string, string[]][] = [
  ['noun', 'ies', ['y']], ['noun', 'es', ['', 'e']], ['noun', 's', ['']],
  ['verb', 'ies', ['y']], ['verb', 'es', ['', 'e']], ['verb', 's', ['']], ['verb', 'ied', ['y']], ['verb', 'ed', ['', 'e']], ['verb', 'ing', ['', 'e']],
  ['adj', 'iest', ['y']], ['adj', 'ier', ['y']], ['adj', 'est', ['', 'e']], ['adj', 'er', ['', 'e']],
];
function bases(word: string): { base: string; pos: Pos }[] {
  const found = [...(irregular.get(word) ?? [])];
  for (const [pos, end, swaps] of ENDINGS) {
    if (!word.endsWith(end) || word.endsWith('ss')) continue;
    const stem = word.slice(0, -end.length);
    for (const s of swaps) if ((stem + s).length > 2) found.push({ base: stem + s, pos });
    // "running" comes from "run".
    if (/([^aeiou])\1$/.test(stem) && end !== 's' && end !== 'es') found.push({ base: stem.slice(0, -1), pos });
  }
  return found;
}
/** How a form relates to its base, in plain words. */
function relation(word: string, base: string, pos: Pos): string {
  if (pos === 'noun') return `plural of ${base}`;
  if (pos === 'adj') return word.endsWith('st') ? `most ${base}` : `more ${base}`;
  return `form of ${base}`;
}

const lines: string[] = [];
let familiar = 0;
for (const entry of readFileSync('public/data/words.txt', 'utf8').split('\n')) {
  const word = entry.slice(0, -1), tier = Number(entry.slice(-1));
  if (tier > 6 || word.length < 3) continue;
  familiar++;
  const own = best(word);
  const from = bases(word).filter((b) => b.base !== word).map((b) => ({ ...b, sense: best(b.base, b.pos) })).filter((b) => b.sense)
    .sort((a, b) => b.sense!.count - a.sense!.count)[0];
  // "saw" is far more often a form of "see" than a tool.
  if (from && (!own || from.sense!.count > 3 * own.count + 2)) lines.push(`${word}|${from.base}|${relation(word, from.base, from.pos)}: ${from.sense!.text}`);
  else if (own) lines.push(`${word}||${own.text}`);
}
writeFileSync('public/data/definitions.txt', lines.join('\n'));
// WordNet asks for its notice to travel with every copy.
writeFileSync('public/data/definitions-licence.txt', readFileSync(join(dict, '../LICENSE')));
console.log(`${lines.length} of ${familiar} familiar words defined`);
