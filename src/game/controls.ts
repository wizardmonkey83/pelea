import type { Text } from './text.ts';

type Does = keyof Text['does'];
/** Rows of the controls panel: action, controller, keyboard, then each half of a shared keyboard. Fixed for now: players cannot change them. */
export const CONTROLS: { title: Does; rows: [Does, string[], string[], string[], string[]][] }[] = [
  { title: 'spelling', rows: [
    ['along', ['Stick', 'D-pad'], ['Left', 'Right'], ['A', 'D'], ['Left', 'Right']],
    ['pick', ['A'], ['Letters'], ['W'], ['Up']],
    ['undo', ['B'], ['Backspace'], ['S'], ['Down']],
    ['mix', ['X'], ['Space'], ['Q'], ['R Shift']],
    ['submit', ['Y'], ['Enter'], ['E'], ['Enter']],
  ] },
  { title: 'menus', rows: [
    ['move', ['Stick', 'D-pad'], ['Arrows'], [], []],
    ['select', ['A'], ['Enter'], [], []],
    ['back', ['B'], ['Esc'], [], []],
    ['end', ['Y'], ['E'], [], []],
    ['pause', ['Start'], ['Esc'], ['Esc'], []],
    ['quit', ['Start'], ['Esc'], ['Esc'], ['Backspace']],
  ] },
];
