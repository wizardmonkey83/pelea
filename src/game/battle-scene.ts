import type Phaser from 'phaser';
import { answerBattle, wantsHelper } from '../core/ai.ts';
import {
  MAX_STRIKES, NO_ANSWER, callHelper, canCallHelper, isWalkover, resolveBattle, type Answer, type BattleResult, type Conquest,
} from '../core/conquest.ts';
import { RACK_SIZE, scoreWord } from '../core/words.ts';
import { addBackdrop } from './backdrop.ts';
import { BaseScene, type Action } from './base-scene.ts';
import { dressCard, popIn } from './cards.ts';
import { Hand } from './hand.ts';
import { seats as padSeats } from './controllers.ts';
import { SPELL, okHint, quitHint } from './controls.ts';
import { keyMove, padMove, type Move } from './player-input.ts';
import { duckMusic, playMusic } from './music.ts';
import { play } from './sfx.ts';
import { keyOf, shared, type MatchSetup, type Seat } from './state.ts';
import { C, H, W, button, hex, label, panel } from './theme.ts';

const BATTLE_MS = 45_000;
const LOCK_MS = 2000;
const STEP = 96;
const X = [W / 4, (W * 3) / 4];
const GROUND = 490;
/** Stops a late press of Play from skipping the clash. */
const SKIP_GUARD_MS = 700;

export interface BattleData extends MatchSetup { g: Conquest; from: number; to: number; done: (r: BattleResult) => void }

/** One animal on the field: `spot` runs along the ground, `body` hops and spins above its shadow. */
interface Fighter { spot: Phaser.GameObjects.Container; body: Phaser.GameObjects.Container; img: Phaser.GameObjects.Image }

/** One half of the screen. Side 0 is the solo player or player 1; side 1 is the rival or player 2. */
interface Side {
  patch: number; seat: Seat; answer: Answer; done: boolean; strikes: number;
  hand: Hand | null; status: Phaser.GameObjects.Text; cards: Phaser.GameObjects.Image[]; crew: Fighter[]; shown: number;
}

export class BattleScene extends BaseScene {
  private d!: BattleData;
  private duo = false;
  private sides: Side[] = [];
  private rack = '';
  private phase: 'intro' | 'spell' | 'clash' | 'result' = 'intro';
  private startedAt = 0;
  private lastBeep = 0;
  private closing = false;
  private bar!: Phaser.GameObjects.Rectangle;
  private crowd!: Phaser.GameObjects.Container;
  /** Controls and hints that make way for the result. */
  private tools!: Phaser.GameObjects.Container;
  private result: BattleResult | null = null;
  private winner = 0;
  private clashAt = 0;
  private showCard: () => void = () => undefined;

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
    playMusic('battle', keyOf(biome));
    panel(this, W / 2, 44, 860, 76, C.panel, C.gold);
    this.add.rectangle(W / 2, 108, W - 204, 40, C.ink);
    this.sides = [left, left === from ? to : from].map((patch, i) => {
      const seat = seatOf(patch);
      panel(this, X[i], 186, 560, 68, seat.animal.dark, seat.animal.colour);
      const who = this.duo ? `P${i + 1} ${seat.animal.name}` : i === 0 ? `${seat.animal.name} (you)` : seat.animal.name;
      label(this, X[i], 184, `${who} ${patch === from ? 'attacks' : 'defends'}`, 34);
      return { patch, seat, answer: NO_ANSWER, done: false, strikes: 0, hand: null, status: label(this, this.duo || i ? X[i] : W / 2, 676, '', 34).setStroke(hex(C.ink), 8), cards: [], crew: [], shown: 0 };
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
    this.drawCrowd(true);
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

  private drawCrowd(enter = false): void {
    this.crowd.removeAll(true);
    this.sides.forEach((s, side) => {
      s.cards = [];
      const { squad } = this.d.g.patches[s.patch], out = side ? 1 : -1;
      s.crew = squad.map((born, i) => {
        const x = X[side] + (i - (squad.length - 1) / 2) * STEP;
        const img = this.add.image(0, 0, this.d.seats[born].animal.id).setScale(4.5).setFlipX(side === 1);
        const body = this.add.container(0, 0, [img]);
        const spot = this.add.container(x, GROUND, [this.add.rectangle(0, 37, 78, 12, C.ink, 0.3), body]);
        this.tweens.add({ targets: img, y: -8, duration: 380, yoyo: true, repeat: -1, delay: i * 70, ease: 'Stepped', easeParams: [2] });
        this.crowd.add(spot);
        if (enter) {
          // Everyone hops in from their own edge of the screen.
          spot.setX(x + out * 900);
          this.tweens.add({ targets: spot, x, duration: 750, delay: i * 50, ease: 'Quad.easeOut' });
          this.tweens.add({ targets: body, y: -34, duration: 110, yoyo: true, repeat: 3, delay: i * 50 });
        }
        if (s.seat.human === null) {
          const card = this.add.image(x, 340, 'card-back').setScale(4).setVisible(false);
          s.cards.push(card); this.crowd.add(card);
        }
        return { spot, body, img };
      });
    });
  }

  private hop({ body }: Fighter, height = 40, delay = 0): void {
    this.tweens.killTweensOf(body); body.setPosition(0, 0);
    this.tweens.add({ targets: body, y: -height, duration: 130, delay, yoyo: true, ease: 'Quad.easeOut' });
  }
  private cheer(i: number): void { this.sides[i].crew.forEach((f, k) => this.hop(f, 54, k * 40)); }
  /** A bad word knocks the whole squad back. */
  private flinch(i: number): void {
    for (const f of this.sides[i].crew) {
      this.tweens.killTweensOf(f.body); f.body.setPosition(0, 0); f.img.setTint(0xff8a8a);
      this.tweens.add({ targets: f.body, x: { from: -12, to: 12 }, duration: 55, yoyo: true, repeat: 3, onComplete: () => f.body.setX(0) });
      this.time.delayedCall(450, () => { if (f.img.active) f.img.clearTint(); });
    }
  }
  private burst(texture: string, x: number, y: number, count: number, tint: number[], speed: number): void {
    const p = this.add.particles(x, y, texture, { speed: { min: speed * 0.3, max: speed }, angle: { min: 180, max: 360 }, gravityY: speed * 1.6, lifespan: 650, scale: { start: texture === 'star' ? 6 : 7, end: 1 }, rotate: { min: 0, max: 360 }, tint, emitting: false });
    p.explode(count);
    this.time.delayedCall(900, () => p.destroy());
  }
  private flash(text: string, y: number, size: number, ms: number): void {
    const t = label(this, W / 2, y, text, size, C.gold).setStroke(hex(C.ink), 14).setScale(1.7);
    this.tweens.add({ targets: t, scale: 1, duration: 180, ease: 'Back.easeOut' });
    this.tweens.add({ targets: t, alpha: 0, duration: 160, delay: ms - 160 });
    this.time.delayedCall(ms, () => t.destroy());
  }

  private countdown(): void {
    if (isWalkover(this.d.g, this.d.to)) { this.finish(); return; }
    let n = 3;
    this.flash('3', 860, 130, 600);
    this.time.addEvent({ delay: 600, repeat: 2, callback: () => {
      n--; play('tick');
      if (n > 0) { this.flash(`${n}`, 860, 130, 600); return; }
      this.begin(); this.flash('Spell!', 590, 90, 650);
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
      // One animal jumps for each letter picked.
      const picked = s.hand?.length ?? 0;
      if (picked > s.shown && s.crew[picked - 1]) this.hop(s.crew[picked - 1]);
      s.shown = picked;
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
    this.cheer(i);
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
    if (this.phase === 'clash') { if (a === 'ok' && this.now - this.clashAt > SKIP_GUARD_MS) this.showCard(); return; }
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
    s.strikes++; play('bad'); this.flinch(i);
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
    if (word) this.cheer(i);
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

  /** Settles the battle, then plays it out: reveal the words, clash, and show the card. */
  private finish(): void {
    if (this.phase === 'clash' || this.phase === 'result') return;
    const { g, from, to } = this.d;
    const walkover = isWalkover(g, to);
    this.phase = 'clash'; this.clashAt = this.now;
    const best = walkover || this.duo ? undefined : shared.lex.solve(this.rack, this.size(this.sides[0].patch)).find((c) => c.tier <= 5);
    const attackSide = this.sides[0].patch === from ? 0 : 1;
    const [a, d] = [this.sides[attackSide].answer, this.sides[1 - attackSide].answer];
    const r = (this.result = resolveBattle(g, from, to, a, d));
    const winner = (this.winner = r.winner === 'attacker' ? attackSide : 1 - attackSide);

    this.tools.removeAll(true);
    const skip = this.hints(W / 2, 1030, (dev) => [okHint(dev, 'Skip')], 24);
    const longest = Math.max(...this.sides.map((s) => s.answer.word.length));
    const revealed = walkover ? 200 : 250 + longest * 110;
    this.sides.forEach((s, i) => {
      s.hand?.root.destroy(); s.hand = null; s.status.setVisible(false); s.cards.forEach((c) => c.setVisible(false)); s.crew.forEach((f) => f.img.clearTint());
      const { word, score } = s.answer;
      [...word].forEach((c, k) => {
        const cx = X[i] + (k - (word.length - 1) / 2) * STEP;
        const tile = this.add.container(cx, 330, [this.add.image(0, 0, 'card').setScale(4), label(this, 0, -8, c.toUpperCase(), 52, C.ink)]).setScale(0, 1);
        this.tweens.add({ targets: tile, scaleX: 1, duration: 130, delay: 110 * k, ease: 'Back.easeOut' });
      });
      if (walkover) return;
      if (!word) label(this, X[i], 330, 'no word', 48).setStroke(hex(C.ink), 10);
      const points = label(this, X[i], 412, '', 52, C.cream).setStroke(hex(C.ink), 12);
      this.time.delayedCall(revealed, () => {
        points.setText(`${score} points`).setColor(hex(winner === i ? C.gold : C.cream)).setScale(1.6);
        this.tweens.add({ targets: points, scale: 1, duration: 200, ease: 'Back.easeOut' });
      });
    });
    if (longest) this.time.addEvent({ delay: 110, repeat: longest - 1, callback: () => play('tick') });
    this.time.delayedCall(revealed + 350, () => this.clash(r.recruits, walkover));

    const you = (i: number) => (!this.duo && i === 0);
    const lines: string[] = [];
    if (walkover) lines.push('A lone animal cannot hold a patch.');
    else if (a.score === d.score && a.score > 0) lines.push(`Tied on points - the faster word wins\n(${(Math.min(a.timeMs, d.timeMs) / 1000).toFixed(1)}s vs ${(Math.max(a.timeMs, d.timeMs) / 1000).toFixed(1)}s)`);
    else {
      const [top, low] = [this.sides[winner].answer, this.sides[1 - winner].answer];
      if (top.word && low.word) lines.push(`${top.word.toUpperCase()} beats ${low.word.toUpperCase()} by ${top.score - low.score}`);
      else lines.push(top.word ? `${top.word.toUpperCase()} goes unanswered!` : 'Nobody found a word, so the defenders hold.');
    }
    if (r.recruits) lines.push(`${you(winner) ? 'You gain' : `${this.name(winner)} gains`} ${r.recruits} recruit${r.recruits > 1 ? 's' : ''}!`);
    if (r.stampedeBonus && (this.duo || attackSide === 0)) lines.push(`Stampede! +${r.stampedeBonus} at the end of the turn`);
    if (r.stampedeLost) lines.push(`${you(attackSide) ? 'Your' : `${this.name(attackSide)}'s`} stampede is over.`);
    this.sides.forEach((s, i) => {
      const n = r.helpersEarned[i === attackSide ? 'attacker' : 'defender'];
      if (n && s.seat.human !== null) lines.push(`${you(i) ? 'You earned' : `${this.name(i)} earned`} ${n} helper${n > 1 ? 's' : ''}!`);
    });
    if (best) lines.push(this.sides[0].answer.score >= best.score ? 'You found a top word!' : `You could have played ${best.word.toUpperCase()} for ${best.score}`);

    this.showCard = () => {
      if (this.phase !== 'clash') return;
      this.phase = 'result';
      this.time.removeAllEvents(); skip.root.destroy();
      this.lineUp(r.recruits);
      const good = this.duo || winner === 0, card = this.add.container(0, 0).setDepth(20);
      const mood = (i: number) => ({ key: this.sides[i].seat.animal.id, mood: winner === i ? 'happy' as const : 'sad' as const });
      dressCard(this, card, W / 2, 790, 1400, 290, you(winner) ? 'You win!' : `${this.name(winner)} wins${this.duo ? '!' : ''}`, { tone: good ? 'win' : 'lose', left: mood(0), right: mood(1) });
      const text = label(this, W / 2, 806, lines.join('\n'), 32);
      card.add([text, button(this, W / 2, 1006, 320, 'Continue', () => this.leave()), this.hints(W / 2 + 215, 1006, (dev) => [okHint(dev, '')], 26).root]);
      popIn(this, card, W / 2, 790);
      duckMusic(1100); play(good ? 'win' : 'lose');
    };
  }

  /** Both squads charge, scuffle in a cloud of dust, and the losers are sent flying. */
  private clash(recruits: number, walkover: boolean): void {
    const loser = 1 - this.winner, dust = [0xfff1cf, 0xd9c09a, 0xb99a78];
    play('charge');
    this.sides.forEach((s, side) => {
      const dir = side ? 1 : -1, n = s.crew.length;
      s.crew.forEach(({ spot, body }, i) => {
        const rank = side ? i : n - 1 - i;
        this.tweens.killTweensOf([spot, body]);
        this.tweens.add({ targets: spot, x: W / 2 + dir * (52 + rank * 44), duration: 420, delay: rank * 25, ease: 'Quad.easeIn' });
        this.tweens.add({ targets: body, y: -24, duration: 70, yoyo: true, repeat: 2 });
      });
    });
    const hit = (big: boolean) => {
      play('clash'); this.cameras.main.shake(big ? 220 : 120, big ? 0.008 : 0.004);
      this.burst('pixel', W / 2, GROUND + 20, big ? 34 : 18, dust, big ? 620 : 420);
      this.burst('star', W / 2, GROUND - 10, big ? 10 : 5, [0xffffff], big ? 700 : 480);
    };
    this.time.delayedCall(450, () => {
      hit(walkover);
      if (!walkover) this.sides.forEach((s) => s.crew.forEach(({ body }, i) => this.tweens.add({ targets: body, x: { from: -16, to: 16 }, y: -12, duration: 60, delay: i * 15, yoyo: true, repeat: 4 })));
    });
    if (!walkover) { this.time.delayedCall(700, () => hit(false)); this.time.delayedCall(980, () => hit(true)); }
    const out = walkover ? 480 : 1000;
    this.time.delayedCall(out, () => {
      const dir = loser ? 1 : -1;
      this.sides[loser].crew.slice(recruits).forEach(({ spot, body, img }, i) => {
        this.tweens.killTweensOf([spot, body, img]);
        img.setTexture(img.texture.key.replace(/-shut$/, '') + '-shut');
        this.tweens.add({ targets: spot, x: spot.x + dir * (520 + i * 90), duration: 850, delay: i * 35 });
        this.tweens.add({ targets: body, y: -210 - (i % 3) * 50, duration: 380, delay: i * 35, yoyo: true, ease: 'Quad.easeOut' });
        this.tweens.add({ targets: body, angle: dir * 720, duration: 850, delay: i * 35 });
        this.tweens.add({ targets: spot, alpha: 0, duration: 150, delay: 720 + i * 35 });
      });
    });
    this.time.delayedCall(out + 750, () => this.showCard());
  }

  /** The winners, and anyone who joined them, take the middle and celebrate. */
  private lineUp(recruits: number): void {
    const { crew } = this.sides[1 - this.winner];
    crew.slice(recruits).forEach(({ spot, body, img }) => { this.tweens.killTweensOf([spot, body, img]); spot.setVisible(false); });
    const line = [...this.sides[this.winner].crew, ...crew.slice(0, recruits)];
    line.forEach(({ spot, body, img }, i) => {
      this.tweens.killTweensOf([spot, body, img]);
      body.setPosition(0, 0).setAngle(0); img.setY(0).setFlipX(this.winner === 1);
      this.tweens.add({ targets: spot, x: W / 2 + (i - (line.length - 1) / 2) * Math.min(STEP, 900 / line.length), duration: 260, ease: 'Quad.easeOut' });
      this.tweens.add({ targets: body, y: -34, duration: 190, delay: i * 70, yoyo: true, repeat: -1, repeatDelay: 120, ease: 'Quad.easeOut' });
    });
  }

  private leave(): void {
    if (!this.result || this.phase !== 'result') return;
    const { done } = this.d, r = this.result;
    this.result = null;
    this.scene.resume('conquest');
    this.scene.stop();
    done(r);
  }
}
