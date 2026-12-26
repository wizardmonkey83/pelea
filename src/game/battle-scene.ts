import type Phaser from 'phaser';
import { answerBattle, wantsHelper } from '../core/ai.ts';
import {
  MAX_STRIKES, NO_ANSWER, callHelper, canCallHelper, isWalkover, resolveBattle, type Answer, type BattleResult, type Conquest,
} from '../core/conquest.ts';
import { SAVANNA } from '../core/map.ts';
import { RACK_SIZE, scoreWord } from '../core/words.ts';
import { BaseScene, type Action } from './base-scene.ts';
import { Hand } from './hand.ts';
import { play } from './sfx.ts';
import { shared, type MatchSetup } from './state.ts';
import { C, H, W, button, label, panel } from './theme.ts';

const HUMAN = 0;
const BATTLE_MS = 45_000;
const LOCK_MS = 2000;
const STEP = 96;

export interface BattleData extends MatchSetup { g: Conquest; from: number; to: number; done: (r: BattleResult) => void }

export class BattleScene extends BaseScene {
  private d!: BattleData;
  private hand: Hand | null = null;
  private rack = '';
  private phase: 'intro' | 'spell' | 'wait' | 'result' = 'intro';
  private startedAt = 0;
  private strikes = 0;
  private mine: Answer = NO_ANSWER;
  private theirs: Answer = NO_ANSWER;
  private rivalReady = false;
  private lastBeep = 0;
  private bar!: Phaser.GameObjects.Rectangle;
  private status!: Phaser.GameObjects.Text;
  private crowd!: Phaser.GameObjects.Container;
  private rivalCards: Phaser.GameObjects.Image[] = [];
  private result: BattleResult | null = null;

  constructor() { super('battle'); }
  init(data: BattleData): void { this.d = data; }

  private get myPatch(): number { return this.d.g.patches[this.d.from].owner === HUMAN ? this.d.from : this.d.to; }
  private get rivalPatch(): number { return this.myPatch === this.d.from ? this.d.to : this.d.from; }
  private size(patch: number): number { return this.d.g.patches[patch].squad.length; }

  create(): void {
    this.setupInput();
    this.hand = null; this.phase = 'intro'; this.strikes = 0; this.rivalReady = false; this.result = null;
    this.mine = this.theirs = NO_ANSWER; this.lastBeep = 0;
    const { human, rival, g, from, to } = this.d;
    this.add.rectangle(W / 2, H / 2, W, H, C.night).setInteractive();
    this.add.rectangle(W / 4, 380, W / 2, 470, human.dark);
    this.add.rectangle((W * 3) / 4, 380, W / 2, 470, rival.dark);
    this.add.rectangle(W / 2, 380, 10, 470, C.gold);
    label(this, W / 2, 44, `Battle for ${SAVANNA.patches[to].name}`, 48, C.gold);
    const role = (p: number) => (p === from ? 'attacks' : 'defends');
    label(this, W / 4, 184, `${human.name} (you) ${role(this.myPatch)}`, 34);
    label(this, (W * 3) / 4, 184, `${rival.name} ${role(this.rivalPatch)}`, 34);
    this.bar = this.add.rectangle(110, 108, W - 220, 24, C.gold).setOrigin(0, 0.5);
    this.status = label(this, W / 2, 680, '', 36);
    this.crowd = this.add.container(0, 0);
    this.rack = shared.lex.dealRack(Math.random);
    this.drawCrowd();

    if (canCallHelper(g, this.rivalPatch) && wantsHelper(this.size(this.rivalPatch), this.size(this.myPatch))) {
      callHelper(g, this.rivalPatch); this.status.setText(`${rival.name} calls a helper!`); this.drawCrowd();
    }
    if (canCallHelper(g, this.myPatch)) {
      const { helpers } = g.players[HUMAN];
      this.choose('Call a helper?', `You have ${helpers}. Helpers add a letter and stay with the squad.\nYour squad: ${this.size(this.myPatch)}     Rival squad: ${this.size(this.rivalPatch)}`, ['Call helper', 'Save it'], (i) => {
        if (i === 0) { callHelper(g, this.myPatch); play('good'); this.drawCrowd(); }
        this.countdown();
      });
    } else this.countdown();
  }

  private drawCrowd(): void {
    this.crowd.removeAll(true); this.rivalCards = [];
    for (const [patch, centre] of [[this.myPatch, W / 4], [this.rivalPatch, (W * 3) / 4]]) {
      const squad = this.d.g.patches[patch].squad;
      squad.forEach((born, i) => {
        const x = centre + (i - (squad.length - 1) / 2) * STEP;
        const img = this.add.image(x, 490, (born === HUMAN ? this.d.human : this.d.rival).id).setScale(4.5).setFlipX(patch === this.rivalPatch);
        this.tweens.add({ targets: img, y: 482, duration: 380, yoyo: true, repeat: -1, delay: i * 70, ease: 'Stepped', easeParams: [2] });
        this.crowd.add(img);
        if (patch === this.rivalPatch) {
          const card = this.add.image(x, 340, 'card-back').setScale(4).setVisible(false);
          this.rivalCards.push(card); this.crowd.add(card);
        }
      });
    }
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
    const { rival, skill } = this.d;
    this.phase = 'spell'; this.startedAt = this.time.now;
    // A lone attacker or defender is impossible here, so both sides can always spell something.
    this.theirs = answerBattle(shared.lex, this.rack, this.size(this.rivalPatch), rival, skill, Math.random);
    const limit = this.size(this.myPatch);
    this.hand = new Hand(this, W / 2, 800, 340, this.rack, limit, true);
    this.hand.placeWord(W / 4);
    this.hand.enabled = true;
    this.status.setText(`Use up to ${limit} letters`);
    label(this, W / 2, 905, 'Type or arrows   Enter: play word   Space: shuffle   Backspace: undo   Esc: give up', 26, 0xb9a3b5);
    label(this, W / 2, 942, 'Controller   A: pick   B: undo   X: shuffle   Y: play word   Start: give up', 26, 0xb9a3b5);
    button(this, W / 2 - 330, 1015, 290, 'Shuffle', () => this.hand?.mix(), C.panelLight);
    button(this, W / 2, 1015, 290, 'Play word', () => this.submit());
    button(this, W / 2 + 330, 1015, 290, 'Give up', () => this.giveUp(), C.panelLight);
  }

  update(time: number): void {
    this.pollPads(time);
    if (this.phase !== 'spell' && this.phase !== 'wait') return;
    const elapsed = this.time.now - this.startedAt;
    const left = Math.max(0, BATTLE_MS - elapsed);
    this.bar.setScale(left / BATTLE_MS, 1).setFillStyle(left < 10_000 ? C.red : C.gold);
    if (!this.rivalReady && elapsed >= Math.min(this.theirs.timeMs, BATTLE_MS)) this.raiseRival();
    if (this.phase === 'spell') {
      if (left < 5000 && Math.ceil(left / 1000) !== this.lastBeep) { this.lastBeep = Math.ceil(left / 1000); play('hurry'); }
      if (left === 0) {
        const word = this.hand!.word;
        this.lockIn(shared.lex.has(word) ? word : '', BATTLE_MS);
      }
    }
  }

  private raiseRival(): void {
    this.rivalReady = true;
    this.rivalCards.forEach((c, i) => { c.setVisible(true).setY(430); this.tweens.add({ targets: c, y: 340, duration: 160, delay: i * 30 }); });
    if (this.phase === 'spell') { this.status.setText(`${this.d.rival.name} is ready!`); play('hurry'); } else this.time.delayedCall(500, () => this.finish());
  }

  protected onKey(e: KeyboardEvent): boolean {
    if (this.phase !== 'spell' || !this.hand) return false;
    if (/^[a-z]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { if (!e.repeat) this.hand.type(e.key.toLowerCase()); return true; }
    if (e.key === 'Backspace') { this.hand.undo(); return true; }
    if (e.key === ' ') { this.hand.mix(); return true; }
    if (e.key === 'Enter') { if (!e.repeat) this.submit(); return true; }
    if (e.key === 'Escape') { this.giveUp(); return true; }
    return false;
  }

  protected onAction(a: Action): void {
    if (this.phase === 'result') { if (a === 'ok') this.leave(); return; }
    if (this.phase !== 'spell' || !this.hand) return;
    if (a === 'left' || a === 'right') this.hand.move(a === 'left' ? -1 : 1);
    if (a === 'ok' || a === 'up') this.hand.pickAtCursor();
    if (a === 'back' || a === 'down') this.hand.undo();
    if (a === 'alt') this.hand.mix();
    if (a === 'submit') this.submit();
    if (a === 'menu') this.giveUp();
  }

  private submit(): void {
    if (this.phase !== 'spell' || !this.hand?.ready || !this.hand.word) return;
    const { word } = this.hand;
    if (shared.lex.has(word)) { play('good'); this.lockIn(word, this.time.now - this.startedAt); return; }
    this.strikes++; play('bad');
    if (this.strikes >= MAX_STRIKES) { this.status.setText('Three bad words. You lose this one!'); this.lockIn('', BATTLE_MS); return; }
    this.status.setText(`${word.toUpperCase()} is not a word!  Strike ${this.strikes} of ${MAX_STRIKES}`);
    this.hand.lock(LOCK_MS);
  }

  private giveUp(): void {
    // The clock keeps running, so nobody can pause to think.
    this.choose('Give up this battle?', 'The clock is still running.', ['Keep spelling', 'Give up'], (i) => { if (i === 1 && this.phase === 'spell') this.lockIn('', BATTLE_MS); }, 0);
  }

  private lockIn(word: string, timeMs: number): void {
    this.dialog?.close();
    this.hand!.enabled = false;
    this.mine = word ? { word, score: scoreWord(word), timeMs, solvedAll: word.length === RACK_SIZE } : NO_ANSWER;
    this.phase = 'wait';
    if (this.rivalReady) { this.time.delayedCall(500, () => this.finish()); return; }
    if (word) this.status.setText('Word locked in...');
    // The rival's real time still decides ties; only the wait is shortened.
    this.time.delayedCall(1100, () => { if (!this.rivalReady) this.raiseRival(); });
  }

  private finish(): void {
    if (this.phase === 'result') return;
    const { g, from, to, rival } = this.d;
    const attacking = this.myPatch === from;
    const walkover = isWalkover(g, to);
    this.phase = 'result';
    const best = walkover ? undefined : shared.lex.solve(this.rack, this.size(this.myPatch)).find((c) => c.tier <= 5);
    const r = (this.result = resolveBattle(g, from, to, attacking ? this.mine : this.theirs, attacking ? this.theirs : this.mine));
    const won = (r.winner === 'attacker') === attacking;

    this.crowd.removeAll(true); this.hand?.root.destroy(); this.hand = null;
    this.children.list.filter((o) => 'y' in o && (o as Phaser.GameObjects.Text).y > 640).forEach((o) => o !== this.status && (o as Phaser.GameObjects.Text).setVisible(false));
    this.status.setVisible(false);
    const showWord = (a: Answer, x: number, winner: boolean) => {
      const word = a.word || '-';
      if (a.word) [...a.word].forEach((c, i) => {
        const cx = x + (i - (a.word.length - 1) / 2) * STEP;
        const parts = [this.add.image(cx, 330, 'card').setScale(4), label(this, cx, 322, c.toUpperCase(), 52, C.ink)];
        parts.forEach((p) => { p.setAlpha(0); this.tweens.add({ targets: p, alpha: 1, duration: 60, delay: 90 * i }); });
      }); else label(this, x, 330, walkover ? '' : word, 60);
      label(this, x, 480, walkover ? '' : `${a.score} points`, 58, winner ? C.gold : 0xb9a3b5);
    };
    showWord(this.mine, W / 4, won); showWord(this.theirs, (W * 3) / 4, !won);

    const lines: string[] = [];
    if (walkover) lines.push('A lone animal cannot hold a patch.');
    else if (this.mine.score === this.theirs.score && this.mine.score > 0) lines.push(`Tied on points - the faster word wins (${(this.mine.timeMs / 1000).toFixed(1)}s vs ${(this.theirs.timeMs / 1000).toFixed(1)}s)`);
    if (r.recruits) lines.push(`${won ? 'You gain' : `${rival.name} gains`} ${r.recruits} recruit${r.recruits > 1 ? 's' : ''}!`);
    if (r.stampedeBonus && attacking) lines.push(`Stampede! +${r.stampedeBonus} when you end your turn`);
    if (r.stampedeLost && attacking) lines.push('Your stampede is over.');
    const helpers = r.helpersEarned[attacking ? 'attacker' : 'defender'];
    if (helpers) lines.push(`You earned ${helpers} helper${helpers > 1 ? 's' : ''}!`);
    if (best) lines.push(this.mine.score >= best.score ? 'You found a top word!' : `You could have played ${best.word.toUpperCase()} for ${best.score}`);
    panel(this, W / 2, 800, 1240, 300, C.panel, won ? C.gold : C.red);
    label(this, W / 2, 705, won ? 'You win!' : `${rival.name} wins`, 64, won ? C.gold : C.red);
    label(this, W / 2, 835, lines.join('\n'), 32);
    button(this, W / 2, 1010, 320, 'Continue', () => this.leave());
    play(won ? 'win' : 'lose');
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
