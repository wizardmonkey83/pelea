/** Pelea's own tunes, as eight-bar loops of eighth notes. "-" holds the note before it and "." rests. */
export interface Tune { bpm: number; wave: OscillatorType; drums: boolean; chords: string[]; lead: string[] }

export const TUNES = {
  menu: {
    bpm: 112, wave: 'square', drums: true,
    chords: ['C', 'Am', 'F', 'G', 'C', 'Am', 'F', 'G'],
    lead: [
      'E5 G5 A5 G5 E5 D5 C5 .', 'A4 C5 E5 D5 C5 A4 . .', 'F5 . A5 G5 F5 D5 C5 .', 'D5 . G5 F5 E5 D5 B4 .',
      'C5 E5 G5 C6 B5 G5 E5 .', 'A5 G5 E5 C5 D5 E5 . .', 'F5 A5 C6 A5 G5 F5 D5 .', 'G5 . B4 D5 C5 - - .',
    ],
  },
  map: {
    bpm: 88, wave: 'triangle', drums: false,
    chords: ['Am', 'G', 'F', 'Em', 'Am', 'C', 'D', 'Em'],
    lead: [
      'A4 - C5 - E5 - - .', 'D5 - B4 - G4 - - .', 'C5 - A4 - F4 - A4 .', 'B4 - - - E4 - G4 .',
      'A4 - E5 - G5 - E5 .', 'E5 - D5 - C5 - - .', 'F#4 - A4 - D5 - F#5 .', 'E5 - - - B4 - - .',
    ],
  },
  battle: {
    bpm: 144, wave: 'square', drums: true,
    chords: ['Dm', 'Dm', 'A#', 'C', 'Dm', 'F', 'Gm', 'A'],
    lead: [
      'D5 . D5 F5 . E5 D5 .', 'A4 . D5 . F5 E5 D5 C5', 'A#4 . D5 F5 . D5 A#4 .', 'C5 . E5 G5 . E5 C5 .',
      'D5 F5 A5 . G5 F5 E5 D5', 'C5 F5 A5 . C6 A5 F5 .', 'G5 . A#5 A5 G5 F5 E5 D5', 'C#5 E5 A5 . G5 E5 C#5 .',
    ],
  },
} satisfies Record<string, Tune>;
export type TuneName = keyof typeof TUNES;

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** MIDI number of a note such as "F#4"; NaN if it is not one. */
export function midi(note: string): number {
  const [, name, octave] = /^([A-G]#?)(\d)$/.exec(note) ?? [];
  return name ? NAMES.indexOf(name) + 12 * (Number(octave) + 1) : NaN;
}
/** Root, third and fifth of a chord such as "C" or "Am", around the octave below middle C. */
export function triad(chord: string): number[] {
  const minor = chord.endsWith('m'), root = midi(`${minor ? chord.slice(0, -1) : chord}3`);
  return [root, root + (minor ? 3 : 4), root + 7];
}
export const hertz = (n: number): number => 440 * 2 ** ((n - 69) / 12);
