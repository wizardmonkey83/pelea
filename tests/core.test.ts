import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { answerBattle, decide } from '../src/core/ai.ts';
import { ANIMALS, SKILLS } from '../src/core/animals.ts';
import { Blitz } from '../src/core/blitz.ts';
import {
  BASKET_SIZE, LATE_START_ANIMALS, NO_ANSWER, attackerWins, callHelper, canCallHelper, endTurn, moveSquad, moveTargets, newConquest,
  resolveBattle, targets, type Answer, type Conquest,
} from '../src/core/conquest.ts';
import { SAVANNA, buildTerrain } from '../src/core/map.ts';
import { makeRng } from '../src/core/rng.ts';
import { Lexicon, canSpell, scoreWord } from '../src/core/words.ts';

const lex = new Lexicon(readFileSync('public/data/words.txt', 'utf8'));
const ans = (score: number, timeMs = 1000, solvedAll = false): Answer => ({ word: 'x', score, timeMs, solvedAll });

/** A line of patches 0-1-2-3 with the given owners and squad sizes. */
function line(...spec: [number, number][]): Conquest {
  const g = newConquest(spec.map((_, i) => [i - 1, i + 1].filter((n) => n >= 0 && n < spec.length)), 2, makeRng(1));
  g.patches = spec.map(([owner, n]) => ({ owner, squad: new Array(n).fill(owner), tired: false }));
  return g;
}
const sizes = (g: Conquest) => g.patches.map((p) => p.squad.length);

describe('words', () => {
  it('deals racks that hide a familiar eight-letter word', () => {
    const rng = makeRng(5);
    for (let i = 0; i < 100; i++) {
      const rack = lex.dealRack(rng);
      expect(rack).toHaveLength(8);
      expect(lex.has(rack)).toBe(false);
      expect(lex.solve(rack).some((c) => c.word.length === 8 && c.tier <= 4)).toBe(true);
    }
  });
  it('solves within the length limit, best first', () => {
    const found = lex.solve('gnirtsae', 4);
    expect(found.every((c) => c.word.length <= 4 && canSpell(c.word, 'gnirtsae') && lex.has(c.word))).toBe(true);
    expect(found[0].score).toBe(Math.max(...found.map((c) => c.score)));
  });
  it('counts repeated letters', () => {
    expect(canSpell('noon', 'onnoxyzq')).toBe(true);
    expect(canSpell('noon', 'onaoxyzq')).toBe(false);
  });
});

describe('map', () => {
  const t = buildTerrain(SAVANNA);
  it('is connected, symmetric and gives every patch room and neighbours', () => {
    const seen = new Set([0]);
    for (const i of seen) t.neighbours[i].forEach((n) => seen.add(n));
    expect(seen.size).toBe(SAVANNA.patches.length);
    t.neighbours.forEach((ns, i) => {
      expect(ns.length).toBeGreaterThanOrEqual(2);
      ns.forEach((n) => expect(t.neighbours[n]).toContain(i));
      expect(t.cells.filter((c) => c === i).length).toBeGreaterThan(1500);
    });
  });
});

describe('conquest', () => {
  it('starts evenly apart from the late-start bonus', () => {
    const g = newConquest(buildTerrain(SAVANNA).neighbours, 2, makeRng(3));
    const total = (p: number) => g.patches.filter((x) => x.owner === p).reduce((s, x) => s + x.squad.length, 0);
    expect(total(1) - total(0)).toBe(LATE_START_ANIMALS);
  });
  it('lone animals cannot attack', () => expect(targets(line([0, 1], [1, 3]), 0)).toEqual([]));
  it('winners march in and leave one behind', () => {
    const g = line([0, 5], [1, 3], [1, 2]);
    expect(resolveBattle(g, 0, 1, ans(10), ans(5)).winner).toBe('attacker');
    expect(sizes(g)).toEqual([1, 4, 2]);
    expect(g.patches[1].owner).toBe(0);
  });
  it('beaten attackers keep one animal at home', () => {
    const g = line([0, 5], [1, 5]);
    resolveBattle(g, 0, 1, ans(5), ans(10));
    expect(sizes(g)).toEqual([1, 5]);
    expect(g.patches[1].owner).toBe(1);
  });
  it('outnumbered winners take recruits, who keep their look', () => {
    const g = line([0, 3], [1, 6], [1, 2]);
    expect(resolveBattle(g, 0, 1, ans(10), ans(5)).recruits).toBe(3);
    expect(g.patches[1].squad).toEqual([0, 0, 1, 1, 1]);
    const h = line([0, 6], [1, 3]);
    expect(resolveBattle(h, 0, 1, ans(5), ans(10)).recruits).toBe(3);
    expect(h.patches[1].squad).toEqual([1, 1, 1, 0, 0, 0]);
  });
  it('breaks ties on speed, and defenders hold when nobody scores', () => {
    expect(attackerWins(ans(5, 900), ans(5, 1000))).toBe(true);
    expect(attackerWins(ans(5, 1100), ans(5, 1000))).toBe(false);
    expect(attackerWins(NO_ANSWER, NO_ANSWER)).toBe(false);
  });
  it('a lone defender falls without a battle', () => {
    const g = line([0, 2], [1, 1], [1, 2]);
    expect(resolveBattle(g, 0, 1, NO_ANSWER, NO_ANSWER).winner).toBe('attacker');
  });
  it('stampedes pay out at the end of the turn', () => {
    const g = line([0, 6], [1, 2], [1, 2], [1, 4]);
    resolveBattle(g, 0, 1, ans(9), ans(1));
    expect(resolveBattle(g, 1, 2, ans(9), ans(1)).stampedeBonus).toBe(1);
    expect(sizes(g)).toEqual([1, 1, 4, 4]);
    expect(endTurn(g).stampede).toBe(1);
    expect(sizes(g)).toEqual([2, 2, 6, 4]);
    expect(g.turn).toBe(1);
  });
  it('losing with the stampeding squad loses the bonus', () => {
    const g = line([0, 6], [1, 2], [1, 2], [1, 4]);
    resolveBattle(g, 0, 1, ans(9), ans(1));
    resolveBattle(g, 1, 2, ans(9), ans(1));
    expect(resolveBattle(g, 2, 3, ans(1), ans(9)).stampedeLost).toBe(true);
    expect(endTurn(g).stampede).toBe(0);
  });
  it('moving tires both patches, always leaves one, and respects the cap', () => {
    const g = line([0, 6], [0, 5], [1, 2]);
    expect(moveSquad(g, 0, 1, 99)).toBe(3);
    expect(sizes(g)).toEqual([3, 8, 2]);
    expect(targets(g, 1)).toEqual([]);
    expect(moveTargets(g, 0)).toEqual([]);
    endTurn(g);
    expect(g.patches[1].tired).toBe(false);
    expect(sizes(g)).toEqual([4, 8, 2]);
  });
  it('earns helpers from a full basket and from solving the rack, even in defeat', () => {
    const g = line([0, 8], [1, 8], [0, 2]);
    g.players[0].berries = BASKET_SIZE - 5;
    expect(resolveBattle(g, 0, 1, ans(5, 1, true), ans(9)).helpersEarned.attacker).toBe(2);
    expect(canCallHelper(g, 0)).toBe(true);
    callHelper(g, 0);
    expect(g.players[0].helpers).toBe(1);
    expect(sizes(g)[0]).toBe(2);
    expect(canCallHelper(g, 1)).toBe(false);
  });
  it('ends when one player owns everything', () => {
    const g = line([0, 4], [1, 2]);
    resolveBattle(g, 0, 1, ans(9), ans(1));
    expect(g.winner).toBe(0);
  });
});

describe('ai', () => {
  it('only plays legal words and legal moves for whole matches', () => {
    const { neighbours } = buildTerrain(SAVANNA);
    for (let seed = 0; seed < 5; seed++) {
      const rng = makeRng(seed);
      const g = newConquest(neighbours, 2, rng);
      for (let step = 0; step < 1000 && g.winner === null; step++) {
        const d = decide(g, ANIMALS[g.turn], rng);
        if (d.type === 'end') { endTurn(g); continue; }
        if (d.type === 'move') { expect(moveSquad(g, d.from, d.to, d.count)).toBeGreaterThan(0); continue; }
        const rack = lex.dealRack(rng);
        const both = [d.from, d.to].map((p) => {
          const n = g.patches[p].squad.length;
          const a = answerBattle(lex, rack, n, ANIMALS[g.patches[p].owner], SKILLS[1], rng);
          if (a.word) expect(lex.has(a.word) && canSpell(a.word, rack) && a.word.length <= n && a.score === scoreWord(a.word)).toBe(true);
          return a;
        });
        resolveBattle(g, d.from, d.to, both[0], both[1]);
        g.patches.forEach((p) => expect(p.squad.length >= 1 && p.squad.length <= 8).toBe(true));
      }
      expect(g.winner).not.toBeNull();
    }
  });
});

describe('blitz', () => {
  it('gives each word to the first claimant and rejects bad ones', () => {
    const b = new Blitz(lex, 'gnirtsae');
    expect(b.submit(0, 'string')).toBe('claimed');
    expect(b.submit(1, 'string')).toBe('taken');
    expect(b.submit(1, 'zebra')).toBe('invalid');
    expect(b.submit(1, 'gn')).toBe('invalid');
    expect(b.leader).toBe(0);
    expect(b.totals).toEqual([scoreWord('string'), 0]);
  });
});
