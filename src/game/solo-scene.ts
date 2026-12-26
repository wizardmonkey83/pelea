import type Phaser from 'phaser';
import { NO_ANSWER, type Answer } from '../core/conquest.ts';
import { makeRng, type Rng } from '../core/rng.ts';
import { RACK_SIZE, scoreWord } from '../core/words.ts';
import { BaseScene, type Action } from './base-scene.ts';
import { Hand } from './hand.ts';
import { pads, seats as padSeats } from './controllers.ts';
import { SPELL, quitHint } from './controls.ts';
import { keyMove, padMove, type Move } from './player-input.ts';
import { dailyBest, recordDaily, today } from './save.ts';
import { playMusic } from './music.ts';
import { play } from './sfx.ts';
import { shared, type Seat } from './state.ts';
import { C, H, W, button, label } from './theme.ts';

const LOCK_MS = 1500;

/** One player, eight letters and a clock. */
abstract class SoloScene extends BaseScene {
  protected hand: Hand | null = null;
  protected rack = '';
  protected note!: Phaser.GameObjects.Text;
  private bar!: Phaser.GameObjects.Rectangle;
  /** Set on the first frame after dealing: a scene's clock is stale until it has updated once. */
  private startedAt: number | null = null;
  private lengthMs = 0;
  private lastBeep = 0;

  protected abstract onWord(answer: Answer): void;
  protected abstract onQuit(): void;

  protected frame(title: string, subtitle: string, colour: number, quitText: string): void {
    this.setupInput();
    this.hand = null;
    this.add.rectangle(W / 2, H / 2, W, H, colour).setInteractive();
    label(this, W / 2, 80, title, 64, C.gold);
    label(this, W / 2, 160, subtitle, 34);
    this.bar = this.add.rectangle(260, 230, W - 520, 24, C.gold).setOrigin(0, 0.5);
    this.note = label(this, W / 2, 440, '', 36);
    this.hints(W / 2, 905, (d) => [...SPELL[d], quitHint(d, quitText)], 26, () => padSeats.device(0));
    button(this, W / 2 - 330, 1010, 290, 'Shuffle', () => this.hand?.mix(), C.panelLight);
    button(this, W / 2, 1010, 290, 'Play word', () => this.submit());
    button(this, W / 2 + 330, 1010, 290, quitText, () => this.onQuit(), C.panelLight);
  }

  protected deal(rack: string, ms: number): void {
    this.hand?.root.destroy();
    this.rack = rack;
    this.hand = new Hand(this, W / 2, 760, 580, rack, RACK_SIZE, true);
    this.hand.enabled = true;
    this.startedAt = null; this.lengthMs = ms; this.lastBeep = 0;
  }

  update(time: number): void {
    this.pollPads(time);
    if (!this.hand?.enabled) return;
    this.startedAt ??= this.now;
    const left = Math.max(0, this.lengthMs - (this.now - this.startedAt));
    this.bar.setScale(left / this.lengthMs, 1).setFillStyle(left < 5000 ? C.red : C.gold);
    if (left > 0 && left < 5000 && Math.ceil(left / 1000) !== this.lastBeep) { this.lastBeep = Math.ceil(left / 1000); play('hurry'); }
    if (left === 0) this.answer(shared.lex.has(this.hand.word) ? this.hand.word : '');
  }

  protected onKey(e: KeyboardEvent): boolean {
    if (e.key === 'Escape') { this.onQuit(); return true; }
    const move = keyMove(e);
    if (move) this.act(move);
    return true;
  }
  protected onAction(a: Action, pad: number): void {
    if (a === 'menu') { this.onQuit(); return; }
    const move = padMove(a, pad);
    if (move) this.act(move);
  }
  private act({ action, letter }: Move): void {
    if (!this.hand?.enabled) return;
    if (letter) this.hand.type(letter);
    else if (action === 'submit') this.submit();
    else if (action) this.hand.apply(action);
  }
  private submit(): void {
    if (!this.hand?.ready || !this.hand.word) return;
    const { word } = this.hand;
    if (shared.lex.has(word)) { this.answer(word); return; }
    play('bad'); this.note.setText(`${word.toUpperCase()} is not a word`); this.hand.lock(LOCK_MS);
  }
  private answer(word: string): void {
    this.dialog?.close();
    this.hand!.enabled = false;
    play(word ? 'good' : 'bad');
    this.onWord(word ? { word, score: scoreWord(word), timeMs: this.now - (this.startedAt ?? this.now), solvedAll: word.length === RACK_SIZE } : NO_ANSWER);
  }
}

export interface ForageData { rivals: [Seat, Seat]; seat: Seat; rack: string; lengthMs: number; done: (a: Answer) => void }

/** Something to do while two rivals fight: any word earns berries. */
export class ForageScene extends SoloScene {
  private d!: ForageData;
  private finished = false;
  constructor() { super('forage'); }
  init(data: ForageData): void { this.d = data; }
  create(): void {
    const [a, b] = this.d.rivals.map((s) => s.animal.name);
    this.finished = false;
    this.frame('Forage!', `${a} and ${b} are fighting. Make a word before time runs out to gather berries.`, this.d.seat.animal.dark, 'Skip');
    this.add.image(W / 2 - 130, 340, this.d.rivals[0].animal.id).setScale(6);
    this.add.image(W / 2 + 130, 340, this.d.rivals[1].animal.id).setScale(6).setFlipX(true);
    this.deal(this.d.rack, this.d.lengthMs);
  }
  protected onWord(answer: Answer): void {
    this.note.setText(answer.score ? `+${answer.score} berries${answer.solvedAll ? ' and a helper!' : ''}` : 'Too late!');
    this.time.delayedCall(900, () => this.leave(answer));
  }
  protected onQuit(): void { if (this.hand?.enabled) { this.hand.enabled = false; this.leave(NO_ANSWER); } }
  private leave(answer: Answer): void {
    if (this.finished) return;
    this.finished = true;
    this.scene.resume('conquest'); this.scene.stop();
    this.d.done(answer);
  }
}

const DAILY_RACKS = 5;
const DAILY_MS = 40_000;

/** Five racks that are the same for everyone on a given day. */
export class DailyScene extends SoloScene {
  private rng!: Rng;
  private date = '';
  private round = 0;
  private total = 0;
  private possible = 0;
  private log: string[] = [];
  private logText!: Phaser.GameObjects.Text;
  constructor() { super('daily'); }
  create(): void {
    padSeats.begin(false, pads().map((p) => p.index));
    this.date = today();
    this.rng = makeRng(Number(this.date.replaceAll('-', '')));
    playMusic('map');
    this.round = 0; this.total = 0; this.possible = 0; this.log = [];
    this.frame('Daily Five', `${this.date}   One word for each of five racks. Aim high!`, 0x3d4a6b, 'Leave');
    this.logText = label(this, W / 2, 340, '', 30);
    this.next();
  }
  private next(): void {
    if (this.round >= DAILY_RACKS) { this.finish(); return; }
    this.round++;
    this.note.setText(`Rack ${this.round} of ${DAILY_RACKS}`);
    this.deal(shared.lex.dealRack(this.rng), DAILY_MS);
  }
  protected onWord(answer: Answer): void {
    const best = shared.lex.solve(this.rack).find((c) => c.tier <= 5)!;
    this.total += answer.score; this.possible += Math.max(best.score, answer.score);
    this.log.push(`${answer.word ? answer.word.toUpperCase() : '-'} ${answer.score}`);
    this.logText.setText(this.log.join('     '));
    this.note.setText(answer.score >= best.score ? 'Top word!' : `Best was ${best.word.toUpperCase()} for ${best.score}`);
    this.time.delayedCall(1800, () => this.next());
  }
  private finish(): void {
    const before = dailyBest(this.date), record = recordDaily(this.date, this.total);
    play('win');
    this.choose(`${this.total} points`, `${Math.round((100 * this.total) / this.possible)}% of the best possible score\n${record ? 'Your best today!' : `Your best today: ${before}`}`,
      ['Try again', 'Menu'], (i) => (i === 0 ? this.scene.restart() : this.scene.start('menu')), undefined,
      { card: { tone: record ? 'win' : 'draw', left: { key: 'toucan', mood: record ? 'happy' : 'calm' }, right: { key: 'penguin', mood: record ? 'happy' : 'calm' } } });
  }
  protected onQuit(): void {
    if (this.dialog) return;
    this.choose('Leave the Daily Five?', 'The clock is still running.', ['Keep playing', 'Leave'], (i) => { if (i === 1) this.scene.start('menu'); }, 0);
  }
}
