import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { answerBattle } from '../src/core/ai.ts';
import { ANIMALS } from '../src/core/animals.ts';
import { Definitions } from '../src/core/definitions.ts';
import spanish from '../src/core/letter-values-es.json' with { type: 'json' };
import { makeRng } from '../src/core/rng.ts';
import { Lexicon, canSpell, plain, sharedLetters } from '../src/core/words.ts';

const read = (file: string) => readFileSync(`public/data/${file}.txt`, 'utf8');
const BOOKS = {
  en: { lex: new Lexicon(read('words')), defs: new Definitions(read('definitions')) },
  es: { lex: new Lexicon(read('words-es'), spanish), defs: new Definitions(read('definitions-es'), 'es') },
};
const { en, es } = BOOKS;

it('reads Windows dictionary lines in full and in batches', () => {
  const words = 'cat2\r\ncats1\r\n';
  const meanings = 'a feline|cat|cat cats/p\r\n';
  const whole = { lex: new Lexicon(words), defs: new Definitions(meanings) };
  const batched = { lex: new Lexicon(''), defs: new Definitions('') };
  batched.lex.add(words.split('\n'));
  batched.defs.add(meanings.split('\n'));

  for (const { lex, defs } of [whole, batched]) {
    expect(lex.solve('cat')).toEqual([expect.objectContaining({ word: 'cat', tier: 2 })]);
    expect(lex.has('cats')).toBe(true);
    expect(defs.meaning('cats')).toBe('plural of cat: a feline');
  }
});

describe('meanings', () => {
  it('gives the everyday one, and says which word a form comes from', () => {
    expect(en.defs.meaning('robot')).toMatch(/mechanism/);
    expect(en.defs.meaning('beards')).toMatch(/^plural of beard: /);
    expect(en.defs.meaning('children')).toMatch(/^plural of child: /);
    expect(en.defs.meaning('because')).not.toBe('');
    expect(en.defs.meaning('zzz')).toBe('');
  });
  it('does the same in Spanish, with accents', () => {
    expect(es.defs.meaning('gatos')).toMatch(/^plural de gato: /);
    expect(es.defs.spelling('accion')).toBe('acción');
    expect(es.defs.spelling('niño')).toBe('niño');
    expect(es.defs.meaning('zzz')).toBe('');
    expect(es.defs.spelling('zzz')).toBe('zzz');
  });
  it.each(['en', 'es'] as const)('knows every word a rival might play (%s)', (language) => {
    const { lex, defs } = BOOKS[language], rng = makeRng(7), silent = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const rack = lex.dealRack(rng);
      for (const animal of ANIMALS) { const { word } = answerBattle(lex, rack, 3 + (i % 6), animal, rng); if (word && !defs.meaning(word)) silent.add(word); }
      expect(lex.solve(rack).some((c) => c.word.length === 8 && defs.meaning(c.word))).toBe(true);
    }
    expect([...silent]).toEqual([]);
  });
});

describe('Spanish words', () => {
  it('spells without accents, but keeps the Ñ', () => {
    expect(plain('pingüino')).toBe('pinguino');
    expect(plain('acción')).toBe('accion');
    expect(plain('mañana')).toBe('mañana');
    for (const w of ['accion', 'mañana', 'pinguino', 'corazon']) expect(es.lex.has(w)).toBe(true);
    for (const w of ['acción', 'manana', 'the']) expect(es.lex.has(w)).toBe(false);
  });
  it('has a value for every letter it can deal', () => {
    const rng = makeRng(3), dealt = new Set<string>();
    for (let i = 0; i < 400; i++) for (const c of es.lex.dealRack(rng)) dealt.add(c);
    expect([...dealt].filter((c) => !(es.lex.values[c] > 0))).toEqual([]);
    expect(dealt.has('ñ')).toBe(true);
  });
  it('deals two players fair letters', () => {
    const rng = makeRng(11);
    for (let i = 0; i < 25; i++) {
      const [a, b] = es.lex.dealPair(rng, [4, 6]);
      expect(es.lex.score(a)).toBe(es.lex.score(b));
      expect(sharedLetters(a, b)).toBeLessThanOrEqual(4);
      for (const rack of [a, b]) expect(es.lex.solve(rack).some((c) => c.word.length === 8 && canSpell(c.word, rack))).toBe(true);
    }
  });
  it('reads the same a little at a time', () => {
    const lines = read('words-es').split('\n').slice(0, 5000), whole = new Lexicon(lines.join('\n'), spanish), bits = new Lexicon('', spanish);
    for (let i = 0; i < lines.length; i += 700) bits.add(lines.slice(i, i + 700));
    expect(bits.size).toBe(whole.size);
  });
});
