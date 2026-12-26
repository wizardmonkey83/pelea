import type Phaser from 'phaser';
import { answerBattle, wantsHelper } from '../core/ai.ts';
import {
  MAX_STRIKES, NO_ANSWER, callHelper, canCallHelper, isWalkover, resolveBattle, type Answer, type BattleResult, type Conquest,
} from '../core/conquest.ts';
import { RACK_SIZE, scoreWord } from '../core/words.ts';
import { addBackdrop } from './backdrop.ts';
import { BaseScene, type Action } from './base-scene.ts';
import { Hand } from './hand.ts';
import { seats as padSeats } from './controllers.ts';
import { SPELL, okHint, quitHint } from './controls.ts';
import { keyMove, padMove, type Move } from './player-input.ts';
import { play } from './sfx.ts';
import { shared, type MatchSetup, type Seat } from './state.ts';
import { C, H, W, button, hex, label, panel } from './theme.ts';

const BATTLE_MS = 45_000;
const LOCK_MS = 2000;
const STEP = 96;
const X = [W / 4, (W * 3) / 4];

export interface BattleData extends MatchSetup { g: Conquest; from: number; to: number; done: (r: BattleResult) => void }

/** One half of the screen. Side 0 is the solo player or player 1; side 1 is the rival or player 2. */
interface Side {
  patch: number; seat: Seat; answer: Answer; done: boolean; strikes: number;
  hand: Hand | null; status: Phaser.GameObjects.Text; cards: Phaser.GameObjects.Image[];
}

export class BattleScene extends BaseScene {
  private d!: BattleData;
  private duo = false;
  private sides: Side[] = [];
  private rack = '';
  private phase: 'intro' | 'spell' | 'result' = 'intro';
  private startedAt = 0;
  private lastBeep = 0;
  private closing = false;
  private bar!: Phaser.GameObjects.Rectangle;
  private crowd!: Phaser.GameObjects.Container;
  /** Controls and hints that make way for the result. */
  private tools!: Phaser.GameObjects.Container;
  private result: BattleResult | null = null;

  constructor() { super('battle'); }
  init(data: BattleData): void { this.d = data; }

  private size(patch: number): number { return this.d.g.patches[patch].squad.length; }
  private name(i: number): string { return this.sides[i].seat.animal.name; }

  create(): void {
    this.setupInput();
    const { g, from, to, seats, biome } = this.d;
    this.phase = 'intro'; this.result = null; this.lastBeep = 0; this.closing = false;
    const seatOf = (patch: number) => seats[g.patches[patch].owner];
    this.duo = seatOf(from).human !== null && seatOf(to).human !== null;
    // Player 1 sits on the left in two-player games; otherwise the only person does.
    const left = this.duo ? (seatOf(from).human === 0 ? from : to) : seatOf(from).human !== null ? from : to;

    this.add.zone(W / 2, H / 2, W, H).setInteractive();
    addBackdrop(this, biome);
    panel(this, W / 2, 44, 860, 76, C.panel, C.gold);
    this.add.rectangle(W / 2, 108, W - 204, 40, C.ink);
    this.sides = [left, left === from ? to : from].map((patch, i) => {
      const seat = seatOf(patch);
      panel(this, X[i], 186, 560, 68, seat.animal.dark, seat.animal.colour);
      const who = this.duo ? `P${i + 1} ${seat.animal.name}` : i === 0 ? `${seat.animal.name} (you)` : seat.animal.name;
      label(this, X[i], 184, `${who} ${patch === from ? 'attacks' : 'defends'}`, 34);
      return { patch, seat, answer: NO_ANSWER, done: false, strikes: 0, hand: null, status: label(this, this.duo || i ? X[i] : W / 2, 676, '', 34).setStroke(hex(C.ink), 8), cards: [] };
    });
    if (!this.duo) this.sides[1].status.setPosition(X[1], 252);
    label(this, W / 2, 44, `Battle for ${biome.patches[to].name}`, 48, C.gold);
    this.bar = this.add.rectangle(110, 108, W - 220, 24, C.gold).setOrigin(0, 0.5);
    this.crowd = this.add.container(0, 0);
    this.tools = this.add.container(0, 0);
    this.rack = shared.lex.dealRack(Math.random);

    this.sides.forEach((s, i) => {
      if (s.seat.human === null && canCallHelper(g, s.patch) && wantsHelper(this.size(s.patch), this.size(this.sides[1 - i].patch))) {
        callHelper(g, s.patch); s.status.setText(`${s.seat.animal.name} calls a helper!`);
      }
    });
    this.drawCrowd();
    this.askHelper(0);
  }

  /** Offers each person their helper in turn, then starts the battle. */
  private askHelper(i: number): void {
    if (i > 1) { this.countdown(); return; }
    const s = this.sides[i], { g } = this.d;
    if (s.seat.human === null || !canCallHelper(g, s.patch)) { this.askHelper(i + 1); return; }
    const { helpers } = g.players[g.patches[s.patch].owner];
    this.choose(this.duo ? `Player ${i + 1}: call a helper?` : 'Call a helper?',
      `You have ${helpers}. Helpers add a letter and stay with the squad.\nYour squad: ${this.size(s.patch)}     Rival squad: ${this.size(this.sides[1 - i].patch)}`,
      ['Call helper', 'Save it'], (pick) => {
        if (pick === 0) { callHelper(g, s.patch); play('good'); this.drawCrowd(); }
        this.askHelper(i + 1);
      });
  }

  private drawCrowd(): void {
    this.crowd.removeAll(true);
    this.sides.forEach((s, side) => {
      s.cards = [];
      const { squad } = this.d.g.patches[s.patch];
      squad.forEach((born, i) => {
        const x = X[side] + (i - (squad.length - 1) / 2) * STEP;
        this.crowd.add(this.add.rectangle(x, 527, 78, 12, C.ink, 0.3));
        const img = this.add.image(x, 490, this.d.seats[born].animal.id).setScale(4.5).setFlipX(side === 1);
        this.tweens.add({ targets: img, y: 482, duration: 380, yoyo: true, repeat: -1, delay: i * 70, ease: 'Stepped', easeParams: [2] });
        this.crowd.add(img);
        if (s.seat.human === null) {
          const card = this.add.image(x, 340, 'card-back').setScale(4).setVisible(false);
          s.cards.push(card); this.crowd.add(card);
        }
      });
    });
  }

  private countdown(): void {
    if (isWalkover(this.d.g, this.d.to)) { this.finish(); return; }
    let n = 3;
    const text = label(this, W / 2, 860, '3', 130, C.gold);
    this.time.addEvent({ delay: 600, repeat: 2, callback: () => {
      n--; play('tick');
      if (n > 0) { text.setText(`${n}`); return; }
      text.destroy(); this.begin();
    } });
  }

  private begin(): void {
    this.phase = 'spell'; this.startedAt = this.now;
    this.sides.forEach((s, i) => {
      const limit = this.size(s.patch);
      if (s.seat.human === null) { s.answer = answerBattle(shared.lex, this.rack, limit, s.seat.animal, s.seat.skill, Math.random); return; }
      s.hand = new Hand(this, this.duo ? X[i] : W / 2, 800, 340, this.rack, limit, true);
      s.hand.placeWord(X[i]);
      s.hand.enabled = true;
      s.status.setText(`Use up to ${limit} letters`);
      this.tools.add(this.hints(this.duo ? X[i] : W / 2, 925, (d) => (this.duo ? SPELL[d] : [...SPELL[d], quitHint(d, 'Give up')]), 26, () => padSeats.device(i)).root);
    });
    if (this.duo) { this.tools.add(this.add.rectangle(W / 2, 850, 6, 420, C.panelLight)); return; }
    this.tools.add([
      button(this, W / 2 - 330, 1015, 290, 'Shuffle', () => this.sides[0].hand?.mix(), C.panelLight),
      button(this, W / 2, 1015, 290, 'Play word', () => this.submit(0)),
      button(this, W / 2 + 330, 1015, 290, 'Give up', () => this.giveUp(), C.panelLight),
    ]);
  }

  update(time: number): void {
    this.pollPads(time);
    if (this.phase !== 'spell') return;
    const elapsed = this.now - this.startedAt, left = Math.max(0, BATTLE_MS - elapsed);
    this.bar.setScale(left / BATTLE_MS, 1).setFillStyle(left < 10_000 ? C.red : C.gold);
    this.sides.forEach((s, i) => {
      if (s.done) return;
      if (!s.hand) { if (elapsed >= Math.min(s.answer.timeMs, BATTLE_MS)) this.raiseRival(i); return; }
      if (left === 0) this.lockIn(i, shared.lex.has(s.hand.word) ? s.hand.word : '', BATTLE_MS);
    });
    const waiting = this.sides.some((s) => s.hand && !s.done);
    if (waiting && left > 0 && left < 5000 && Math.ceil(left / 1000) !== this.lastBeep) { this.lastBeep = Math.ceil(left / 1000); play('hurry'); }
  }

  private raiseRival(i: number): void {
    const s = this.sides[i];
    if (s.done) return;
    s.done = true;
    s.cards.forEach((c, k) => { c.setVisible(true).setY(430); this.tweens.add({ targets: c, y: 340, duration: 160, delay: k * 30 }); });
    s.status.setText(`${this.name(i)} is ready!`);
    play('hurry');
    this.settle();
  }

  protected onKey(e: KeyboardEvent): boolean {
    if (this.phase !== 'spell') return false;
    if (e.key === 'Escape') { if (!this.duo) this.giveUp(); return true; }
    const move = keyMove(e);
    if (move) this.act(move);
    return true;
  }

  protected onAction(a: Action, pad: number): void {
    if (this.phase === 'result') { if (a === 'ok') this.leave(); return; }
    if (this.phase !== 'spell') return;
    if (a === 'menu') { if (!this.duo) this.giveUp(); return; }
    const move = padMove(a, pad);
    if (move) this.act(move);
  }

  private act({ player, action, letter }: Move): void {
    const s = this.sides[player];
    if (!s.hand || s.done) return;
    if (letter) s.hand.type(letter);
    else if (action === 'submit') this.submit(player);
    else if (action) s.hand.apply(action);
  }

  private submit(i: number): void {
    const s = this.sides[i];
    if (this.phase !== 'spell' || s.done || !s.hand?.ready || !s.hand.word) return;
    const { word } = s.hand;
    if (shared.lex.has(word)) { play('good'); this.lockIn(i, word, this.now - this.startedAt); return; }
    s.strikes++; play('bad');
    if (s.strikes >= MAX_STRIKES) { this.lockIn(i, '', BATTLE_MS); s.status.setText('Three bad words. Out of this one!'); return; }
    s.status.setText(`${word.toUpperCase()} is not a word!  Strike ${s.strikes} of ${MAX_STRIKES}`);
    s.hand.lock(LOCK_MS);
  }

  private giveUp(): void {
    if (this.phase !== 'spell' || this.sides[0].done || this.dialog) return;
    // The clock keeps running, so nobody can pause to think.
    this.choose('Give up this battle?', 'The clock is still running.', ['Keep spelling', 'Give up'], (i) => { if (i === 1 && this.phase === 'spell' && !this.sides[0].done) this.lockIn(0, '', BATTLE_MS); }, 0);
  }

  private lockIn(i: number, word: string, timeMs: number): void {
    const s = this.sides[i];
    this.dialog?.close();
    s.answer = word ? { word, score: scoreWord(word), timeMs, solvedAll: word.length === RACK_SIZE } : NO_ANSWER;
    s.done = true;
    if (this.duo) s.hand!.cover(); else s.hand!.enabled = false;
    s.status.setText(word ? 'Word locked in!' : 'No word this time');
    if (this.settle() || this.duo) return;
    // The rival's real time still decides ties; only the wait is shortened.
    this.time.delayedCall(1100, () => this.raiseRival(1));
  }

  private settle(): boolean {
    if (!this.sides.every((s) => s.done)) return false;
    if (!this.closing) { this.closing = true; this.time.delayedCall(600, () => this.finish()); }
    return true;
  }

  private finish(): void {
    if (this.phase === 'result') return;
    const { g, from, to } = this.d;
    const walkover = isWalkover(g, to);
    this.phase = 'result';
    const best = walkover || this.duo ? undefined : shared.lex.solve(this.rack, this.size(this.sides[0].patch)).find((c) => c.tier <= 5);
    const attackSide = this.sides[0].patch === from ? 0 : 1;
    const [a, d] = [this.sides[attackSide].answer, this.sides[1 - attackSide].answer];
    const r = (this.result = resolveBattle(g, from, to, a, d));
    const winner = r.winner === 'attacker' ? attackSide : 1 - attackSide;

    this.crowd.removeAll(true); this.tools.removeAll(true);
    this.sides.forEach((s, i) => {
      s.hand?.root.destroy(); s.hand = null; s.status.setVisible(false);
      const { word, score } = s.answer;
      [...word].forEach((c, k) => {
        const cx = X[i] + (k - (word.length - 1) / 2) * STEP;
        const parts = [this.add.image(cx, 330, 'card').setScale(4), label(this, cx, 322, c.toUpperCase(), 52, C.ink)];
        parts.forEach((p) => { p.setAlpha(0); this.tweens.add({ targets: p, alpha: 1, duration: 60, delay: 90 * k }); });
      });
      if (walkover) return;
      if (!word) label(this, X[i], 330, 'no word', 48).setStroke(hex(C.ink), 10);
      label(this, X[i], 480, `${score} points`, 58, winner === i ? C.gold : C.cream).setStroke(hex(C.ink), 12);
    });

    const you = (i: number) => (!this.duo && i === 0);
    const lines: string[] = [];
    if (walkover) lines.push('A lone animal cannot hold a patch.');
    else if (a.score === d.score && a.score > 0) lines.push(`Tied on points - the faster word wins (${(Math.min(a.timeMs, d.timeMs) / 1000).toFixed(1)}s vs ${(Math.max(a.timeMs, d.timeMs) / 1000).toFixed(1)}s)`);
    if (r.recruits) lines.push(`${you(winner) ? 'You gain' : `${this.name(winner)} gains`} ${r.recruits} recruit${r.recruits > 1 ? 's' : ''}!`);
    if (r.stampedeBonus && (this.duo || attackSide === 0)) lines.push(`Stampede! +${r.stampedeBonus} at the end of the turn`);
    if (r.stampedeLost) lines.push(`${you(attackSide) ? 'Your' : `${this.name(attackSide)}'s`} stampede is over.`);
    this.sides.forEach((s, i) => {
      const n = r.helpersEarned[i === attackSide ? 'attacker' : 'defender'];
      if (n && s.seat.human !== null) lines.push(`${you(i) ? 'You earned' : `${this.name(i)} earned`} ${n} helper${n > 1 ? 's' : ''}!`);
    });
    if (best) lines.push(this.sides[0].answer.score >= best.score ? 'You found a top word!' : `You could have played ${best.word.toUpperCase()} for ${best.score}`);

    const good = this.duo || winner === 0;
    panel(this, W / 2, 800, 1240, 300, C.panel, good ? C.gold : C.red);
    label(this, W / 2, 705, you(winner) ? 'You win!' : `${this.name(winner)} wins${this.duo ? '!' : ''}`, 64, good ? C.gold : C.red);
    label(this, W / 2, 835, lines.join('\n'), 32);
    button(this, W / 2, 1010, 320, 'Continue', () => this.leave());
    this.hints(W / 2 + 215, 1010, (d) => [okHint(d, '')], 26);
    play(good ? 'win' : 'lose');
  }

  private leave(): void {
    if (!this.result) return;
    const { done } = this.d, r = this.result;
    this.result = null;
    this.scene.resume('conquest');
    this.scene.stop();
    done(r);
  }
}
