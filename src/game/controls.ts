import type { Device } from './controllers.ts';

/** Buttons to press, then what they do. Fixed for now: players cannot change them. */
export type Hint = [keys: string[], does: string];

export const SPELL: Record<Device, Hint[]> = {
  pad: [[['Stick'], 'Move'], [['A'], 'Pick'], [['B'], 'Undo'], [['X'], 'Shuffle'], [['Y'], 'Play']],
  keys: [[['Letters'], 'Type'], [['Backspace'], 'Undo'], [['Space'], 'Shuffle'], [['Enter'], 'Play']],
  left: [[['A', 'D'], 'Move'], [['W'], 'Pick'], [['S'], 'Undo'], [['Q'], 'Shuffle'], [['E'], 'Play']],
  right: [[['Left', 'Right'], 'Move'], [['Up'], 'Pick'], [['Down'], 'Undo'], [['R Shift'], 'Shuffle'], [['Enter'], 'Play']],
};
const onPad = (d: Device) => d === 'pad';
export const mapHints = (d: Device): Hint[] => (onPad(d)
  ? [[['Stick'], 'Move'], [['A'], 'Select'], [['B'], 'Back'], [['Y'], 'End turn'], [['Start'], 'Pause']]
  : [[['Arrows'], 'Move'], [['Enter'], 'Select'], [['Esc'], 'Back'], [['E'], 'End turn'], [['P'], 'Pause']]);
export const menuHints = (d: Device): Hint[] => (onPad(d)
  ? [[['Stick'], 'Move and change'], [['A'], 'Select'], [['Start'], 'Start game']]
  : [[['Arrows'], 'Move and change'], [['Enter'], 'Select'], [['P'], 'Start game']]);
export const dialogHints = (d: Device): Hint[] => (onPad(d) ? [[['A'], 'Choose'], [['B'], 'Back']] : [[['Enter'], 'Choose'], [['Esc'], 'Back']]);
export const okHint = (d: Device, does: string): Hint => [[onPad(d) ? 'A' : 'Enter'], does];
export const quitHint = (d: Device, does: string): Hint => [[onPad(d) ? 'Start' : 'Esc'], does];

/** Rows of the controls panel: action, controller, keyboard, then each half of a shared keyboard. */
export const CONTROLS: { title: string; rows: [string, string[], string[], string[], string[]][] }[] = [
  { title: 'Spelling', rows: [
    ['Move along letters', ['Stick', 'D-pad'], ['Left', 'Right'], ['A', 'D'], ['Left', 'Right']],
    ['Pick a letter', ['A'], ['Letters'], ['W'], ['Up']],
    ['Undo', ['B'], ['Backspace'], ['S'], ['Down']],
    ['Shuffle', ['X'], ['Space'], ['Q'], ['R Shift']],
    ['Play word', ['Y'], ['Enter'], ['E'], ['Enter']],
  ] },
  { title: 'Map and menus', rows: [
    ['Move', ['Stick', 'D-pad'], ['Arrows'], [], []],
    ['Select', ['A'], ['Enter'], [], []],
    ['Back', ['B'], ['Esc'], [], []],
    ['End turn', ['Y'], ['E'], [], []],
    ['Pause, leave or give up', ['Start'], ['Esc'], [], []],
  ] },
];
