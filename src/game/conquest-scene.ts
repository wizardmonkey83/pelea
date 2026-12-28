import type Phaser from 'phaser';
import { badge } from './badge.ts';
import { answerBattle, decide, wantsHelper } from '../core/ai.ts';
import type { Animal } from '../core/animals.ts';
import {
  BASKET_SIZE, MAX_SQUAD, NO_ANSWER, callHelper, canCallHelper, endTurn, forage, hasActions, isWalkover, moveSquad, moveTargets, newConquest, owned,
  resolveBattle, stampedeAnimals, targets, type BattleResult, type Conquest,
} from '../core/conquest.ts';
import type { Terrain } from '../core/map.ts';
import { shuffle } from '../core/rng.ts';
import { BaseScene, type Action } from './base-scene.ts';
import type { BattleData, Duel } from './battle-scene.ts';
import { pads, seats as padSeats } from './controllers.ts';
import { duckMusic, playMusic } from './music.ts';
import { play } from './sfx.ts';
import type { ForageData } from './forage-scene.ts';
import { isDuo, keyOf, shared, terrainOf, type MatchSetup, type Seat } from './state.ts';
import { C, H, W, hex, label, spot, panel, title } from './theme.ts';

/** Foraging lasts a while longer than the fight itself, so there is time to find a good word. */
const FORAGE_EXTRA_MS = 10_000;
const FORAGE_MIN_MS = 20_000;
const FORAGE_MAX_MS = 45_000;

export type Plan = Exclude<ReturnType<typeof decide>, { type: 'end' }>;

/** The turns and rules of Conquest: one player against one to three rivals, or two players on one screen. How it looks is up to `ToyConquestScene`. */
export abstract class ConquestScene extends BaseScene {
  protected setup!: MatchSetup;
  protected g!: Conquest;
  /** In turn order, which is shuffled for each match; indexes match patch owners. */
  protected seats: Seat[] = [];
  protected terrain!: Terrain;
  protected duo = false;
  /** Foraging is offered once per rival's turn, so big matches keep moving. */
  protected foraged = false;
  protected cursor = 0;
  protected selected: number | null = null;
  protected busy = false;
  /** A battle or forage has taken over the screen. */
  protected away = false;
  /** The match has finished. */
  protected over = false;
  /** Waits during a rival's turn: before it starts, after a move, and after a battle. */
  protected pace = { start: 2400, move: 2000, battle: 2200 };
  protected moving: { from: number; to: number; count: number; max: number } | null = null;
  protected hud!: Phaser.GameObjects.Container;
  protected hint!: Phaser.GameObjects.Text;
  protected toastText!: Phaser.GameObjects.Text;

  constructor() { super('conquest'); }
  init(data: MatchSetup): void { this.setup = data; }

  create(): void {
    this.setupInput();
    const { biome } = this.setup;
    playMusic('map', keyOf(biome));
    const terrain = (this.terrain = terrainOf(biome));
    this.seats = shuffle(this.setup.seats, Math.random);
    this.duo = isDuo(this.seats);
    padSeats.begin(this.duo, pads().map((p) => p.index));
    this.g = newConquest(terrain.neighbours, this.seats.length, Math.random);
    this.selected = null; this.moving = null; this.busy = false; this.over = false; this.away = false; this.time.paused = false;
    this.drawMap();
    this.hud = this.add.container(0, 0);
    this.toastText = title(this, W / 2, H / 2, '', 64).setDepth(500).setAlpha(0);
    this.drawTools();
    this.cursor = owned(this.g, this.me)[0];
    this.refresh();
    this.open();
  }
  /** What happens before the first turn. */
  protected abstract open(): void;
  protected abstract drawMap(): void;
  protected abstract drawTools(): void;
  /** Lets everyone see what a rival is about to do, then does it. */
  protected abstract showPlan(d: Plan, then: () => void): void;
  protected abstract showMove(): void;
  protected abstract drawPatches(reach: number[]): void;
  protected abstract describe(): string;
  protected abstract animate(time: number, delta: number): void;
  /** The patch under a point on screen, or a negative number. */
  protected abstract under(x: number, y: number): number;
  protected listen(zone: Phaser.GameObjects.Zone): void {
    zone.setInteractive();
    zone.on('pointermove', (p: Phaser.Input.Pointer) => { const id = this.under(spot(p).x, spot(p).y); if (id >= 0 && id !== this.cursor && !this.moving) { this.cursor = id; this.refresh(); } });
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.dialog || this.moving) return;
      const id = this.under(spot(p).x, spot(p).y);
      if (id >= 0) { this.cursor = id; this.press(id); } else { this.selected = null; this.refresh(); }
    });
  }

  update(time: number, delta: number): void {
    this.pollPads(time);
    this.animate(time, delta);
  }
  /** Every wait stops while a menu is open: a rival's turn that ended behind one would never be passed on. */
  protected override onDialog(open: boolean): void { this.time.paused = open && !this.over; }
  /** A battle that has just begun notices a missing controller for itself. */
  protected override onLost(lost: number[]): void { if (!this.away) super.onLost(lost); }
  /** The player's seat, or player 1's. */
  protected get me(): number { return this.seats.findIndex((s) => s.human === 0); }
  protected get turnSeat(): Seat { return this.seats[this.g.turn]; }
  protected animal(owner: number): Animal { return this.seats[owner].animal; }
  protected get mine(): boolean { return !this.busy && this.turnSeat.human !== null && this.g.winner === null; }
  protected reach(): number[] {
    return this.selected === null ? [] : [...targets(this.g, this.selected), ...moveTargets(this.g, this.selected)];
  }

  // ---- input ----
  protected onAction(a: Action, pad: number): void {
    if (this.away) return;
    // Each player's controls only work on their own turn, but player 1 can pause at any time, and only they can.
    const { human } = this.turnSeat;
    if (a === 'menu' ? !padSeats.may(0, pad) : this.duo && human !== null && !padSeats.may(human, pad)) return;
    if (this.moving) { this.adjustMove(a); return; }
    if (a === 'left' || a === 'right' || a === 'up' || a === 'down') this.steer(a);
    if (a === 'ok') this.press(this.cursor);
    if (a === 'submit') this.finishTurn();
    if (a === 'menu' || (a === 'back' && this.selected === null && padSeats.may(0, pad))) {
      this.pauseMenu();
    } else if (a === 'back' && this.selected !== null) { this.selected = null; play('undo'); this.refresh(); }
  }

  protected pauseMenu(): void {
    this.choose('Paused', '', ['Keep playing', 'Settings', 'How to play', 'Leave match'], (i) => {
      if (i === 1 || i === 2) this.togglePanel(i === 1 ? 'settings' : 'help');
      if (i === 3) this.scene.start('menu');
    }, 0, { light: true });
  }

  protected steer(a: 'left' | 'right' | 'up' | 'down'): void {
    const { centres } = this.terrain;
    const from = centres[this.cursor];
    const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[a];
    let best = -1, bestScore = Infinity;
    centres.forEach((p, i) => {
      const x = p.x - from.x, y = p.y - from.y;
      const along = x * dx + y * dy, across = Math.abs(x * dy) + Math.abs(y * dx);
      if (i === this.cursor || along < 8) return;
      const score = along + across * 1.8;
      if (score < bestScore) { bestScore = score; best = i; }
    });
    if (best >= 0) { this.cursor = best; play('tick'); this.refresh(); }
  }

  protected press(id: number): void {
    if (!this.mine) return;
    const { g } = this;
    if (this.selected !== null && this.selected !== id) {
      const from = this.selected;
      if (targets(g, from).includes(id)) { this.selected = null; this.battle(from, id); return; }
      if (moveTargets(g, from).includes(id)) {
        const max = Math.min(g.patches[from].squad.length - 1, MAX_SQUAD - g.patches[id].squad.length);
        this.moving = { from, to: id, count: 0, max };
        this.showMove(); return;
      }
    }
    const usable = targets(g, id).length + moveTargets(g, id).length > 0;
    this.selected = this.selected === id || !usable ? null : id;
    play(usable ? 'pick' : 'bad');
    this.refresh();
  }

  protected moveBox: Phaser.GameObjects.Container | null = null;
  protected adjustMove(a: Action): void {
    const m = this.moving!;
    if (a !== 'ok' && a !== 'back') return;
    this.moveBox?.destroy(); this.moveBox = null; this.moving = null; this.selected = null;
    if (a === 'ok') { moveSquad(this.g, m.from, m.to, m.count); play('good'); } else play('undo');
    this.refresh();
    if (a === 'ok') this.autoEnd();
  }

  // ---- turns ----
  protected toast(text: string, ms = 1300): void {
    this.toastText.setText(text).setAlpha(1).setY(H / 2);
    this.tweens.killTweensOf(this.toastText);
    this.tweens.add({ targets: this.toastText, alpha: 0, y: H / 2 - 40, delay: ms, duration: 300 });
  }

  protected startTurn(): void {
    this.foraged = false;
    if (this.turnSeat.human !== null) {
      this.busy = false; this.cursor = owned(this.g, this.g.turn)[0];
      this.toast(this.duo ? `${this.turnSeat.animal.name}'s turn` : 'Your turn'); this.refresh(); this.autoEnd();
    } else {
      this.busy = true; this.toast(`${this.turnSeat.animal.name}'s turn`); this.refresh();
      this.time.delayedCall(this.pace.start, () => this.rivalStep());
    }
  }
  protected autoEnd(): void {
    if (this.mine && !hasActions(this.g)) { this.busy = true; this.time.delayedCall(900, () => this.finishTurn(true)); }
  }
  protected finishTurn(forced = false): void {
    if (!forced && (!this.mine || this.dialog || this.moving)) return;
    this.busy = true; this.selected = null;
    const { stampede } = endTurn(this.g);
    play('good');
    this.toast(stampede ? `Stampede! +${stampede} bonus animals` : 'Every patch grows', 900);
    this.refresh();
    this.time.delayedCall(1300, () => this.startTurn());
  }
  protected rivalStep(): void {
    const d = decide(this.g, this.turnSeat.animal, Math.random);
    if (d.type === 'end') { this.finishTurn(true); return; }
    this.showPlan(d, () => {
      this.selected = null;
      if (d.type === 'move') { moveSquad(this.g, d.from, d.to, d.count); play('tick'); this.refresh(); this.time.delayedCall(this.pace.move, () => this.rivalStep()); } else this.battle(d.from, d.to);
    });
  }

  protected battle(from: number, to: number): void {
    this.busy = true; this.refresh();
    if (isWalkover(this.g, to) && !canCallHelper(this.g, to)) {
      const name = this.setup.biome.patches[to].name;
      const result = resolveBattle(this.g, from, to, NO_ANSWER, NO_ANSWER);
      play('good');
      this.toast(`${name} falls without a fight!`, 900);
      this.time.delayedCall(1100, () => this.afterBattle(result));
      this.refresh();
      return;
    }
    if (this.seats[this.g.patches[from].owner].human === null && this.seats[this.g.patches[to].owner].human === null) { this.rivalsFight(from, to); return; }
    const data: BattleData = { ...this.setup, seats: this.seats, g: this.g, from, to, done: (r, duel) => this.afterBattle(r, duel) };
    this.away = true;
    this.scene.launch('battle', data);
    this.scene.pause();
  }
  /** Two AIs fight off-screen while the player forages for berries. */
  protected rivalsFight(from: number, to: number): void {
    const { g } = this;
    for (const [mine, theirs] of [[from, to], [to, from]]) {
      if (canCallHelper(g, mine) && wantsHelper(g.patches[mine].squad.length, g.patches[theirs].squad.length)) callHelper(g, mine);
    }
    const rack = shared.lex.dealRack(Math.random);
    const [a, d] = [from, to].map((p) => {
      const seat = this.seats[g.patches[p].owner];
      return answerBattle(shared.lex, rack, g.patches[p].squad.length, seat.animal, Math.random);
    });
    const settle = (helpers: number, words?: string[]) => {
      const attacker = this.animal(g.patches[from].owner).name, defender = this.animal(g.patches[to].owner).name;
      const result = resolveBattle(g, from, to, a, d);
      this.toast(helpers ? 'You earned a helper!' : result.winner === 'attacker' ? `${attacker} takes ${this.setup.biome.patches[to].name}` : `${defender} holds on`, 900);
      this.afterBattle(result, words && { racks: [rack], words });
    };
    if (this.foraged) { play('tick'); settle(0); return; }
    this.foraged = true;
    const slowest = Math.max(...[a, d].map((x) => (Number.isFinite(x.timeMs) ? x.timeMs : 0)));
    const data: ForageData = {
      rivals: [this.seats[g.patches[from].owner], this.seats[g.patches[to].owner]], rack,
      lengthMs: Math.min(FORAGE_MAX_MS, Math.max(FORAGE_MIN_MS, slowest + FORAGE_EXTRA_MS)),
      done: (mine) => settle(forage(g, this.me, mine), [mine.word]),
    };
    this.away = true;
    this.scene.launch('forage', data);
    this.scene.pause();
  }
  protected afterBattle(_result: BattleResult, _duel?: Duel): void {
    this.away = false;
    playMusic('map', keyOf(this.setup.biome));
    this.refresh();
    // A solo player who has lost every patch is out, even if rivals are still fighting.
    if (this.g.winner !== null || owned(this.g, this.me).length === 0) { this.gameOver(); return; }
    if (this.turnSeat.human !== null) { this.busy = false; this.refresh(); this.autoEnd(); } else this.time.delayedCall(this.pace.battle, () => this.rivalStep());
  }
  protected gameOver(): void {
    this.busy = true; this.over = true;
    const { winner } = this.g, { biome } = this.setup;
    const won = winner === this.me, { duo } = this;
    duckMusic(1100); play(won || duo ? 'win' : 'lose');
    // The winner faces whoever they beat. Out early, the player sees who is still standing.
    const happy = winner ?? this.g.turn, other = won ? this.seats.findIndex((_, i) => i !== happy) : happy;
    const hero = (i: number) => ({ key: this.animal(i).id, mood: i === happy ? 'happy' as const : 'sad' as const });
    const { words, bestWord } = this.g.players[this.me], many = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`, rounds = many(this.g.round, 'round');
    const [left, right] = duo ? [0, 1].map((h) => this.seats.findIndex((s) => s.human === h)) : [this.me, other];
    const tally = (i: number) => `${this.animal(i).name}: ${many(this.g.players[i].words, 'word')}${this.g.players[i].bestWord ? `, best ${this.g.players[i].bestWord.toUpperCase()}` : ''}`;
    this.choose(won && !duo ? `${biome.name} is yours!` : winner === null ? 'You are out of animals!' : `${this.animal(winner).name} rules ${biome.name}`,
      duo ? `Won in ${rounds}\n${tally(left)}\n${tally(right)}` : `${rounds}  -  ${many(words, 'word')}${bestWord ? `  -  best: ${bestWord.toUpperCase()}` : ''}`,
      ['Play again', 'Menu'], (i) => (i === 0 ? this.scene.restart(this.setup) : this.scene.start('menu')), undefined,
      { card: { tone: won || duo ? 'win' : 'lose', left: hero(left), right: hero(right) } });
  }

  // ---- drawing ----
  protected refresh(): void {
    this.drawPatches(this.reach());
    this.drawHud();
    this.hint.setText(this.describe());
  }

  protected drawHud(): void {
    this.hud.removeAll(true);
    this.badges();
    const bonus = stampedeAnimals(this.g);
    const round = [label(this, W / 2, 48, `Round ${this.g.round}`, 40, C.gold), label(this, W / 2, 96, bonus ? `Stampede +${bonus}` : this.setup.biome.name, 28, bonus ? C.red : C.cream)];
    round.forEach((t) => t.setStroke(hex(C.ink), 10));
    this.hud.add([panel(this, W / 2, 72, 330, 124), ...round]);
  }
  /** A round portrait for each player, ringed by the berries they have gathered. */
  private badges(): void {
    const n = this.seats.length, at = n === 2 ? [110, W - 110] : n === 3 ? [110, 290, W - 110] : [110, 290, W - 290, W - 110];
    this.seats.forEach(({ animal, human }, i) => {
      const { berries, helpers } = this.g.players[i], count = owned(this.g, i).length, x = at[i];
      const patches = `${count} patch${count === 1 ? '' : 'es'}`;
      const { root } = badge(this, x, 76, animal, human !== null && !this.duo ? 'You' : animal.name, { note: this.duo ? `Player ${human! + 1}: ${patches}` : patches, active: this.g.turn === i, flip: x > W / 2, share: berries / BASKET_SIZE });
      root.add(this.add.image(-46, -44, 'toy-berry').setScale(0.425));
      if (helpers) root.add([this.add.circle(46, 42, 21, C.gold).setStrokeStyle(4, C.ink), label(this, 46, 41, `+${helpers}`, 24, C.ink)]);
      this.hud.add(root.setAlpha(count ? 1 : 0.4));
    });
  }
}
