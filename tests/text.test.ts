import { afterEach, describe, expect, it } from 'vitest';
import { ANIMALS } from '../src/core/animals.ts';
import { Definitions } from '../src/core/definitions.ts';
import { BIOMES } from '../src/core/map.ts';
import { Lexicon } from '../src/core/words.ts';
import { CONTROLS } from '../src/game/controls.ts';
import { LANGUAGES, languageOf } from '../src/game/languages.ts';
import { recap } from '../src/game/recap.ts';
import { T, keyName, setText, type Text } from '../src/game/text.ts';

afterEach(() => setText('en'));
const inLanguage = (language: 'en' | 'es'): Text => { setText(language); return T; };

describe('translations', () => {
  it('cover every patch, animal and rule', () => {
    const en = inLanguage('en'), es = inLanguage('es');
    for (const b of BIOMES) {
      expect(es.patches[b.id]).toHaveLength(b.patches.length);
      expect(new Set(es.patches[b.id]).size).toBe(b.patches.length);
      expect(en.patches[b.id]).toEqual(b.patches.map((p) => p.name));
      // The map card puts one word on each line.
      expect(es.biomes[b.id].name.split(' ')).toHaveLength(2);
    }
    for (const { id } of ANIMALS) expect(es.animals[id].blurb).not.toBe(en.animals[id].blurb);
    expect(es.howTo).toHaveLength(en.howTo.length);
    expect(es.controlHeads).toHaveLength(en.controlHeads.length);
  });
  it('leave nothing in English', () => {
    const flat = (o: object): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : typeof v === 'object' ? flat(v as object).map(([p, s]): [string, string] => [`${k}.${p}`, s]) : []));
    const en = new Map(flat(inLanguage('en'))), same = flat(inLanguage('es')).filter(([k, v]) => v && en.get(k) === v).map(([k]) => k);
    // Alike in both languages.
    expect(same).toEqual(['rival']);
  });
  it('name every key on the controls panel', () => {
    setText('es');
    const keys = new Set(CONTROLS.flatMap((c) => c.rows.flatMap(([, ...devices]) => devices.flat())));
    expect([...keys].filter((k) => k.length > 1 && keyName(k) === k).sort()).toEqual(['Esc', 'Start']);
  });
});

describe('the list of languages', () => {
  it('has each one once, with its own wording', () => {
    expect(new Set(LANGUAGES.map((l) => l.id)).size).toBe(LANGUAGES.length);
    expect(new Set(LANGUAGES.map((l) => inLanguage(l.id).language)).size).toBe(LANGUAGES.length);
    for (const { letter } of LANGUAGES) expect([...letter]).toHaveLength(1);
  });
  it('falls back to the first when a saved choice is missing or unknown', () => {
    expect(languageOf('es').name).toBe('Español');
    expect(languageOf(undefined).id).toBe('en');
    expect(languageOf('xx').id).toBe('en');
  });
});

describe('the banner', () => {
  const lex = new Lexicon('starling1\nrats2\nstar1\ngrain1\nnotebook1'), defs = new Definitions('a bird|starling|starling\na sun|star|star\na rodent|rat|rats/p\na seed|grain|grain\na pad|notebook|notebook');
  const you = (word: string) => ({ who: 'You', colour: 1, word }), them = (word: string) => ({ who: 'Cieno', colour: 2, word });
  const rack = 'gnilrats';

  it('tells what both sides played, then the anagram', () => {
    const items = recap({ racks: [rack], played: [you('rats'), them('grain')] }, lex, defs);
    expect(items.map((i) => [i.tag, i.word, i.meaning])).toEqual([['You', 'rats', 'plural of rat: a rodent'], ['Cieno', 'grain', 'a seed'], ['Anagram', 'starling', 'a bird']]);
    expect(items[0].points).toBe(lex.score('rats'));
  });
  it('says each word only once', () => {
    expect(recap({ racks: [rack], played: [you('star'), them('star')] }, lex, defs).map((i) => [i.tag, i.word])).toEqual([['You and Cieno', 'star'], ['Anagram', 'starling']]);
    expect(recap({ racks: [rack], played: [you('star'), them('starling')] }, lex, defs).map((i) => [i.tag, i.word])).toEqual([['You', 'star'], ['Cieno (anagram)', 'starling']]);
  });
  it('says when somebody found nothing', () => {
    expect(recap({ racks: [rack], played: [you(''), them('star')] }, lex, defs)[0]).toMatchObject({ tag: 'You', word: '', meaning: '' });
  });
  it('gives two players an anagram each', () => {
    expect(recap({ racks: [rack, 'kotebono'], played: [{ ...you('star'), who: 'Brasa' }, them('')] }, lex, defs).map((i) => [i.tag, i.word]))
      .toEqual([['Brasa', 'star'], ['Cieno', ''], ["Brasa's anagram", 'starling'], ["Cieno's anagram", 'notebook']]);
  });
  it('shows only the anagram when two rivals fight', () => {
    expect(recap({ racks: [rack] }, lex, defs).map((i) => [i.tag, i.word])).toEqual([['', 'starling']]);
  });
});
