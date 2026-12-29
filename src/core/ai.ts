import type { Animal } from './animals.ts';
import { MAX_SQUAD, NO_ANSWER, moveTargets, owned, targets, type Answer, type Conquest } from './conquest.ts';
import type { Rng } from './rng.ts';
import { RACK_SIZE, type Candidate, type Lexicon } from './words.ts';

const noticeChance = ({ notice, falloff }: Animal, length: number): number => Math.min(0.95, notice * falloff ** (length - 4));

/** Runs down the best words it knows and plays the first one it happens to notice. A thorough animal always uses `full` letters if it can. */
export function chooseWord<T extends Candidate>(known: T[], animal: Animal, rng: Rng, full = RACK_SIZE): T | null {
  const usable = known.filter((c) => c.tier <= animal.maxTier && c.word.length <= animal.longest);
  const noticed = (words: T[]) => words.find((c) => rng() < noticeChance(animal, c.word.length));
  if (animal.thorough) {
    const filled = usable.filter((c) => c.word.length === full);
    // Of words worth the same it shows off the rarest, which `solve` lists last.
    if (filled.length) { const { score } = noticed(filled) ?? filled[0]; return filled.filter((c) => c.score === score).at(-1)!; }
  }
  return noticed(usable) ?? usable.at(-1) ?? null;
}

/** How long an animal takes to find a word, which grows with its length. */
export const huntMs = (animal: Animal, letters: number, rng: Rng): number => animal.thinkMs * (0.6 + rng() * 0.8) * (0.55 + letters * 0.09);

export function answerBattle(lex: Lexicon, rack: string, squad: number, animal: Animal, rng: Rng): Answer {
  if (squad < 2) return NO_ANSWER;
  const choice = chooseWord(lex.solve(rack, squad), animal, rng, squad);
  if (!choice) return NO_ANSWER;
  return { word: choice.word, score: choice.score, timeMs: Math.round(huntMs(animal, choice.word.length, rng)), solvedAll: choice.word.length === RACK_SIZE };
}

/** Rough odds from squad sizes alone; an extra letter matters less once squads are large. */
export function winChance(attackers: number, defenders: number): number {
  if (defenders < 2) return 1;
  const strength = (n: number) => 6.5 * Math.log(n);
  return 1 / (1 + Math.exp(-(strength(attackers) - strength(defenders)) * 0.75));
}

export type Decision =
  | { type: 'attack'; from: number; to: number }
  | { type: 'move'; from: number; to: number; count: number }
  | { type: 'end' };

const threat = (g: Conquest, patch: number): number =>
  Math.max(0, ...g.neighbours[patch].map((n) => (g.patches[n].owner === g.patches[patch].owner ? 0 : g.patches[n].squad.length)));

export function decide(g: Conquest, animal: Animal, rng: Rng): Decision {
  let best: Decision = { type: 'end' };
  let bestValue = 0;
  // Everyone gets restless in a long match, so cautious animals cannot stall forever.
  const nerve = animal.nerve - Math.min(0.3, (g.round - 1) * 0.03);
  for (const from of owned(g, g.turn)) {
    const squad = g.patches[from].squad.length;
    for (const to of targets(g, from)) {
      const chance = winChance(squad, g.patches[to].squad.length);
      if (chance < nerve) continue;
      const streak = g.stampede?.patch === from ? 0.25 : 0;
      // Marching out leaves one animal behind, which hurts most next to a strong rival.
      const exposed = g.neighbours[from].filter((n) => n !== to && g.patches[n].owner !== g.turn).length;
      const value = chance + streak - exposed * 0.12 * animal.caution + g.patches[to].squad.length * 0.03 + rng() * animal.whim;
      if (value > bestValue) { bestValue = value; best = { type: 'attack', from, to }; }
    }
  }
  if (best.type === 'attack') return best;

  // No appealing fights: send idle animals toward the weakest threatened border.
  let need = 0;
  for (const from of owned(g, g.turn)) {
    const spare = g.patches[from].squad.length - 1;
    for (const to of moveTargets(g, from)) {
      const gain = threat(g, to) - g.patches[to].squad.length - (threat(g, from) - g.patches[from].squad.length);
      const inland = threat(g, from) === 0 && threat(g, to) > 0;
      if (!inland && gain * animal.caution < 2) continue;
      const count = Math.min(inland ? spare : Math.ceil(spare / 2), MAX_SQUAD - g.patches[to].squad.length);
      const value = gain + (inland ? 4 : 0);
      if (count > 0 && value > need) { need = value; best = { type: 'move', from, to, count }; }
    }
  }
  return best;
}

/** Calls a helper when it could swing a close fight or help spell with every letter. */
export const wantsHelper = (mine: number, theirs: number): boolean =>
  mine === 1 || mine === MAX_SQUAD - 1 || Math.abs(mine - theirs) <= 2;
