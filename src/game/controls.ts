/** Rows of the controls panel: action, controller, keyboard, then each half of a shared keyboard. Fixed for now: players cannot change them. */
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
    ['Pause or leave', ['Start'], ['Esc'], ['Esc'], []],
    ['Give up a battle', ['Start'], ['Esc'], ['Esc'], ['Backspace']],
  ] },
];
