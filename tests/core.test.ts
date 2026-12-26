import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { answerBattle, decide } from '../src/core/ai.ts';
import { ANIMALS, SKILLS } from '../src/core/animals.ts';
import { BIOME_MS, BLITZ_MS, Duel, ROPE, TWIST_MS } from '../src/core/duel.ts';
import { EXPEDITION } from '../src/core/expedition.ts';
import {
  BASKET_SIZE, NO_ANSWER, attackerWins, callHelper, canCallHelper, endTurn, forage, lateStart, moveSquad, moveTargets, newConquest,
  resolveBattle, targets, type Answer, type Conquest,
} from '../src/core/conquest.ts';
import { BIOMES, MAP_W, SAVANNA, buildTerrain } from '../src/core/map.ts';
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

describe.each(BIOMES)('map: $name', (biome) => {
  const t = buildTerrain(biome);
  it('is connected, symmetric and gives every patch room and neighbours', () => {
    const seen = new Set([0]);
    for (const i of seen) t.neighbours[i].forEach((n) => seen.add(n));
    expect(seen.size).toBe(12);
    t.neighbours.forEach((ns, i) => {
      expect(ns.length).toBeGreaterThanOrEqual(2);
      ns.forEach((n) => expect(t.neighbours[n]).toContain(i));
      expect(t.cells.filter((c) => c === i).length).toBeGreaterThan(1500);
    });
    t.centres.forEach(({ x, y }, i) => expect(t.cells[y * MAP_W + x]).toBe(i));
  });
});

describe('conquest', () => {
  it('starts evenly apart from the late-start bonus', () => {
    const g = newConquest(buildTerrain(SAVANNA).neighbours, 2, makeRng(3));
    const total = (p: number) => g.patches.filter((x) => x.owner === p).reduce((s, x) => s + x.squad.length, 0);
    expect(total(1) - total(0)).toBe(lateStart(2));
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
  it.each([2, 3, 4])('only plays legal words and moves in whole %i-player matches', (players) => {
    const { neighbours } = buildTerrain(SAVANNA);
    for (let seed = 0; seed < 5; seed++) {
      const rng = makeRng(seed);
      const g = newConquest(neighbours, players, rng);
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

describe('foraging', () => {
  it('earns berries and helpers without touching the map', () => {
    const g = line([0, 2], [1, 2]);
    expect(forage(g, 0, ans(9, 1, true))).toBe(1);
    expect(g.players[0].berries).toBe(9);
    expect(sizes(g)).toEqual([2, 2]);
  });
});

describe('duels', () => {
  const words = (d: Duel) => lex.solve(d.letters).filter((c) => c.word.length >= 3).map((c) => c.word);
  it('blitz gives each word to the first claimant, rejects bad ones and ends on time', () => {
    const d = new Duel(lex, 'blitz', makeRng(1));
    d.start(0);
    const [w] = words(d);
    expect(d.submit(0, w, 1)).toBe('claimed');
    expect(d.submit(1, w, 2)).toBe('taken');
    expect(d.submit(1, 'qqqq', 3)).toBe('invalid');
    expect(d.totals).toEqual([scoreWord(w), 0]);
    expect(d.update(BLITZ_MS - 1)).toEqual([]);
    expect(d.update(BLITZ_MS)).toEqual(['over']);
    expect(d.winner).toBe(0);
    expect(d.submit(1, words(d)[1], BLITZ_MS + 1)).toBe('wait');
  });
  it('tug-of-war ends once someone is pulled over', () => {
    const d = new Duel(lex, 'tug', makeRng(2));
    d.start(0);
    for (const w of words(d)) { if (d.lead <= -ROPE) break; d.submit(1, w, 1); }
    expect(d.update(2)).toEqual(['over']);
    expect(d.winner).toBe(1);
  });
  it('tug-of-war deals new letters along the way', () => {
    const d = new Duel(lex, 'tug', makeRng(2));
    d.start(0);
    const before = d.rack;
    expect(d.update(20_000)).toEqual(['rack']);
    expect(d.rack).not.toBe(before);
  });
  it('last word alternates turns and is won over rounds', () => {
    const d = new Duel(lex, 'last', makeRng(3));
    d.start(0);
    const first = d.active, [a, b] = words(d);
    expect(d.submit(1 - first, a, 1)).toBe('wait');
    expect(d.submit(first, a, 1)).toBe('claimed');
    expect(d.active).toBe(1 - first);
    expect(d.submit(1 - first, a, 2)).toBe('taken');
    expect(d.submit(1 - first, b, 2)).toBe('claimed');
    expect(d.update(60_000)).toEqual(['round', 'rack']);
    expect(d.rounds[1 - first]).toBe(1);
    expect(d.active).toBe(first);
    expect(d.update(120_000)).toEqual(['over']);
    expect(d.winner).toBe(1 - first);
  });
  it('heatwave and overgrowth double the right words', () => {
    const hot = new Duel(lex, 'biome', makeRng(4), 'heat');
    const letter = hot.rack[hot.special!];
    for (const w of words(hot)) expect(hot.value(w)).toBe(scoreWord(w) * (w.includes(letter) ? 2 : 1));
    const long = new Duel(lex, 'biome', makeRng(4), 'long');
    for (const w of words(long)) expect(long.value(w)).toBe(scoreWord(w) * (w.length > 4 ? 2 : 1));
  });
  it('deep freeze blocks one letter and moves on', () => {
    const d = new Duel(lex, 'biome', makeRng(5), 'freeze');
    d.start(0);
    const blocked = lex.solve(d.rack).find((c) => !canSpell(c.word, d.letters))!;
    expect(d.submit(0, blocked.word, 1)).toBe('frozen');
    const before = d.special;
    expect(d.update(TWIST_MS)).toEqual(['twist']);
    expect(d.special).not.toBe(before);
    expect(d.update(BIOME_MS)).toEqual(['over']);
  });
  it('sandstorms shuffle', () => {
    const d = new Duel(lex, 'biome', makeRng(6), 'storm');
    d.start(0);
    expect(d.update(TWIST_MS)).toEqual(['shuffle']);
  });
  it('the ai only offers words it could claim', () => {
    const d = new Duel(lex, 'biome', makeRng(7), 'freeze');
    for (let i = 0; i < 15; i++) expect(d.submit(1, d.aiWord(ANIMALS[0], SKILLS[2])!, i)).toBe('claimed');
  });
});

describe('expedition', () => {
  it('only names real animals, biomes and skills', () => {
    for (const s of EXPEDITION) {
      expect(BIOMES.some((b) => b.id === s.biome) && !!SKILLS[s.skill]).toBe(true);
      expect(new Set(s.rivals).size).toBe(s.rivals.length);
      s.rivals.forEach((r) => expect(ANIMALS.some((a) => a.id === r)).toBe(true));
    }
  });
});
