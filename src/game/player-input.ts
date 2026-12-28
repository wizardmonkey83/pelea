import { plain } from '../core/words.ts';
import type { Action } from './base-scene.ts';
import { seats } from './controllers.ts';

export type HandAction = 'left' | 'right' | 'pick' | 'undo' | 'mix' | 'submit' | 'quit';
export interface Move { player: number; action?: HandAction; letter?: string }

// Two people on one keyboard, used only when neither holds a controller.
const SPLIT: Record<string, [number, HandAction]> = {
  KeyA: [0, 'left'], KeyD: [0, 'right'], KeyW: [0, 'pick'], KeyS: [0, 'undo'], KeyQ: [0, 'mix'], KeyE: [0, 'submit'], Escape: [0, 'quit'],
  ArrowLeft: [1, 'left'], ArrowRight: [1, 'right'], ArrowUp: [1, 'pick'], ArrowDown: [1, 'undo'], ShiftRight: [1, 'mix'], Enter: [1, 'submit'], Backspace: [1, 'quit'],
};
const SOLO: Record<string, HandAction> = {
  Backspace: 'undo', ' ': 'mix', Enter: 'submit', ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'pick', ArrowDown: 'undo', Escape: 'quit',
};
const PAD: Partial<Record<Action, HandAction>> = { left: 'left', right: 'right', ok: 'pick', up: 'pick', back: 'undo', down: 'undo', alt: 'mix', submit: 'submit', menu: 'quit' };

export function keyMove(e: KeyboardEvent): Move | null {
  if (seats.split) {
    const hit = SPLIT[e.code];
    return hit && (!e.repeat || hit[1] === 'left' || hit[1] === 'right') ? { player: hit[0], action: hit[1] } : null;
  }
  const player = seats.typist;
  const key = plain(e.key.toLowerCase());
  // Where a Spanish keyboard has its Ñ, other keyboards have a semicolon.
  const letter = /^[a-zñ]$/.test(key) ? key : e.code === 'Semicolon' ? 'ñ' : null;
  if (letter && !e.ctrlKey && !e.metaKey && !e.altKey) return e.repeat ? null : { player, letter };
  const action = SOLO[e.key];
  return action && !(e.repeat && (action === 'submit' || action === 'quit' || action === 'pick' || action === 'mix')) ? { player, action } : null;
}

export function padMove(a: Action, pad: number): Move | null {
  const action = PAD[a], player = seats.playerOf(pad);
  return pad >= 0 && action && player >= 0 ? { player, action } : null;
}
