import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { answerBattle, decide } from '../src/core/ai.ts';
import { ANIMALS } from '../src/core/animals.ts';
import {
  BASKET_SIZE, NO_ANSWER, attackerWins, callHelper, canCallHelper, endTurn, forage, lateStart, moveSquad, moveTargets, newConquest, raceTimes,
  resolveBattle, targets, type Answer, type Conquest,
} from '../src/core/conquest.ts';
import { BIOMES, MAP_H, MAP_W, SAVANNA, buildTerrain, drawOrder } from '../src/core/map.ts';
import { makeRng } from '../src/core/rng.ts';
import { ROPE, TUG_MS, TUG_RACK_MS, Tug } from '../src/core/tug.ts';
import { FAIR_TIER, Lexicon, NEVER_CHOSEN, RACK_SIZE, canSpell, sharedLetters } from '../src/core/words.ts';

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
  it('deals two players different letters worth the same, with an even chance', () => {
    const rng = makeRng(9), gaps: number[] = [];
    for (let i = 0; i < 60; i++) {
      const limits = [2 + (i % 7), 2 + ((i * 3) % 7)], [a, b] = lex.dealPair(rng, limits);
      expect(lex.score(a)).toBe(lex.score(b));
      expect(sharedLetters(a, b)).toBeLessThanOrEqual(4);
      for (const rack of [a, b]) {
        expect(rack).toHaveLength(8);
        expect(lex.has(rack)).toBe(false);
        expect(lex.solve(rack).some((c) => c.word.length === 8 && c.tier <= 4)).toBe(true);
      }
      for (const n of limits) gaps.push(Math.abs((lex.best(a, n)?.score ?? 0) - (lex.best(b, n)?.score ?? 0)));
    }
    expect(gaps.filter((g) => g <= 1).length / gaps.length).toBeGreaterThan(0.9);
  });
  it('counts shared letters once each', () => expect(sharedLetters('aabc', 'abbd')).toBe(2));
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
  it('shows tied times closely enough to tell who was faster', () => {
    expect(raceTimes(9000, 5000)).toEqual(['5.0', '9.0']);
    expect(raceTimes(5041, 5012)).toEqual(['5.01', '5.04']);
    expect(raceTimes(5012, 5013)).toEqual(['5.012', '5.013']);
    // Both ran out of time: the defender holds.
    expect(raceTimes(45_000, 45_000)).toBeNull();
    expect(attackerWins(ans(5, 45_000), ans(5, 45_000))).toBe(false);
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
  it('gets better and faster with every step up in IQ', () => {
    const racks = Array.from({ length: 400 }, (_, i) => lex.dealRack(makeRng(i + 1))), rng = makeRng(9);
    const results = ANIMALS.map((a) => { const all = racks.map((r) => answerBattle(lex, r, 6, a, rng)); return { score: all.reduce((n, x) => n + x.score, 0), time: a.thinkMs }; });
    ANIMALS.slice(1).forEach((a, i) => {
      expect(a.iq).toBeGreaterThan(ANIMALS[i].iq);
      expect(results[i + 1].score).toBeGreaterThan(results[i].score);
      expect(results[i + 1].time).toBeLessThan(results[i].time);
    });
  });

  it('spreads the animals from very easy to very hard', () => {
    const rng = makeRng(4), first = ANIMALS[0], last = ANIMALS.at(-1)!;
    let rare = 0;
    for (let i = 0; i < 200; i++) {
      const rack = lex.dealRack(makeRng(i + 1)), squad = 3 + (i % 6), known = lex.solve(rack, squad).filter((c) => c.tier < NEVER_CHOSEN);
      expect(answerBattle(lex, rack, squad, first, rng).word.length).toBeLessThanOrEqual(4);
      const { word, solvedAll } = answerBattle(lex, rack, squad, last, rng);
      // The hardest uses every letter it is allowed whenever any word does.
      if (known.some((c) => c.word.length === squad)) expect(word).toHaveLength(squad);
      expect(solvedAll).toBe(squad === RACK_SIZE);
      if (known.find((c) => c.word === word)!.tier > FAIR_TIER) rare++;
    }
    expect(rare).toBeGreaterThan(100);
  });
  it('never lets a rival play a slur or a crude word', () => {
    const banned = [...'gyp dago wog spaz whored molest retard fucker'.split(' ')];
    for (const w of banned) { expect(lex.has(w)).toBe(true); expect(lex.solve(w).find((c) => c.word === w)!.tier).toBe(NEVER_CHOSEN); }
    for (const a of ANIMALS) expect(a.maxTier).toBeLessThan(NEVER_CHOSEN);
  });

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
          const a = answerBattle(lex, rack, n, ANIMALS[g.patches[p].owner], rng);
          if (a.word) expect(lex.has(a.word) && canSpell(a.word, rack) && a.word.length <= n && a.score === lex.score(a.word)).toBe(true);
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

describe('tug-of-war', () => {
  const words = (t: Tug) => lex.solve(t.rack).filter((c) => c.word.length >= 3 && c.word.length < 8).map((c) => c.word);
  it('gives each word to the first claimant, rejects bad ones and ends on time', () => {
    const t = new Tug(lex, makeRng(1));
    t.start(0);
    const [w, next] = words(t);
    expect(t.submit(0, w)).toBe('claimed');
    expect(t.submit(1, w)).toBe('taken');
    expect(t.submit(1, 'qqqq')).toBe('invalid');
    expect(t.totals).toEqual([lex.score(w), 0]);
    expect(t.timeLeft(TUG_MS - 1)).toBe(1);
    expect(t.update(TUG_MS)).toEqual(['over']);
    expect(t.winner).toBe(0);
    expect(t.submit(1, next)).toBe('over');
    expect(t.update(TUG_MS + 1)).toEqual([]);
  });
  it('doubles a word that uses every letter', () => {
    const t = new Tug(lex, makeRng(4)), { word } = lex.solve(t.rack).find((c) => c.word.length === 8)!;
    t.start(0);
    expect(t.submit(1, word)).toBe('claimed');
    expect(t.totals).toEqual([0, 2 * lex.score(word)]);
    expect(t.lead).toBe(-2 * lex.score(word));
  });
  it('ends once someone is pulled over', () => {
    const t = new Tug(lex, makeRng(2));
    t.start(0);
    for (const w of words(t)) { if (t.lead <= -ROPE) break; t.submit(1, w); }
    expect(t.update(2)).toEqual(['over']);
    expect(t.winner).toBe(1);
  });
  it('is a draw when nobody scores', () => {
    const t = new Tug(lex, makeRng(2));
    t.start(0);
    t.update(TUG_MS);
    expect(t.winner).toBeNull();
  });
  it('deals new letters along the way, and shows only what was claimed from them', () => {
    const t = new Tug(lex, makeRng(2));
    t.start(0);
    const before = t.rack;
    t.submit(0, words(t)[0]);
    expect(t.taken(0)).toHaveLength(1);
    expect(t.update(TUG_RACK_MS - 1)).toEqual([]);
    expect(t.update(TUG_RACK_MS)).toEqual(['rack']);
    expect(t.rack).not.toBe(before);
    expect(t.taken(0)).toHaveLength(0);
    expect(t.claims).toHaveLength(1);
  });
  it('the ai only offers words it could claim', () => {
    const t = new Tug(lex, makeRng(7));
    for (let i = 0; i < 15; i++) expect(t.submit(1, t.aiWord(ANIMALS[5])!)).toBe('claimed');
  });
});

describe('drawing order', () => {
  // Follows lines of sight across the map: nearer patches must always be drawn later, or raised ones would show through each other.
  it.each(BIOMES)('never puts a patch of $id over one in front of it', (biome) => {
    const { cells } = buildTerrain(biome), order = drawOrder(biome), eye = { x: MAP_W / 2, y: MAP_H / 2 + 295 };
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? -1 : cells[y * MAP_W + x]);
    // The art leaves two clear cells on each side of a border.
    const solid = (x: number, y: number) => { const id = at(x, y); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx * dx + dy * dy <= 5) { const o = at(x + dx, y + dy); if (o >= 0 && o !== id) return -1; } return id; };
    let wrong = 0;
    for (let x = -120; x < MAP_W + 120; x++) {
      let near = -1;
      for (let s = 0.5; s < 1.05; s += 0.002) {
        const id = solid(Math.round(eye.x + (x - eye.x) * s), Math.round(eye.y * (1 - s)));
        if (id < 0) continue;
        if (near >= 0 && id !== near && order[id] > order[near]) wrong++;
        near = id;
      }
    }
    // A stray cell where three patches meet is rounded away in the art.
    expect(wrong).toBeLessThan(4);
  });
});
