// Plays AI matches to check match length, turn-order fairness and difficulty spacing.
import { readFileSync } from 'node:fs';
import { answerBattle, decide, wantsHelper } from '../src/core/ai.ts';
import { ANIMALS, SKILLS, type Animal, type Skill } from '../src/core/animals.ts';
import { callHelper, canCallHelper, endTurn, moveSquad, newConquest, resolveBattle } from '../src/core/conquest.ts';
import { BIOMES, buildTerrain } from '../src/core/map.ts';
import { makeRng } from '../src/core/rng.ts';
import { Lexicon } from '../src/core/words.ts';

const lex = new Lexicon(readFileSync('public/data/words.txt', 'utf8'));
const maps = BIOMES.map((b) => buildTerrain(b).neighbours);
const MATCHES = Number(process.argv[2] ?? 300);

function play(seed: number, sides: [Animal, Skill][]) {
  const rng = makeRng(seed);
  const neighbours = maps[seed % maps.length];
  const g = newConquest(neighbours, sides.length, rng);
  let battles = 0, upsets = 0, uneven = 0, guard = 0;
  while (g.winner === null && guard++ < 3000) {
    const d = decide(g, sides[g.turn][0], rng);
    if (d.type === 'end') { endTurn(g); continue; }
    if (d.type === 'move') { moveSquad(g, d.from, d.to, d.count); continue; }
    for (const [me, other] of [[d.from, d.to], [d.to, d.from]]) {
      if (canCallHelper(g, me) && wantsHelper(g.patches[me].squad.length, g.patches[other].squad.length)) callHelper(g, me);
    }
    const [na, nd] = [d.from, d.to].map((p) => g.patches[p].squad.length);
    const rack = lex.dealRack(rng);
    const other = g.patches[d.to].owner;
    const a = answerBattle(lex, rack, na, ...sides[g.turn], rng), b = answerBattle(lex, rack, nd, ...sides[other], rng);
    const won = resolveBattle(g, d.from, d.to, a, b).winner === 'attacker';
    if (nd > 1) { battles++; if (na !== nd) { uneven++; if (won !== na > nd) upsets++; } }
  }
  return { winner: g.winner, rounds: g.round, battles, upsets, uneven };
}

const [lion, croc] = ANIMALS;
const [cub, scrapper, alpha] = SKILLS;
const cases: [string, [Animal, Skill][]][] = [
  ['mirror lion (first-player edge)', [[lion, scrapper], [lion, scrapper]]],
  ['mirror croc (first-player edge)', [[croc, scrapper], [croc, scrapper]]],
  ['lion first vs croc', [[lion, scrapper], [croc, scrapper]]],
  ['croc first vs lion', [[croc, scrapper], [lion, scrapper]]],
  ['scrapper first vs cub', [[lion, scrapper], [lion, cub]]],
  ['alpha first vs scrapper', [[lion, alpha], [lion, scrapper]]],
];
for (const [name, sides] of cases) {
  const runs = Array.from({ length: MATCHES }, (_, i) => play(i + 1, sides));
  const mean = (f: (r: (typeof runs)[0]) => number) => runs.reduce((s, r) => s + f(r), 0) / MATCHES;
  console.log(
    name.padEnd(34), `first wins ${(mean((r) => +(r.winner === 0)) * 100).toFixed(0)}%`,
    `| unfinished ${runs.filter((r) => r.winner === null).length}`,
    `| rounds ${mean((r) => r.rounds).toFixed(1)}`, `| word battles ${mean((r) => r.battles).toFixed(1)}`,
    `| smaller squad wins ${((100 * mean((r) => r.upsets)) / mean((r) => r.uneven)).toFixed(0)}%`,
  );
}

// Everyone against everyone, taking turns to open.
console.log('\nRound robin at Scrapper level (share of matches won):');
for (const me of ANIMALS) {
  let wins = 0, total = 0;
  for (const foe of ANIMALS) {
    if (foe === me) continue;
    for (let i = 0; i < MATCHES / 3; i++) {
      const first = i % 2 === 0;
      const { winner } = play(i + 1, first ? [[me, scrapper], [foe, scrapper]] : [[foe, scrapper], [me, scrapper]]);
      total++; if (winner === (first ? 0 : 1)) wins++;
    }
  }
  console.log(me.name.padEnd(10), `${((100 * wins) / total).toFixed(0)}%`);
}

console.log('\nWins by seat in bigger matches:');
for (const n of [3, 4]) {
  const wins = new Array<number>(n).fill(0);
  let rounds = 0;
  for (let i = 0; i < MATCHES; i++) { const r = play(i + 1, new Array(n).fill([lion, scrapper])); if (r.winner !== null) wins[r.winner]++; rounds += r.rounds; }
  console.log(n, 'players', wins.map((w) => `${((100 * w) / MATCHES).toFixed(0)}%`).join(' '), `| rounds ${(rounds / MATCHES).toFixed(1)}`);
}
