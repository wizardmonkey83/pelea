import type Phaser from 'phaser';
import { NO_ANSWER, type Answer } from '../core/conquest.ts';
import { RACK_SIZE, scoreWord } from '../core/words.ts';
import { BaseScene, type Action } from './base-scene.ts';
import { Hand } from './hand.ts';
import { keyMove, padMove, type Move } from './player-input.ts';
import { play } from './sfx.ts';
import { shared, type Seat } from './state.ts';
import { C, H, W, hex, label, panel } from './theme.ts';
import { toy } from './toy.ts';

const LOCK_MS = 1500;
const WIDE = 1180, TALL = 730, TOP = (H - TALL) / 2;
const BAR_W = 640, SLOTS = TOP + 380;

export interface ForageData { rivals: [Seat, Seat]; rack: string; lengthMs: number; done: (a: Answer) => void }

/** A pop-up over the map while two rivals fight: make a word of your own for berries. */
export class ForageScene extends BaseScene {
  private d!: ForageData;
  private hand!: Hand;
  private note!: Phaser.GameObjects.Text;
  private bar!: Phaser.GameObjects.Rectangle;
  /** Set on the first frame after opening: a scene's clock is stale until it has updated once. */
  private startedAt: number | null = null;
  private lastBeep = 0;
  private finished = false;
  private round = 0;
  constructor() { super('forage'); }
  init(data: ForageData): void { this.d = data; }

  create(): void {
    this.setupInput();
    this.finished = false; this.startedAt = null; this.lastBeep = 0;
    const [a, b] = this.d.rivals.map((s) => s.animal), top = this.add.container(0, 0);
    top.add([
      this.add.rectangle(W / 2, H / 2, W, H, C.ink, 0.28).setInteractive(),
      panel(this, W / 2, H / 2, WIDE, TALL, C.panel, C.gold),
      toy(this, a.id, TOP + 250, 0.66, false, 'idle').setX(W / 2 - 455), toy(this, b.id, TOP + 250, 0.66, true, 'idle').setX(W / 2 + 455),
      label(this, W / 2, TOP + 80, `${a.name} and ${b.name} are battling`, 42, C.gold),
      this.add.rectangle(W / 2, TOP + 142, BAR_W + 8, 28, C.ink),
      label(this, W / 2, TOP + 212, 'Free word! Spell anything to gather berries', 30, C.cream),
    ]);
    this.bar = this.add.rectangle(W / 2 - BAR_W / 2, TOP + 142, BAR_W, 20, C.gold).setOrigin(0, 0.5);
    this.note = label(this, W / 2, TOP + 655, '', 42, C.gold).setStroke(hex(C.ink), 10);
    this.hand = new Hand(this, W / 2, TOP + 530, SLOTS, this.d.rack, RACK_SIZE, 1.15);
    this.hand.enabled = true;
    const all = [top, this.hand.root, this.bar];
    all.forEach((o) => o.setAlpha(0));
    this.softenMap(() => this.tweens.add({ targets: all, alpha: 1, duration: 220 }));
  }

  /** Swaps the waiting map for one blurred picture of it. Blurring it live would halve the frame rate. */
  private softenMap(then: () => void): void {
    const round = ++this.round;
    this.game.renderer.snapshot((shot) => {
      if (round !== this.round || this.finished || !this.scene.isActive()) return;
      const key = 'toy-soft-map', w = W / 2, h = H / 2;
      if (this.textures.exists(key)) this.textures.remove(key);
      const tex = this.textures.createCanvas(key, w, h)!;
      // Drawn a little oversize, so the edges do not fade.
      tex.context.filter = 'blur(1.6px)';
      tex.context.drawImage(shot as HTMLImageElement, -4, -4, w + 8, h + 8);
      tex.refresh();
      this.add.image(0, 0, key).setOrigin(0).setDisplaySize(W, H).setDepth(-1);
      const map = this.scene.get('conquest');
      map.scene.setVisible(false);
      this.events.once('shutdown', () => map.scene.setVisible(true));
      then();
    });
  }

  update(time: number): void {
    this.pollPads(time);
    if (!this.hand.enabled) return;
    this.startedAt ??= this.now;
    const { lengthMs } = this.d, left = Math.max(0, lengthMs - (this.now - this.startedAt));
    this.bar.setScale(left / lengthMs, 1).setFillStyle(left < 5000 ? C.red : C.gold);
    if (left > 0 && left < 5000 && Math.ceil(left / 1000) !== this.lastBeep) { this.lastBeep = Math.ceil(left / 1000); play('hurry'); }
    if (left === 0) this.answer(shared.lex.has(this.hand.word) ? this.hand.word : '');
  }

  protected onKey(e: KeyboardEvent): boolean {
    if (e.key === 'Escape') { this.skip(); return true; }
    const move = keyMove(e);
    if (move) this.act(move);
    return true;
  }
  protected onAction(a: Action, pad: number): void {
    if (a === 'menu') { this.skip(); return; }
    const move = padMove(a, pad);
    if (move) this.act(move);
  }
  private act({ action, letter }: Move): void {
    if (!this.hand.enabled) return;
    if (letter) this.hand.type(letter);
    else if (action === 'submit') this.submit();
    else if (action && action !== 'quit') this.hand.apply(action);
  }
  private submit(): void {
    const { ready, word } = this.hand;
    if (!ready || !word) return;
    if (shared.lex.has(word)) { this.answer(word); return; }
    play('bad'); this.note.setText(`${word.toUpperCase()} is not a word`); this.hand.lock(LOCK_MS);
  }

  private answer(word: string): void {
    this.hand.enabled = false;
    play(word ? 'good' : 'bad');
    const answer = word ? { word, score: scoreWord(word), timeMs: this.now - (this.startedAt ?? this.now), solvedAll: word.length === RACK_SIZE } : NO_ANSWER;
    this.note.setText(answer.score ? `+${answer.score} berries${answer.solvedAll ? ' and a helper!' : ''}` : 'Too late!');
    // Berries tumble out of the word.
    if (answer.score) this.add.particles(W / 2, SLOTS, 'toy-berry', { speed: { min: 260, max: 620 }, angle: { min: 215, max: 325 }, gravityY: 1100, lifespan: 1100, scale: { start: 1, end: 0.7 }, rotate: { min: -40, max: 40 }, emitting: false }).explode(Math.min(24, answer.score + 4));
    this.time.delayedCall(900, () => this.leave(answer));
  }
  private skip(): void { if (this.hand.enabled) { this.hand.enabled = false; this.leave(NO_ANSWER); } }
  private leave(answer: Answer): void {
    if (this.finished) return;
    this.finished = true;
    if (this.scene.isPaused('conquest')) this.scene.resume('conquest');
    this.scene.stop();
    this.d.done(answer);
  }
}
