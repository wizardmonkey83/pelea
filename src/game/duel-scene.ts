import type Phaser from 'phaser';
import { Duel, ROPE, ROUNDS_TO_WIN, type ClaimResult, type DuelMode } from '../core/duel.ts';
import { addBackdrop } from './backdrop.ts';
import { BaseScene, type Action } from './base-scene.ts';
import { Hand } from './hand.ts';
import { pads, seats as padSeats } from './controllers.ts';
import { SPELL, quitHint } from './controls.ts';
import { keyMove, padMove, type Move } from './player-input.ts';
import { clearStop } from './save.ts';
import { duckMusic, playMusic } from './music.ts';
import { play } from './sfx.ts';
import { isDuo, keyOf, shared, type MatchSetup } from './state.ts';
import { C, H, W, button, hex, label, panel } from './theme.ts';

const LOCK_MS = 900;
const X = [W / 4, (W * 3) / 4];
const ROPE_Y = 610;
const ROPE_HALF = 760;

export const DUEL_NAMES: Record<DuelMode, string> = { blitz: 'Blitz', tug: 'Tug-of-war', last: 'Last Word', biome: 'Biome Duel' };
export interface DuelSetup extends MatchSetup { mode: DuelMode }

const PROBLEM: Record<Exclude<ClaimResult, 'claimed'>, string> = {
  taken: 'is already taken', invalid: 'is not a word', short: 'is too short', frozen: 'uses the frozen letter', wait: '- wait your turn',
};

export class DuelScene extends BaseScene {
  private setup!: DuelSetup;
  private duel!: Duel;
  private duo = false;
  private hands: Hand[] = [];
  private playing = false;
  private aiAt = 0;
  private lastBeep = 0;
  private clock!: Phaser.GameObjects.Text;
  private totals: Phaser.GameObjects.Text[] = [];
  private lists: Phaser.GameObjects.Text[] = [];
  private boards: Phaser.GameObjects.Rectangle[] = [];
  private faces: Phaser.GameObjects.Image[] = [];
  private notes: Phaser.GameObjects.Text[] = [];
  private flag: Phaser.GameObjects.Container | null = null;

  constructor() { super('duel'); }
  init(data: DuelSetup): void { this.setup = data; }

  create(): void {
    this.setupInput();
    const { seats, mode, biome } = this.setup;
    this.duo = isDuo(seats);
    padSeats.begin(this.duo, pads().map((p) => p.index));
    this.hands = []; this.totals = []; this.lists = []; this.boards = []; this.faces = []; this.notes = []; this.flag = null; this.playing = false; this.lastBeep = 0;
    this.duel = new Duel(shared.lex, mode, Math.random, biome.twist);
    addBackdrop(this, biome);
    playMusic('battle', keyOf(biome));
    seats.forEach(({ animal }, i) => {
      panel(this, X[i], 126, 880, 212, animal.dark, animal.colour);
      // Claimed words sit on a see-through board so the landscape still shows.
      this.boards.push(this.add.rectangle(X[i], 244, 620, 10, C.ink, 0.6).setOrigin(0.5, 0).setVisible(false));
      this.faces.push(this.add.image(X[i] + (i ? 330 : -330), 130, animal.id).setScale(8).setFlipX(i === 1));
      label(this, X[i], 80, this.duo ? `Player ${i + 1}: ${animal.name}` : i ? animal.name : `${animal.name} (you)`, 38);
      this.totals.push(label(this, X[i], 156, '0', 88, C.gold));
      this.notes.push(label(this, X[i], 690, '', 32, C.gold).setStroke(hex(C.ink), 8));
      this.lists.push(label(this, X[i], 262, '', 30).setOrigin(0.5, 0).setLineSpacing(4));
    });
    this.add.rectangle(W / 2, 825, 6, 370, C.gold, 0.6);
    this.add.rectangle(W / 2, 96, 170, 120, C.night).setStrokeStyle(8, C.gold);
    this.clock = label(this, W / 2, 94, '', 78);
    const goal = {
      blitz: 'Most points in 30 seconds', tug: `Pull ${ROPE} points ahead to win`, last: `Take turns. Run out of time and you lose the round. First to ${ROUNDS_TO_WIN}`,
      biome: `${biome.twistName}: ${biome.twistText}`,
    }[mode];
    const intro = this.add.container(0, 0, [
      this.add.rectangle(W / 2, H / 2, 1240, 330, C.night).setStrokeStyle(8, C.gold),
      label(this, W / 2, H / 2 - 110, DUEL_NAMES[mode], 60, C.gold), label(this, W / 2, H / 2 - 40, goal, 32),
    ]).setDepth(10);
    let n = 3;
    const text = label(this, W / 2, H / 2 + 75, '3', 120, C.gold);
    intro.add(text);
    this.time.addEvent({ delay: 800, repeat: 2, callback: () => {
      n--; play('tick');
      if (n > 0) text.setText(`${n}`); else { intro.destroy(); this.begin(); }
    } });
    this.paint();
  }

  private begin(): void {
    this.playing = true;
    this.duel.start(this.now);
    if (this.setup.mode === 'tug') this.drawRope();
    this.dealHands();
    if (!this.duo) {
      button(this, X[0] - 150, 1040, 260, 'Shuffle', () => this.act({ player: 0, action: 'mix' }), C.panelLight).setScale(0.8);
      button(this, X[0] + 150, 1040, 260, 'Claim', () => this.act({ player: 0, action: 'submit' })).setScale(0.8);
      this.add.image(X[1], 850, this.setup.seats[1].animal.id).setScale(14).setFlipX(true);
    }
    (this.duo ? [0, 1] : [0]).forEach((i) => {
      this.hints(X[i], this.duo ? 990 : 976, (d) => SPELL[d], 24, () => padSeats.device(i));
    });
    this.hints(this.duo ? W / 2 : X[1], 1045, (d) => [quitHint(d, 'Leave')], 22);
    this.planAi();
  }

  private dealHands(): void {
    this.hands.forEach((h) => h.root.destroy());
    this.hands = (this.duo ? [0, 1] : [0]).map((i) => {
      const hand = new Hand(this, X[i], 880, 776, this.duel.rack, 8, true);
      hand.enabled = true;
      return hand;
    });
    this.markSpecial(); this.showTurn();
  }
  private markSpecial(): void {
    const { twist, special } = this.duel;
    if (special !== null && (twist === 'heat' || twist === 'freeze')) this.hands.forEach((h) => h.mark(twist, special));
  }
  private showTurn(): void {
    if (this.setup.mode !== 'last') return;
    this.hands.forEach((h, i) => { if (h.enabled !== (i === this.duel.active)) h.setActive(i === this.duel.active); });
  }

  private drawRope(): void {
    const g = this.add.graphics().setDepth(5);
    g.fillStyle(C.ink); g.fillRect(W / 2 - ROPE_HALF - 13, ROPE_Y - 31, 18, 62); g.fillRect(W / 2 + ROPE_HALF - 5, ROPE_Y - 31, 18, 62); g.fillRect(W / 2 - ROPE_HALF, ROPE_Y - 12, ROPE_HALF * 2, 24);
    for (let x = -ROPE_HALF; x < ROPE_HALF; x += 24) { g.fillStyle((x / 24) % 2 ? 0xc79a5b : 0xe8c07a); g.fillRect(W / 2 + x, ROPE_Y - 7, 24, 14); }
    g.fillStyle(C.red); g.fillRect(W / 2 - ROPE_HALF - 8, ROPE_Y - 26, 8, 52); g.fillRect(W / 2 + ROPE_HALF, ROPE_Y - 26, 8, 52);
    this.flag = this.add.container(W / 2, ROPE_Y, [
      this.add.image(-58, 0, this.setup.seats[0].animal.id).setScale(4).setFlipX(true), this.add.image(58, 0, this.setup.seats[1].animal.id).setScale(4),
      this.add.rectangle(0, 0, 14, 56, C.gold),
    ]).setDepth(6);
  }

  private planAi(): void {
    const { animal, skill } = this.setup.seats[1];
    this.aiAt = this.now + this.duel.aiPause(animal, skill);
  }

  update(time: number): void {
    this.pollPads(time);
    if (!this.playing) return;
    const now = this.now;
    for (const event of this.duel.update(now)) {
      if (event === 'over') { this.finish(); return; }
      if (event === 'round') { this.notes.forEach((n, i) => n.setText(i === this.duel.active ? 'Out of time! You start.' : 'Round won!')); play('win'); this.paint(); }
      if (event === 'rack') { this.dealHands(); this.planAi(); play('tick'); if (this.setup.mode === 'tug') this.notes.forEach((n) => n.setText('New letters!')); }
      if (event === 'twist') { this.markSpecial(); play('tick'); }
      if (event === 'shuffle') { this.hands.forEach((h) => h.mix()); this.notes.forEach((n) => n.setText('Whoosh!')); }
    }
    if (!this.duo && now >= this.aiAt && (this.setup.mode !== 'last' || this.duel.active === 1)) this.aiMove();
    const secs = Math.ceil(this.duel.timeLeft(now) / 1000);
    this.clock.setText(`${secs}`).setColor(hex(secs <= 5 ? C.red : C.cream));
    if (secs <= 5 && secs !== this.lastBeep) play('hurry');
    this.lastBeep = secs;
  }

  private aiMove(): void {
    const { animal, skill } = this.setup.seats[1];
    const word = this.duel.aiWord(animal, skill);
    if (word && this.duel.submit(1, word, this.now) === 'claimed') this.claimed(1);
    this.planAi();
  }

  protected onKey(e: KeyboardEvent): boolean {
    if (e.key === 'Escape') { this.quit(); return true; }
    const move = this.playing ? keyMove(e) : null;
    if (move) this.act(move);
    return this.playing;
  }
  protected onAction(a: Action, pad: number): void {
    if (a === 'menu') { this.quit(); return; }
    const move = this.playing ? padMove(a, pad) : null;
    if (move) this.act(move);
  }

  private act({ player, action, letter }: Move): void {
    const hand = this.hands[player];
    if (!hand?.enabled || !this.playing) return;
    if (letter) { hand.type(letter); return; }
    if (action && action !== 'submit') { hand.apply(action); return; }
    if (!hand.ready || !hand.word) return;
    const { word } = hand;
    const result = this.duel.submit(player, word, this.now);
    if (result === 'claimed') { hand.clear(); play('good'); this.claimed(player); return; }
    play('bad'); hand.lock(LOCK_MS); this.react(player, false);
    this.notes[player].setText(`${word.toUpperCase()} ${PROBLEM[result]}`);
  }

  /** The player's animal jumps for a claimed word and shakes its head at a bad one. */
  private react(player: number, good: boolean): void {
    const face = this.faces[player], x = X[player] + (player ? 330 : -330);
    this.tweens.killTweensOf(face); face.setPosition(x, 130);
    this.tweens.add(good ? { targets: face, y: 92, duration: 120, yoyo: true, repeat: 1, ease: 'Quad.easeOut' }
      : { targets: face, x: { from: x - 12, to: x + 12 }, duration: 55, yoyo: true, repeat: 3, onComplete: () => face.setX(x) });
  }

  private claimed(player: number): void {
    this.react(player, true);
    const { word, score } = this.duel.claims.at(-1)!;
    this.notes[player].setText(this.setup.mode === 'last' ? `${word.toUpperCase()}!` : `${word.toUpperCase()}  +${score}`);
    if (this.setup.mode === 'last') { this.notes[1 - player].setText(this.duo || player === 1 ? 'Your turn!' : 'Thinking...'); if (player === 0) this.planAi(); }
    this.showTurn(); this.paint();
  }

  private paint(): void {
    const last = this.setup.mode === 'last';
    [0, 1].forEach((p) => {
      this.totals[p].setText(`${last ? this.duel.rounds[p] : this.duel.totals[p]}`);
      const words = this.duel.claims.filter((c) => c.player === p).reverse().slice(0, 14).map((c) => (last ? c.word.toUpperCase() : `${c.word.toUpperCase()} ${c.score}`));
      const rows: string[] = [];
      for (let i = 0; i < words.length; i += 2) rows.push(words.slice(i, i + 2).join('     '));
      this.lists[p].setText(rows.join('\n'));
      this.boards[p].setVisible(rows.length > 0).setSize(620, this.lists[p].height + 32);
    });
    if (this.flag) {
      // The winner drags the pair toward their own side.
      const x = W / 2 - Math.max(-1, Math.min(1, this.duel.lead / ROPE)) * ROPE_HALF;
      this.tweens.add({ targets: this.flag, x, duration: 250, ease: 'Stepped', easeParams: [6] });
    }
  }

  private quit(): void {
    if (this.dialog) return;
    this.choose('Leave this duel?', this.playing ? 'The clock is still running.' : '', ['Keep playing', 'Leave'], (i) => { if (i === 1) this.scene.start('menu'); }, 0);
  }

  private finish(): void {
    this.dialog?.close();
    this.playing = false;
    this.paint();
    this.hands.forEach((h) => { h.enabled = false; });
    const { seats, mode, stop } = this.setup, { winner, totals, rounds, rack } = this.duel;
    const won = winner === 0;
    if (stop !== undefined && won) clearStop(stop);
    const used = new Set(this.duel.claims.map((c) => c.word));
    const missed = shared.lex.solve(rack).find((c) => c.tier <= 4 && c.word.length > 2 && !used.has(c.word));
    const title = winner === null ? "It's a draw!" : !this.duo && won ? 'You win!' : `${seats[winner].animal.name} wins${this.duo ? '!' : ''}`;
    const mood = (i: number) => ({ key: seats[i].animal.id, mood: winner === null ? 'calm' as const : winner === i ? 'happy' as const : 'sad' as const });
    duckMusic(1100); play(won || this.duo ? 'win' : 'lose');
    const score = mode === 'last' ? `Rounds: ${rounds[0]} - ${rounds[1]}` : `${totals[0]} - ${totals[1]}`;
    const next = stop !== undefined && won;
    // A short pause stops a late button press from skipping the result.
    this.time.delayedCall(700, () => this.choose(title, `${score}${missed ? `\nNobody found ${missed.word.toUpperCase()}` : ''}`, next ? ['Onward!'] : ['Rematch', 'Menu'],
      (i) => (!next && i === 0 ? this.scene.restart(this.setup) : this.scene.start('menu')), undefined,
      { card: { tone: winner === null ? 'draw' : won || this.duo ? 'win' : 'lose', left: mood(0), right: mood(1) } }));
  }
}
