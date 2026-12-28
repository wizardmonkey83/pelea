export interface Animal {
  id: 'lion' | 'croc' | 'penguin' | 'bear' | 'toucan' | 'fennec'; name: string; title: string; blurb: string;
  colour: number; dark: number;
  /** How clever it is as a rival. The word settings below rise with it. */
  iq: number;
  /** Rarest word tier it knows, from 1 (everyday) to 8 (the whole dictionary). */
  maxTier: number;
  /** The longest word it ever tries. */
  longest: number;
  /** Always uses every letter its squad allows when a word does. The chances below then only decide how good a word. */
  thorough?: boolean;
  /** Chance of noticing a four-letter word it knows, and how that falls for each extra letter. */
  notice: number; falloff: number;
  /** Base thinking time in ms. */
  thinkMs: number;
  /** Win chance this animal wants before it attacks: lower is braver. */
  nerve: number;
  /** How much it values shoring up weak borders. */
  caution: number;
  /** How much of its choice of target is down to chance. */
  whim: number;
}

/** From the simplest rival to the cleverest. */
export const ANIMALS: Animal[] = [
  {
    id: 'penguin', name: 'Escarcha', title: 'the Penguin', colour: 0x3f7fd0, dark: 0x274a86, iq: 70,
    blurb: 'Loves short words. Easily distracted by fish.', maxTier: 2, longest: 4, notice: 0.04, falloff: 0.55, thinkMs: 16000, nerve: 0.45, caution: 0.1, whim: 0.8,
  },
  {
    id: 'lion', name: 'Brasa', title: 'the Lion', colour: 0xe8892b, dark: 0x9c4a1c, iq: 85,
    blurb: 'Proud and always itching for a fight. Thinks later.', maxTier: 2, longest: 5, notice: 0.07, falloff: 0.65, thinkMs: 14500, nerve: 0.42, caution: 0.2, whim: 0.5,
  },
  {
    id: 'bear', name: 'Tempano', title: 'the Polar Bear', colour: 0x9fb4cc, dark: 0x4b5f7c, iq: 100,
    blurb: 'Slow to start, but knows plenty of solid words.', maxTier: 3, longest: 6, notice: 0.095, falloff: 0.72, thinkMs: 13000, nerve: 0.5, caution: 0.6, whim: 0.2,
  },
  {
    id: 'toucan', name: 'Mango', title: 'the Toucan', colour: 0xb558c4, dark: 0x693078, iq: 115,
    blurb: 'Loud, reckless and surprisingly well read.', maxTier: 4, longest: 7, notice: 0.2, falloff: 0.85, thinkMs: 11000, nerve: 0.38, caution: 0.4, whim: 0.15,
  },
  {
    id: 'fennec', name: 'Duna', title: 'the Fennec Fox', colour: 0xe0566f, dark: 0x8a2f4a, iq: 130,
    blurb: 'Listens, plans, then finds the long word.', maxTier: 5, longest: 8, notice: 0.3, falloff: 0.86, thinkMs: 9000, nerve: 0.46, caution: 0.8, whim: 0.08,
  },
  {
    id: 'croc', name: 'Cieno', title: 'the Crocodile', colour: 0x3fa66b, dark: 0x1f6247, iq: 150,
    blurb: 'Ancient, patient, and has read the whole dictionary.', maxTier: 8, longest: 8, thorough: true, notice: 0.4, falloff: 1, thinkMs: 7500, nerve: 0.42, caution: 0.9, whim: 0.03,
  },
];
