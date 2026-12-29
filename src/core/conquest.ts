import { shuffle, type Rng } from './rng.ts';

export const MAX_SQUAD = 8;
export const BASKET_SIZE = 60;
export const CAPTURE_BERRIES = 6;
export const MAX_STRIKES = 3;
/** Extra animals per place in the turn order. */
export const lateStart = (playerCount: number): number => [0, 0, 4, 1, 0.3][playerCount];

/** A squad is a list of animals, each stored as the player it was born to; recruits keep their old look. */
export interface Patch { owner: number; squad: number[]; tired: boolean }
export interface Player { berries: number; helpers: number; words: number; bestWord: string; bestScore: number }
export interface Stampede { patch: number; wins: number }
export interface Conquest {
  patches: Patch[]; neighbours: number[][]; players: Player[];
  turn: number; round: number; stampede: Stampede | null; winner: number | null;
}
export interface Answer { word: string; score: number; timeMs: number; solvedAll: boolean }
export interface BattleResult {
  winner: 'attacker' | 'defender'; recruits: number; stampedeBonus: number; stampedeLost: boolean;
  /** Helpers earned by each side from a full basket or a solved rack. */
  helpersEarned: { attacker: number; defender: number };
}

export const NO_ANSWER: Answer = { word: '', score: 0, timeMs: Infinity, solvedAll: false };

export function newConquest(neighbours: number[][], playerCount: number, rng: Rng): Conquest {
  const n = neighbours.length;
  // Everyone gets the same set of squad sizes, shuffled onto different ground.
  const sizes = Array.from({ length: Math.ceil(n / playerCount) }, (_, i) => 2 + (i % 3));
  const patches: Patch[] = neighbours.map(() => ({ owner: 0, squad: [], tired: false }));
  shuffle(patches.map((_, i) => i), rng).forEach((patch, i) => {
    const owner = i % playerCount;
    const size = sizes[Math.floor(i / playerCount)];
    patches[patch] = { owner, squad: new Array(size).fill(owner), tired: false };
  });
  // Going later is harder, so later players start with a few extra animals on their smallest patches.
  for (let p = 1; p < playerCount; p++) {
    const mine = patches.filter((x) => x.owner === p).sort((a, b) => a.squad.length - b.squad.length);
    for (let i = 0; i < p * lateStart(playerCount); i++) mine[i % mine.length].squad.push(p);
  }
  return {
    patches, neighbours, turn: 0, round: 1, stampede: null, winner: null,
    players: Array.from({ length: playerCount }, () => ({ berries: 0, helpers: 0, words: 0, bestWord: '', bestScore: 0 })),
  };
}

export const owned = (g: Conquest, player: number): number[] =>
  g.patches.flatMap((p, i) => (p.owner === player ? [i] : []));

export function targets(g: Conquest, from: number): number[] {
  const p = g.patches[from];
  if (g.winner !== null || p.owner !== g.turn || p.squad.length < 2 || p.tired) return [];
  return g.neighbours[from].filter((n) => g.patches[n].owner !== g.turn);
}

export function moveTargets(g: Conquest, from: number): number[] {
  const p = g.patches[from];
  if (g.winner !== null || p.owner !== g.turn || p.squad.length < 2 || p.tired) return [];
  return g.neighbours[from].filter((n) => g.patches[n].owner === g.turn && g.patches[n].squad.length < MAX_SQUAD);
}

export function moveSquad(g: Conquest, from: number, to: number, count: number): number {
  if (!moveTargets(g, from).includes(to)) throw new Error('Illegal move');
  const a = g.patches[from], b = g.patches[to];
  const n = Math.min(count, a.squad.length - 1, MAX_SQUAD - b.squad.length);
  if (n <= 0) return 0;
  b.squad.push(...a.squad.splice(-n));
  a.tired = b.tired = true;
  if (g.stampede?.patch === from) g.stampede.patch = to;
  return n;
}

export const canCallHelper = (g: Conquest, patch: number): boolean =>
  g.players[g.patches[patch].owner].helpers > 0 && g.patches[patch].squad.length < MAX_SQUAD;

export function callHelper(g: Conquest, patch: number): void {
  if (!canCallHelper(g, patch)) throw new Error('No helper available');
  const p = g.patches[patch];
  g.players[p.owner].helpers--;
  p.squad.push(p.owner);
}

/** A lone animal cannot spell a two-letter word, so its patch falls without a word battle. */
export const isWalkover = (g: Conquest, to: number): boolean => g.patches[to].squad.length < 2;

export function attackerWins(a: Answer, d: Answer): boolean {
  if (a.score !== d.score) return a.score > d.score;
  return a.score > 0 && a.timeMs < d.timeMs;
}

/** Two times in seconds, faster first, with just enough decimals to tell them apart. Null if they are the same to the millisecond. */
export function raceTimes(a: number, b: number): [fast: string, slow: string] | null {
  for (const digits of [1, 2, 3]) {
    const [fast, slow] = [Math.min(a, b), Math.max(a, b)].map((ms) => (ms / 1000).toFixed(digits));
    if (fast !== slow) return [fast, slow];
  }
  return null;
}

function reward(player: Player, answer: Answer, extra: number): number {
  let earned = 0;
  if (answer.score > 0) {
    player.words++;
    if (answer.score > player.bestScore) { player.bestWord = answer.word; player.bestScore = answer.score; }
  }
  player.berries += answer.score + extra;
  while (player.berries >= BASKET_SIZE) { player.berries -= BASKET_SIZE; earned++; }
  if (answer.solvedAll) earned++;
  player.helpers += earned;
  return earned;
}

/** A word made while other animals fight: it earns berries like any other. Returns helpers earned. */
export const forage = (g: Conquest, player: number, answer: Answer): number => reward(g.players[player], answer, 0);

export function resolveBattle(g: Conquest, from: number, to: number, a: Answer, d: Answer): BattleResult {
  if (!targets(g, from).includes(to)) throw new Error('Illegal attack');
  const attacker = g.patches[from], defender = g.patches[to];
  const aPlayer = g.players[attacker.owner], dPlayer = g.players[defender.owner];
  const won = isWalkover(g, to) || attackerWins(a, d);
  const gap = won ? defender.squad.length - attacker.squad.length : attacker.squad.length - defender.squad.length;
  const wanted = Math.max(0, gap);
  let recruits: number, stampedeBonus = 0, stampedeLost = false;

  if (won) {
    const marching = attacker.squad.splice(1);
    recruits = Math.min(wanted, MAX_SQUAD - marching.length);
    marching.push(...defender.squad.slice(0, recruits));
    g.patches[to] = { owner: attacker.owner, squad: marching, tired: false };
    const wins = g.stampede?.patch === from ? g.stampede.wins + 1 : 1;
    // Only one squad can stampede at a time; keep whichever run is longer.
    if (!g.stampede || g.stampede.patch === from || wins > g.stampede.wins) g.stampede = { patch: to, wins };
    stampedeBonus = g.stampede.patch === to ? stampedeAnimals(g) : 0;
  } else {
    const fallen = attacker.squad.splice(1);
    recruits = Math.min(wanted, MAX_SQUAD - defender.squad.length, fallen.length);
    defender.squad.push(...fallen.slice(0, recruits));
    if (g.stampede?.patch === from) { stampedeLost = stampedeAnimals(g) > 0; g.stampede = null; }
  }

  const helpersEarned = {
    attacker: reward(aPlayer, a, won ? CAPTURE_BERRIES : 0),
    defender: reward(dPlayer, d, 0),
  };
  const owner = g.patches[0].owner;
  if (g.patches.every((p) => p.owner === owner)) g.winner = owner;
  return { winner: won ? 'attacker' : 'defender', recruits, stampedeBonus, stampedeLost, helpersEarned };
}

/** One extra animal for each win after the first, paid out when the turn ends. */
export const stampedeAnimals = (g: Conquest): number => Math.max(0, (g.stampede?.wins ?? 1) - 1);

export function endTurn(g: Conquest): { grown: number[]; stampede: number } {
  const player = g.turn;
  const grown: number[] = [];
  let bonus = stampedeAnimals(g);
  const paid = { stampede: 0 };
  if (g.stampede && bonus) {
    // Overflow spills into friendly neighbours.
    const home = g.stampede.patch;
    for (const i of [home, ...g.neighbours[home]]) {
      const p = g.patches[i];
      while (bonus > 0 && p.owner === player && p.squad.length < MAX_SQUAD) { p.squad.push(player); bonus--; paid.stampede++; }
    }
  }
  g.patches.forEach((p, i) => {
    if (p.owner === player && p.squad.length < MAX_SQUAD) { p.squad.push(player); grown.push(i); }
    p.tired = false;
  });
  g.stampede = null;
  do {
    g.turn = (g.turn + 1) % g.players.length;
    if (g.turn === 0) g.round++;
  } while (g.winner === null && owned(g, g.turn).length === 0);
  return { grown, stampede: paid.stampede };
}

export const hasActions = (g: Conquest): boolean =>
  owned(g, g.turn).some((i) => targets(g, i).length > 0 || moveTargets(g, i).length > 0);
