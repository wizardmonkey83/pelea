import { pads, type Action } from './base-scene.ts';

export type HandAction = 'left' | 'right' | 'pick' | 'undo' | 'mix' | 'submit';
export interface Move { player: number; action?: HandAction; letter?: string }

// Two people on one keyboard, used only when no controller is connected.
const SPLIT: Record<string, [number, HandAction]> = {
  KeyA: [0, 'left'], KeyD: [0, 'right'], KeyW: [0, 'pick'], KeyS: [0, 'undo'], KeyQ: [0, 'mix'], KeyE: [0, 'submit'],
  ArrowLeft: [1, 'left'], ArrowRight: [1, 'right'], ArrowUp: [1, 'pick'], ArrowDown: [1, 'undo'], ShiftRight: [1, 'mix'], Enter: [1, 'submit'],
};
const SOLO: Record<string, HandAction> = {
  Backspace: 'undo', ' ': 'mix', Enter: 'submit', ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'pick', ArrowDown: 'undo',
};
const PAD: Partial<Record<Action, HandAction>> = { left: 'left', right: 'right', ok: 'pick', up: 'pick', back: 'undo', down: 'undo', alt: 'mix', submit: 'submit' };

export function keyMove(e: KeyboardEvent, duo: boolean): Move | null {
  if (duo && pads().length === 0) {
    const hit = SPLIT[e.code];
    return hit && (!e.repeat || hit[1] === 'left' || hit[1] === 'right') ? { player: hit[0], action: hit[1] } : null;
  }
  // One typist: the only player, or player 1 when player 2 holds the controller.
  if (/^[a-z]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) return e.repeat ? null : { player: 0, letter: e.key.toLowerCase() };
  const action = SOLO[e.key];
  return action && !(e.repeat && (action === 'submit' || action === 'pick' || action === 'mix')) ? { player: 0, action } : null;
}

export const padPlayer = (pad: number, duo: boolean): number => (!duo ? 0 : pads().length >= 2 ? pad : 1);

export function padMove(a: Action, pad: number, duo: boolean): Move | null {
  const action = PAD[a], player = padPlayer(pad, duo);
  return pad >= 0 && action && player < 2 ? { player, action } : null;
}

const TYPE_HELP = 'Type letters   Enter: play   Space: shuffle   Backspace: undo';
const PAD_HELP = 'A: pick   B: undo   X: shuffle   Y: play';

export function controlsFor(player: number, duo: boolean): string {
  const count = pads().length;
  if (!duo) return count ? `${TYPE_HELP}\nController   ${PAD_HELP}` : TYPE_HELP;
  if (count >= 2) return PAD_HELP;
  if (count === 1) return player === 0 ? TYPE_HELP : PAD_HELP;
  return player === 0 ? 'A/D: move   W: pick   S: undo   Q: shuffle   E: play' : 'Left/Right: move   Up: pick   Down: undo\nRight Shift: shuffle   Enter: play';
}
