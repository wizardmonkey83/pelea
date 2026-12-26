export interface Animal {
  id: 'lion' | 'croc' | 'penguin' | 'bear' | 'toucan' | 'fennec'; name: string; title: string; blurb: string;
  colour: number; dark: number;
  /** Win chance this animal wants before it attacks: lower is braver. */
  nerve: number;
  /** Multiplies thinking time. */
  pace: number;
  /** How much it values shoring up weak borders. */
  caution: number;
  /** Multiplies the chance of noticing each word. */
  wit: number;
}

export const ANIMALS: Animal[] = [
  {
    id: 'lion', name: 'Brasa', title: 'the Lion', colour: 0xe8892b, dark: 0x9c4a1c,
    blurb: 'Quick, proud and always itching for a fight.', nerve: 0.42, pace: 0.8, caution: 0.4, wit: 1.1,
  },
  {
    id: 'croc', name: 'Cieno', title: 'the Crocodile', colour: 0x3fa66b, dark: 0x1f6247,
    blurb: 'Waits in the shallows until your border looks weak.', nerve: 0.5, pace: 1.1, caution: 0.6, wit: 1.6,
  },
  {
    id: 'penguin', name: 'Escarcha', title: 'the Penguin', colour: 0x3f7fd0, dark: 0x274a86,
    blurb: 'Snaps up short words before you have blinked.', nerve: 0.45, pace: 0.6, caution: 0.6, wit: 0.85,
  },
  {
    id: 'bear', name: 'Tempano', title: 'the Polar Bear', colour: 0x9fb4cc, dark: 0x4b5f7c,
    blurb: 'Slow to start. Very hard to stop.', nerve: 0.52, pace: 1.4, caution: 0.7, wit: 2,
  },
  {
    id: 'toucan', name: 'Mango', title: 'the Toucan', colour: 0xb558c4, dark: 0x693078,
    blurb: 'Loud, reckless and surprisingly well read.', nerve: 0.38, pace: 0.9, caution: 0.2, wit: 1.35,
  },
  {
    id: 'fennec', name: 'Duna', title: 'the Fennec Fox', colour: 0xe0566f, dark: 0x8a2f4a,
    blurb: 'Listens, plans, then strikes the weakest spot.', nerve: 0.48, pace: 1, caution: 0.8, wit: 1.4,
  },
];

export interface Skill {
  id: string; name: string;
  /** Rarest word tier it knows. */
  maxTier: number;
  /** Chance of noticing a four-letter word it knows, and how that falls for each extra letter. */
  notice: number; falloff: number;
  /** Base thinking time in ms. */
  thinkMs: number;
}

export const SKILLS: Skill[] = [
  { id: 'cub', name: 'Cub', maxTier: 2, notice: 0.035, falloff: 0.6, thinkMs: 15000 },
  { id: 'scrapper', name: 'Scrapper', maxTier: 3, notice: 0.06, falloff: 0.7, thinkMs: 11500 },
  { id: 'alpha', name: 'Alpha', maxTier: 4, notice: 0.12, falloff: 0.8, thinkMs: 8500 },
];
