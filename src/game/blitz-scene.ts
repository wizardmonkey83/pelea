import type Phaser from 'phaser';
import { BLITZ_MS, Blitz, blitzPause } from '../core/blitz.ts';
import { BaseScene, pads, type Action } from './base-scene.ts';
import { Hand } from './hand.ts';
import { play } from './sfx.ts';
import { shared, type MatchSetup } from './state.ts';
import { C, H, W, button, hex, label } from './theme.ts';

const LOCK_MS = 900;
const X = [W / 4, (W * 3) / 4];
type HandAction = 'left' | 'right' | 'pick' | 'undo' | 'mix' | 'submit';
// Keyboard sharing, used only when no controller is connected.
const SPLIT: Record<string, [number, HandAction]> = {
  KeyA: [0, 'left'], KeyD: [0, 'right'], KeyW: [0, 'pick'], KeyS: [0, 'undo'], KeyQ: [0, 'mix'], KeyE: [0, 'submit'],
  ArrowLeft: [1, 'left'], ArrowRight: [1, 'right'], ArrowUp: [1, 'pick'], ArrowDown: [1, 'undo'], ShiftRight: [1, 'mix'], Enter: [1, 'submit'],
};
const PAD: Partial<Record<Action, HandAction>> = { left: 'left', right: 'right', ok: 'pick', back: 'undo', alt: 'mix', submit: 'submit' };

export class BlitzScene extends BaseScene {
  private setup!: MatchSetup & { duo: boolean };
  private blitz!: Blitz;
  private hands: Hand[] = [];
  private playing = false;
  private endsAt = 0;
  private lastBeep = 0;
  private clock!: Phaser.GameObjects.Text;
  private totals: Phaser.GameObjects.Text[] = [];
  private lists: Phaser.GameObjects.Text[] = [];
  private notes: Phaser.GameObjects.Text[] = [];
  private legends: Phaser.GameObjects.Text[] = [];

  constructor() { super('blitz'); }
  init(data: MatchSetup & { duo: boolean }): void { this.setup = data; }

  create(): void {
    this.setupInput();
    this.hands = []; this.totals = []; this.lists = []; this.notes = []; this.legends = []; this.playing = false; this.lastBeep = 0;
    const { human, rival, duo } = this.setup;
    this.blitz = new Blitz(shared.lex, shared.lex.dealRack(Math.random, 40));
    [human, rival].forEach((a, i) => {
      this.add.rectangle(X[i], H / 2, W / 2, H, a.dark);
      this.add.image(X[i] + (i ? 330 : -330), 130, a.id).setScale(8).setFlipX(i === 1);
      label(this, X[i], 80, duo ? `Player ${i + 1}: ${a.name}` : i ? a.name : `${a.name} (you)`, 38);
      this.totals.push(label(this, X[i], 156, '0', 88, C.gold));
      this.notes.push(label(this, X[i], 676, '', 32, C.gold));
      this.lists.push(label(this, X[i], 250, '', 30).setOrigin(0.5, 0).setLineSpacing(4));
      this.legends.push(label(this, X[i], 985, '', 24));
    });
    this.add.rectangle(W / 2, H / 2, 10, H, C.gold);
    this.add.rectangle(W / 2, 96, 170, 120, C.night).setStrokeStyle(8, C.gold);
    this.clock = label(this, W / 2, 94, '30', 78);
    let n = 3;
    const text = label(this, W / 2, H / 2, '3', 220, C.gold).setStroke(hex(C.ink), 20).setDepth(10);
    this.time.addEvent({ delay: 700, repeat: 2, callback: () => {
      n--; play('tick');
      if (n > 0) text.setText(`${n}`); else { text.destroy(); this.begin(); }
    } });
  }

  private begin(): void {
    const { duo } = this.setup;
    this.hands = (duo ? [0, 1] : [0]).map((i) => new Hand(this, X[i], 880, 764, this.blitz.rack, 8, true));
    this.hands.forEach((h) => { h.enabled = true; });
    this.playing = true; this.endsAt = this.time.now + BLITZ_MS;
    if (!duo) {
      button(this, X[0] - 150, 1040, 260, 'Shuffle', () => this.act(0, 'mix'), C.panelLight).setScale(0.8);
      button(this, X[0] + 150, 1040, 260, 'Claim', () => this.act(0, 'submit')).setScale(0.8);
      this.add.image(X[1], 850, this.setup.rival.id).setScale(14).setFlipX(true);
      this.rivalLater();
    }
  }

  private rivalLater(): void {
    const { rival, skill } = this.setup;
    this.time.delayedCall(blitzPause(rival, skill, Math.random), () => {
      if (!this.playing) return;
      const word = this.blitz.aiWord(rival, skill, Math.random);
      if (word) { this.blitz.submit(1, word); this.notes[1].setText(`${word.toUpperCase()}!`); this.paint(); }
      this.rivalLater();
    });
  }

  update(time: number): void {
    this.pollPads(time);
    if (!this.playing) return;
    const left = Math.max(0, this.endsAt - this.time.now), secs = Math.ceil(left / 1000);
    this.clock.setText(`${secs}`).setColor(hex(secs <= 5 ? C.red : C.cream));
    if (secs <= 5 && secs !== this.lastBeep) { this.lastBeep = secs; play('hurry'); }
    const count = pads().length;
    const keys = 'Type letters   Enter: claim   Space: shuffle   Backspace: undo', pad = 'A: pick   B: undo   X: shuffle   Y: claim';
    this.legends[0].setText(!this.setup.duo ? (count ? `${keys}\nController   ${pad}` : keys) : count >= 2 ? pad : count === 1 ? keys : 'A/D: move   W: pick   S: undo   Q: shuffle   E: claim');
    if (this.setup.duo) this.legends[1].setText(count >= 1 ? pad : 'Left/Right: move   Up: pick   Down: undo   R-Shift: shuffle   Enter: claim');
    if (left === 0) this.finish();
  }

  protected onKey(e: KeyboardEvent): boolean {
    if (e.key === 'Escape') { this.quit(); return true; }
    if (!this.playing) return false;
    if (this.setup.duo && pads().length === 0) {
      const hit = SPLIT[e.code];
      if (hit && (!e.repeat || hit[1] === 'left' || hit[1] === 'right')) this.act(...hit);
      return true;
    }
    if (/^[a-z]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { if (!e.repeat) this.hands[0].type(e.key.toLowerCase()); return true; }
    const action = ({ Backspace: 'undo', ' ': 'mix', Enter: 'submit', ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'pick', ArrowDown: 'undo' } as Record<string, HandAction>)[e.key];
    if (action && !(e.repeat && action === 'submit')) this.act(0, action);
    return true;
  }

  protected onAction(a: Action, pad: number): void {
    if (a === 'menu') { this.quit(); return; }
    if (!this.playing || pad < 0) return;
    // With one controller in a two-player game, player 1 types and player 2 holds the pad.
    const player = !this.setup.duo ? 0 : pads().length >= 2 ? pad : 1;
    const action = PAD[a];
    if (action && player < 2) this.act(player, action);
  }

  private act(player: number, action: HandAction): void {
    const hand = this.hands[player];
    if (!hand || !this.playing) return;
    if (action === 'left' || action === 'right') hand.move(action === 'left' ? -1 : 1);
    if (action === 'pick') hand.pickAtCursor();
    if (action === 'undo') hand.undo();
    if (action === 'mix') hand.mix();
    if (action !== 'submit' || !hand.ready || !hand.word) return;
    const { word } = hand;
    const result = this.blitz.submit(player, word);
    if (result === 'claimed') { hand.clear(); play('good'); this.notes[player].setText(`${word.toUpperCase()}  +${this.blitz.claims.at(-1)!.score}`); } else {
      play('bad'); hand.lock(LOCK_MS);
      this.notes[player].setText(result === 'taken' ? `${word.toUpperCase()} is already taken` : `${word.toUpperCase()} is not a word`);
    }
    this.paint();
  }

  private paint(): void {
    [0, 1].forEach((p) => {
      this.totals[p].setText(`${this.blitz.totals[p]}`);
      const words = this.blitz.claims.filter((c) => c.player === p).reverse().slice(0, 22).map((c) => `${c.word.toUpperCase()} ${c.score}`);
      const rows: string[] = [];
      for (let i = 0; i < words.length; i += 2) rows.push(words.slice(i, i + 2).join('     '));
      this.lists[p].setText(rows.join('\n'));
    });
  }

  private quit(): void {
    this.choose('Leave Blitz?', this.playing ? 'The clock is still running.' : '', ['Keep playing', 'Leave'], (i) => { if (i === 1) this.scene.start('menu'); }, 0);
  }

  private finish(): void {
    this.dialog?.close();
    this.playing = false;
    this.hands.forEach((h) => { h.enabled = false; });
    const { duo, human, rival } = this.setup;
    const { leader, totals, rack } = this.blitz;
    const taken = new Set(this.blitz.claims.map((c) => c.word));
    const missed = shared.lex.solve(rack).find((c) => c.tier <= 4 && !taken.has(c.word));
    const title = leader === null ? "It's a draw!" : duo ? `${[human, rival][leader].name} wins!` : leader === 0 ? 'You win!' : `${rival.name} wins`;
    play(leader === 0 || duo ? 'win' : 'lose');
    // A short pause stops a late button press from skipping the result.
    this.time.delayedCall(700, () => this.choose(title, `${totals[0]} - ${totals[1]}${missed ? `\nNobody found ${missed.word.toUpperCase()} (${missed.score})` : ''}`, ['Rematch', 'Menu'], (i) => (i === 0 ? this.scene.restart(this.setup) : this.scene.start('menu'))));
  }
}
