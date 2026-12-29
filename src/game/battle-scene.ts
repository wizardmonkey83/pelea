import type Phaser from 'phaser';
import { answerBattle, wantsHelper } from '../core/ai.ts';
import {
  MAX_STRIKES, NO_ANSWER, callHelper, canCallHelper, isWalkover, raceTimes, resolveBattle, type Answer, type BattleResult, type Conquest,
} from '../core/conquest.ts';
import { RACK_SIZE } from '../core/words.ts';
import { BaseScene, type Action } from './base-scene.ts';
import type { Hero } from './cards.ts';
import type { Hand } from './hand.ts';
import { seats as padSeats } from './controllers.ts';
import { keyMove, padMove, type Move } from './player-input.ts';
import { duckMusic, playMusic } from './music.ts';
import type { Duel } from './recap.ts';
import { play } from './sfx.ts';
import { isDuo, keyOf, shared, written, type MatchSetup, type Seat } from './state.ts';
import { T } from './text.ts';
import { C, H, W, title, type Gauge } from './theme.ts';

export const BATTLE_MS = 45_000;
const LOCK_MS = 2000;
/** Stops a late press of Play from skipping the clash. */
const SKIP_GUARD_MS = 700;
/** How soon a second press must follow the first for one of two players to give up. */
const QUIT_MS = 2500;

export interface BattleData extends MatchSetup { g: Conquest; from: number; to: number; done: (r: BattleResult, duel?: Duel) => void }

/** Side 0 is the player, or player 1; side 1 is the rival, or player 2. */
export interface Side { patch: number; seat: Seat; answer: Answer; done: boolean; strikes: number; hand: Hand | null; status: Phaser.GameObjects.Text; shown: number; /** When this player last asked to give up. */ quitAt: number }

/** The rules and timing of a battle. How it looks is up to `ToyBattleScene`. */
export abstract class BattleScene extends BaseScene {
  protected d!: BattleData;
  protected sides: Side[] = [];
  /** Each side's letters: the same for both against the computer, different for two players. */
  protected racks: string[] = [];
  protected duo = false;
  protected phase: 'intro' | 'spell' | 'clash' | 'result' = 'intro';
  /** When the letters came into view; nobody's time runs before that. */
  private startedAt = Infinity;
  private inView = false;
  protected lastBeep = 0;
  protected closing = false;
  /** Whether letters were fought over, rather than a lone animal overrun. */
  protected spelled = false;
  protected bar!: Gauge;
  protected result: BattleResult | null = null;
  protected winner = 0;
  protected clashAt = 0;
  protected showCard: () => void = () => undefined;

  constructor() { super('battle'); }
  init(data: BattleData): void { this.d = data; }

  protected size(patch: number): number { return this.d.g.patches[patch].squad.length; }
  protected name(i: number): string { return this.sides[i].seat.animal.name; }

  create(): void {
    this.setupInput();
    const { g, from, to, seats } = this.d;
    this.phase = 'intro'; this.result = null; this.lastBeep = 0; this.closing = false; this.racks = []; this.duo = isDuo(seats);
    const seatOf = (patch: number) => seats[g.patches[patch].owner];
    const mine = seatOf(from).human === 0 ? from : to;

    this.add.zone(W / 2, H / 2, W, H).setInteractive();
    playMusic('battle', keyOf(this.d.biome));
    this.stage([mine, mine === from ? to : from]);

    this.sides.forEach((s, i) => {
      if (s.seat.human === null && canCallHelper(g, s.patch) && wantsHelper(this.size(s.patch), this.size(this.sides[1 - i].patch))) {
        callHelper(g, s.patch); s.status.setText(T.callsHelper(s.seat.animal.name));
      }
    });
    this.drawCrowd(true);
    this.askHelper();
  }

  /** Draws everything that stands still, and sets up both sides. */
  protected abstract stage(patches: number[]): void;
  protected abstract drawCrowd(enter?: boolean): void;
  protected abstract cheer(i: number): void;
  /** A bad word knocks the whole squad back. */
  protected abstract flinch(i: number): void;
  /** One animal reacts to each letter picked. */
  protected abstract onPicked(i: number, count: number): void;
  protected abstract dealHand(i: number, limit: number): Hand;
  /** Turns both words face up, then adds the points. */
  protected abstract reveal(revealed: number, walkover: boolean): void;
  /** Plays out the fight, then calls `showCard`. */
  protected abstract clash(recruits: number, walkover: boolean): void;
  /** The winners, and anyone who joined them, celebrate. */
  protected abstract lineUp(recruits: number): void;
  protected abstract drawCard(title: string, tone: 'win' | 'lose', lines: string[]): void;

  /** Offers each player their helper in turn, then starts the battle. */
  private askHelper(i = 0): void {
    const { g } = this.d, me = this.sides[i], foe = this.sides[1 - i];
    if (!me || me.seat.human === null) { this.countdown(); return; }
    if (!canCallHelper(g, me.patch)) { this.askHelper(i + 1); return; }
    const { helpers } = g.players[g.patches[me.patch].owner];
    this.choose(T.callAsk(this.duo ? this.name(i) : null),
      T.callAbout(helpers, this.size(me.patch), this.size(foe.patch)),
      [T.callHelper, T.saveIt], (pick) => {
        if (pick === 0) { callHelper(g, me.patch); play('good'); this.drawCrowd(); }
        this.askHelper(i + 1);
      }, undefined, { player: i });
  }

  protected flash(text: string, y: number, size: number, ms: number): void {
    const t = title(this, W / 2, y, text, size).setScale(1.7).setDepth(140);
    this.tweens.add({ targets: t, scale: 1, duration: 180, ease: 'Back.easeOut' });
    this.tweens.add({ targets: t, alpha: 0, duration: 160, delay: ms - 160 });
    this.time.delayedCall(ms, () => t.destroy());
  }

  protected countdown(): void {
    if (isWalkover(this.d.g, this.d.to)) { this.finish(); return; }
    let n = 3;
    this.flash('3', 860, 130, 600);
    this.time.addEvent({ delay: 600, repeat: 2, callback: () => {
      n--; play('tick');
      if (n > 0) { this.flash(`${n}`, 860, 130, 600); return; }
      this.begin(); this.flash(T.spell, this.duo ? 540 : 385, 90, 650);
    } });
  }

  protected begin(): void {
    // Dealing can take a few frames' worth of time, which must not count against anyone.
    this.phase = 'spell'; this.startedAt = Infinity; this.inView = false;
    this.game.events.once('postrender', () => { this.inView = true; });
    // Only now are the squads settled.
    const limits = this.sides.map((s) => this.size(s.patch));
    this.racks = this.duo ? shared.lex.dealPair(Math.random, limits) : new Array<string>(2).fill(shared.lex.dealRack(Math.random));
    this.sides.forEach((s, i) => {
      const limit = limits[i];
      if (s.seat.human === null) { s.answer = answerBattle(shared.lex, this.racks[i], limit, s.seat.animal, Math.random); return; }
      s.hand = this.dealHand(i, limit);
      s.hand.enabled = true;
      s.status.setText(T.useUpTo(limit, this.duo ? i + 1 : null));
    });
  }

  /** How long everyone has been able to see the letters. */
  protected get elapsed(): number { return Math.max(0, this.now - this.startedAt); }

  update(time: number): void {
    this.pollPads(time);
    if (this.phase !== 'spell') return;
    if (this.inView && this.startedAt === Infinity) this.startedAt = this.now;
    const { elapsed } = this, left = Math.max(0, BATTLE_MS - elapsed);
    this.bar.set(left / BATTLE_MS, left < 10_000 ? C.red : C.gold);
    this.sides.forEach((s, i) => {
      if (s.done) return;
      const picked = s.hand?.length ?? 0;
      if (picked > s.shown) this.onPicked(i, picked);
      s.shown = picked;
      if (!s.hand) { if (elapsed >= Math.min(s.answer.timeMs, BATTLE_MS)) this.raiseRival(i); return; }
      if (left === 0) this.lockIn(i, shared.lex.has(s.hand.word) ? s.hand.word : '', BATTLE_MS);
    });
    const waiting = this.sides.some((s) => s.hand && !s.done);
    if (waiting && left > 0 && left < 5000 && Math.ceil(left / 1000) !== this.lastBeep) { this.lastBeep = Math.ceil(left / 1000); play('hurry'); }
  }

  protected raiseRival(i: number): void {
    const s = this.sides[i];
    if (s.done) return;
    s.done = true;
    this.cheer(i);
    s.status.setText(T.isReady(this.name(i)));
    play('hurry');
    this.settle();
  }

  protected onKey(e: KeyboardEvent): boolean {
    if (this.phase !== 'spell') return false;
    const move = keyMove(e);
    if (move) this.act(move);
    return true;
  }

  protected onAction(a: Action, pad: number): void {
    // Player 1 moves things along once both words are in.
    const go = a === 'ok' && padSeats.may(0, pad);
    if (this.phase === 'result') { if (go) this.leave(); return; }
    if (this.phase === 'clash') { if (go && this.now - this.clashAt > SKIP_GUARD_MS) this.showCard(); return; }
    if (this.phase !== 'spell') return;
    const move = padMove(a, pad);
    if (move) this.act(move);
  }

  protected act({ player, action, letter }: Move): void {
    const s = this.sides[player];
    if (action === 'quit') { this.giveUp(player); return; }
    if (!s.hand || s.done) return;
    if (letter) s.hand.type(letter);
    else if (action === 'submit') this.submit(player);
    else if (action) s.hand.apply(action);
  }

  protected submit(i: number): void {
    const s = this.sides[i];
    if (this.phase !== 'spell' || s.done || !s.hand?.ready || !s.hand.word) return;
    const { word } = s.hand;
    if (shared.lex.has(word)) { play('good'); this.lockIn(i, word, Math.round(Math.min(BATTLE_MS, Math.max(0, this.pressedAt - this.startedAt)))); return; }
    s.strikes++;
    const out = s.strikes >= MAX_STRIKES;
    // Someone who strikes out against a second player looks just like someone who has played.
    if (out && this.duo) { play('good'); this.lockIn(i, '', BATTLE_MS); return; }
    play('bad'); this.flinch(i);
    if (out) { this.lockIn(i, '', BATTLE_MS); s.status.setText(T.struckOut); return; }
    s.status.setText(T.strike(word, s.strikes, MAX_STRIKES));
    s.hand.lock(LOCK_MS);
  }

  protected giveUp(i: number): void {
    const s = this.sides[i];
    if (this.phase !== 'spell' || !s.hand || s.done || this.dialog) return;
    if (this.duo) {
      // A dialog would stop the other player from spelling, so this takes a second press instead.
      if (this.now - s.quitAt < QUIT_MS) { this.lockIn(i, '', BATTLE_MS); return; }
      s.quitAt = this.now; s.status.setText(T.againToQuit); play('undo');
      return;
    }
    // The clock keeps running, so nobody can pause to think.
    this.choose(T.quitAsk, T.clockRuns, [T.keepSpelling, T.giveUp], (pick) => { if (pick === 1 && this.phase === 'spell' && !s.done) this.lockIn(i, '', BATTLE_MS); }, 0);
  }

  protected lockIn(i: number, word: string, timeMs: number): void {
    const s = this.sides[i];
    this.dialog?.close();
    s.answer = word ? { word, score: shared.lex.score(word), timeMs, solvedAll: word.length === RACK_SIZE } : NO_ANSWER;
    s.done = true;
    s.hand!.enabled = false;
    if (this.duo) {
      // Nothing may give away the word, its length or its worth, or even whether there is one.
      s.hand!.mask(); s.status.setText(T.hidden);
    } else {
      if (word) this.cheer(i);
      s.status.setText(word ? T.locked : T.nothing);
    }
    if (this.settle()) return;
    if (this.sides[1 - i].hand) return;
    // The rival's real time still decides ties; only the wait is shortened.
    this.time.delayedCall(1100, () => this.raiseRival(1 - i));
  }

  protected settle(): boolean {
    if (!this.sides.every((s) => s.done)) return false;
    if (!this.closing) { this.closing = true; this.time.delayedCall(600, () => this.finish()); }
    return true;
  }

  /** Settles the battle, then plays it out: reveal the words, clash, and show the card. */
  protected finish(): void {
    if (this.phase === 'clash' || this.phase === 'result') return;
    const { g, from, to } = this.d;
    const walkover = isWalkover(g, to);
    this.spelled = !walkover;
    this.phase = 'clash'; this.clashAt = this.now;
    const limits = this.sides.map((s) => this.size(s.patch));
    const attackSide = this.sides[0].patch === from ? 0 : 1;
    const [a, d] = [this.sides[attackSide].answer, this.sides[1 - attackSide].answer];
    const r = (this.result = resolveBattle(g, from, to, a, d));
    const winner = (this.winner = r.winner === 'attacker' ? attackSide : 1 - attackSide);
    // Two players only hear what the loser missed.
    const pupil = this.duo ? 1 - winner : 0, best = walkover ? undefined : shared.lex.best(this.racks[pupil], limits[pupil]);

    const longest = Math.max(...this.sides.map((s) => s.answer.word.length));
    const revealed = walkover ? 200 : 250 + longest * 110;
    this.reveal(revealed, walkover);
    if (longest) this.time.addEvent({ delay: 110, repeat: longest - 1, callback: () => play('tick') });
    this.time.delayedCall(revealed + 350, () => this.clash(r.recruits, walkover));

    const you = (i: number) => i === 0 && !this.duo;
    /** Who a line is about: nobody by name if it is you. */
    const whom = (i: number) => (you(i) ? null : this.name(i));
    const lines: string[] = [];
    if (walkover) lines.push(T.lone);
    else if (a.score === d.score && a.score > 0) { const times = raceTimes(a.timeMs, d.timeMs); lines.push(times ? T.tied(...times) : T.tiedTwice); }
    else {
      const [top, low] = [this.sides[winner].answer, this.sides[1 - winner].answer];
      if (top.word && low.word) lines.push(T.beats(written(top.word), written(low.word), top.score - low.score));
      else lines.push(top.word ? T.unanswered(written(top.word)) : T.nobodyFound);
    }
    if (r.recruits) lines.push(T.recruits(whom(winner), r.recruits));
    if (r.stampedeBonus && this.sides[attackSide].seat.human !== null) lines.push(T.bonusSoon(r.stampedeBonus));
    if (r.stampedeLost) lines.push(T.stampedeOver(whom(attackSide)));
    this.sides.forEach((s, i) => {
      const n = r.helpersEarned[i === attackSide ? 'attacker' : 'defender'];
      if (n && s.seat.human !== null) lines.push(T.earned(whom(i), n));
    });
    if (best) lines.push(this.sides[pupil].answer.score >= best.score ? T.topWord(whom(pupil)) : T.couldHave(whom(pupil), written(best.word), best.score));

    this.showCard = () => {
      if (this.phase !== 'clash') return;
      this.phase = 'result';
      this.time.removeAllEvents();
      this.lineUp(r.recruits);
      const good = this.duo || winner === 0;
      this.drawCard(you(winner) ? T.youWin : this.duo ? T.winsLoud(this.name(winner)) : T.wins(this.name(winner)), good ? 'win' : 'lose', lines);
      duckMusic(1100); play(good ? 'win' : 'lose');
    };
  }

  protected hero(i: number): Hero { return { key: this.sides[i].seat.animal.id, mood: this.winner === i ? 'happy' : 'sad' }; }

  protected leave(): void {
    if (!this.result || this.phase !== 'result') return;
    const { done } = this.d, r = this.result;
    this.result = null;
    this.scene.resume('conquest');
    this.scene.stop();
    const played = this.sides.map((s, i) => ({ who: i || this.duo ? this.name(i) : T.you, colour: s.seat.animal.colour, word: s.answer.word }));
    done(r, this.spelled ? { racks: [...new Set(this.racks)], played } : undefined);
  }
}
