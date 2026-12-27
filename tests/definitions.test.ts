import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Definitions } from '../src/core/definitions.ts';
import { Lexicon, canSpell } from '../src/core/words.ts';
import { makeRng } from '../src/core/rng.ts';

const lex = new Lexicon(readFileSync('public/data/words.txt', 'utf8'));
const defs = new Definitions(readFileSync('public/data/definitions.txt', 'utf8'));

test('gives the everyday meaning, and follows forms back to their base', () => {
  expect(defs.meaning('robot')).toMatch(/mechanism/);
  expect(defs.meaning('beards')).toMatch(/^plural of beard: /);
  expect(defs.meaning('saw')).toMatch(/^form of see: /);
  expect(defs.meaning('zzz')).toBeNull();
});
test('every rack has a word using all its letters, shown first with a meaning', () => {
  const rng = makeRng(4);
  let full = 0;
  for (let i = 0; i < 150; i++) {
    const rack = lex.dealRack(rng), best = defs.best(lex, rack, 12);
    expect(best.length).toBeGreaterThanOrEqual(4);
    for (const b of best) { expect(canSpell(b.word, rack)).toBe(true); expect(b.meaning.length).toBeGreaterThan(3); }
    expect(new Set(best.map((b) => b.word)).size).toBe(best.length);
    if (best[0].word.length === 8) full++;
  }
  expect(full).toBeGreaterThan(140);
});
test('does not list a word again with an ending added', () => {
  const words = defs.best(lex, 'pillaged', 12).map((b) => b.word);
  expect(words[0]).toBe('pillaged');
  expect(words).not.toContain('pillage');
});
