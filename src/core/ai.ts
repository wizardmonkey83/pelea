import type { Animal, Skill } from './animals.ts';
import { MAX_SQUAD, NO_ANSWER, moveTargets, owned, targets, type Answer, type Conquest } from './conquest.ts';
import type { Rng } from './rng.ts';
import { RACK_SIZE, type Candidate, type Lexicon } from './words.ts';

const noticeChance = (animal: Animal, skill: Skill, length: number): number =>
  Math.min(0.95, skill.notice * animal.wit * skill.falloff ** (length - 4));

/** Runs down the best words it knows and plays the first one it happens to notice. */
export function chooseWord<T extends Candidate>(known: T[], animal: Animal, skill: Skill, rng: Rng): T | null {
  const usable = known.filter((c) => c.tier <= skill.maxTier);
  return usable.find((c) => rng() < noticeChance(animal, skill, c.word.length)) ?? usable.at(-1) ?? null;
}

export function answerBattle(lex: Lexicon, rack: string, squad: number, animal: Animal, skill: Skill, rng: Rng): Answer {
  if (squad < 2) return NO_ANSWER;
  const choice = chooseWord(lex.solve(rack, squad), animal, skill, rng);
  if (!choice) return NO_ANSWER;
  const timeMs = skill.thinkMs * animal.pace * (0.6 + rng() * 0.8) * (0.55 + choice.word.length * 0.09);
  return { word: choice.word, score: choice.score, timeMs, solvedAll: choice.word.length === RACK_SIZE };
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
      const value = chance + streak - exposed * 0.12 * animal.caution + g.patches[to].squad.length * 0.03 + rng() * 0.1;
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
