import type Phaser from 'phaser';
import { answerBattle, decide, wantsHelper } from '../core/ai.ts';
import type { Animal } from '../core/animals.ts';
import {
  BASKET_SIZE, MAX_SQUAD, NO_ANSWER, callHelper, canCallHelper, endTurn, forage, hasActions, isWalkover, moveSquad, moveTargets, newConquest, owned,
  resolveBattle, stampedeAnimals, targets, type BattleResult, type Conquest,
} from '../core/conquest.ts';
import { MAP_H, MAP_W, type Terrain } from '../core/map.ts';
import { shuffle } from '../core/rng.ts';
import { BaseScene, type Action } from './base-scene.ts';
import type { BattleData } from './battle-scene.ts';
import { pads, seats as padSeats } from './controllers.ts';
import { mapHints } from './controls.ts';
import { clearStop } from './save.ts';
import { duckMusic, playMusic } from './music.ts';
import { play } from './sfx.ts';
import type { ForageData } from './solo-scene.ts';
import { makeTerrain } from './sprites.ts';
import { isDuo, keyOf, shared, terrainOf, type MatchSetup, type Seat } from './state.ts';
import { C, H, W, button, hex, label, panel } from './theme.ts';

const SCALE = 5;
const LEFT = (W - MAP_W * SCALE) / 2;
const TOP = 138;
/** Foraging lasts a while longer than the fight itself, so there is time to find a good word. */
const FORAGE_EXTRA_MS = 10_000;
const FORAGE_MIN_MS = 20_000;
const FORAGE_MAX_MS = 45_000;

export class ConquestScene extends BaseScene {
  private setup!: MatchSetup;
  private g!: Conquest;
  /** In turn order, which is shuffled for each match; indexes match patch owners. */
  private seats: Seat[] = [];
  private terrain!: Terrain;
  private duo = false;
  /** Foraging is offered once per rival's turn, so big matches keep moving. */
  private foraged = false;
  private cursor = 0;
  private selected: number | null = null;
  private busy = false;
  private moving: { from: number; to: number; count: number; max: number } | null = null;
  private tints: Phaser.GameObjects.Image[] = [];
  private edges: Phaser.GameObjects.Image[] = [];
  private squads!: Phaser.GameObjects.Container;
  private hud!: Phaser.GameObjects.Container;
  private hint!: Phaser.GameObjects.Text;
  private toastText!: Phaser.GameObjects.Text;

  constructor() { super('conquest'); }
  init(data: MatchSetup): void { this.setup = data; }

  create(): void {
    this.setupInput();
    const { biome } = this.setup;
    playMusic('map', keyOf(biome));
    const terrain = (this.terrain = terrainOf(biome));
    makeTerrain(this, biome, terrain);
    this.seats = shuffle(this.setup.seats, Math.random);
    this.duo = isDuo(this.seats);
    padSeats.begin(this.duo, pads().map((p) => p.index));
    this.g = newConquest(terrain.neighbours, this.seats.length, Math.random);
    this.selected = null; this.moving = null; this.busy = false;
    const art = (key: string, y = TOP) => this.add.image(LEFT, y, key).setOrigin(0).setScale(SCALE);
    art(`terrain-${biome.id}`);
    this.tints = terrain.centres.map((_, i) => art(`patch-${biome.id}-${i}`).setAlpha(0.5));
    art(`scenery-${biome.id}`);
    this.edges = terrain.centres.map((_, i) => art(`edge-${biome.id}-${i}`).setVisible(false));
    this.squads = this.add.container(0, 0);
    this.hud = this.add.container(0, 0);
    this.hint = label(this, 90, 1000, '', 28, C.cream, 0);
    this.hints(90, 1050, mapHints, 24, () => padSeats.device(this.turnSeat.human ?? 0), 'left');
    this.toastText = label(this, W / 2, H / 2, '', 56, C.gold).setDepth(500).setAlpha(0).setStroke(hex(C.ink), 12);
    button(this, W - 210, 1020, 290, 'End turn', () => this.finishTurn());

    const zone = this.add.zone(LEFT, TOP, MAP_W * SCALE, MAP_H * SCALE).setOrigin(0).setInteractive();
    const under = (p: Phaser.Input.Pointer) => terrain.cells[Math.floor((p.y - TOP) / SCALE) * MAP_W + Math.floor((p.x - LEFT) / SCALE)] ?? -1;
    zone.on('pointermove', (p: Phaser.Input.Pointer) => { const id = under(p); if (id >= 0 && id !== this.cursor && !this.moving) { this.cursor = id; this.refresh(); } });
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.dialog || this.moving) return;
      const id = under(p);
      if (id >= 0) { this.cursor = id; this.press(id); } else { this.selected = null; this.refresh(); }
    });
    this.cursor = owned(this.g, this.me)[0];
    this.refresh();
    this.startTurn();
  }

  update(time: number): void {
    this.pollPads(time);
    const pulse = 0.55 + 0.45 * Math.sin(time / 160);
    const reach = this.reach();
    this.edges.forEach((e, i) => { if (reach.includes(i) && i !== this.cursor) e.setAlpha(pulse); });
  }

  /** The only person's seat, or player 1's. */
  private get me(): number { return this.seats.findIndex((s) => s.human === 0); }
  private get turnSeat(): Seat { return this.seats[this.g.turn]; }
  private animal(owner: number): Animal { return this.seats[owner].animal; }
  private get mine(): boolean { return !this.busy && this.turnSeat.human !== null && this.g.winner === null; }
  private reach(): number[] {
    return this.selected === null ? [] : [...targets(this.g, this.selected), ...moveTargets(this.g, this.selected)];
  }

  // ---- input ----
  protected onAction(a: Action, pad: number): void {
    // With a controller each, only the player whose turn it is can steer. The keyboard is always shared.
    if (this.duo && pad >= 0 && a !== 'menu' && padSeats.bothPads && this.turnSeat.human !== padSeats.playerOf(pad)) return;
    if (this.moving) { this.adjustMove(a); return; }
    if (a === 'left' || a === 'right' || a === 'up' || a === 'down') this.steer(a);
    if (a === 'ok') this.press(this.cursor);
    if (a === 'submit') this.finishTurn();
    if (a === 'menu' || (a === 'back' && this.selected === null)) {
      this.choose('Paused', '', ['Keep playing', 'Leave match'], (i) => { if (i === 1) this.scene.start('menu'); }, 0);
    } else if (a === 'back') { this.selected = null; play('undo'); this.refresh(); }
  }

  private steer(a: 'left' | 'right' | 'up' | 'down'): void {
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

  private press(id: number): void {
    if (!this.mine) return;
    const { g } = this;
    if (this.selected !== null && this.selected !== id) {
      const from = this.selected;
      if (targets(g, from).includes(id)) { this.selected = null; this.battle(from, id); return; }
      if (moveTargets(g, from).includes(id)) {
        const max = Math.min(g.patches[from].squad.length - 1, MAX_SQUAD - g.patches[id].squad.length);
        this.moving = { from, to: id, count: max, max };
        this.showMove(); return;
      }
    }
    const usable = targets(g, id).length + moveTargets(g, id).length > 0;
    this.selected = this.selected === id || !usable ? null : id;
    play(usable ? 'pick' : 'bad');
    this.refresh();
  }

  private moveBox: Phaser.GameObjects.Container | null = null;
  private showMove(): void {
    this.moveBox?.destroy();
    const m = this.moving!;
    const step = (n: number) => this.adjustMove(n < 0 ? 'left' : 'right');
    this.moveBox = this.add.container(0, 0, [
      this.add.rectangle(W / 2, H / 2, W, H, 0, 0.35).setInteractive(),
      panel(this, W / 2, H / 2, 820, 330, C.panel, C.gold),
      label(this, W / 2, H / 2 - 105, `Move to ${this.setup.biome.patches[m.to].name}`, 40, C.gold),
      label(this, W / 2, H / 2 - 20, `${m.count}`, 84),
      label(this, W / 2, H / 2 + 38, 'Both patches rest until next turn', 24, 0xb9a3b5),
      button(this, W / 2 - 170, H / 2 - 20, 90, '<', () => step(-1)), button(this, W / 2 + 170, H / 2 - 20, 90, '>', () => step(1)),
      button(this, W / 2 - 160, H / 2 + 105, 280, 'Move', () => this.adjustMove('ok')), button(this, W / 2 + 160, H / 2 + 105, 280, 'Cancel', () => this.adjustMove('back'), C.panelLight),
    ]).setDepth(400);
  }
  private adjustMove(a: Action): void {
    const m = this.moving!;
    if (a === 'left' || a === 'right') { m.count = Math.min(m.max, Math.max(1, m.count + (a === 'left' ? -1 : 1))); play('tick'); this.showMove(); return; }
    if (a !== 'ok' && a !== 'back') return;
    this.moveBox?.destroy(); this.moveBox = null; this.moving = null; this.selected = null;
    if (a === 'ok') { moveSquad(this.g, m.from, m.to, m.count); play('good'); } else play('undo');
    this.refresh();
    if (a === 'ok') this.autoEnd();
  }

  // ---- turns ----
  private toast(text: string, ms = 1300): void {
    this.toastText.setText(text).setAlpha(1).setY(H / 2);
    this.tweens.killTweensOf(this.toastText);
    this.tweens.add({ targets: this.toastText, alpha: 0, y: H / 2 - 40, delay: ms, duration: 300 });
  }

  private startTurn(): void {
    this.foraged = false;
    if (this.turnSeat.human !== null) {
      this.busy = false; this.cursor = owned(this.g, this.g.turn)[0];
      this.toast(this.duo ? `Player ${this.turnSeat.human + 1}: ${this.turnSeat.animal.name}'s turn` : 'Your turn'); this.refresh(); this.autoEnd();
    } else {
      this.busy = true; this.toast(`${this.turnSeat.animal.name}'s turn`); this.refresh();
      this.time.delayedCall(1500, () => this.rivalStep());
    }
  }
  private autoEnd(): void {
    if (this.mine && !hasActions(this.g)) { this.busy = true; this.time.delayedCall(900, () => this.finishTurn(true)); }
  }
  private finishTurn(forced = false): void {
    if ((!this.mine && !forced) || this.dialog || this.moving) return;
    this.busy = true; this.selected = null;
    const { stampede } = endTurn(this.g);
    play('good');
    this.toast(stampede ? `Stampede! +${stampede} bonus animals` : 'Every patch grows', 900);
    this.refresh();
    this.time.delayedCall(1300, () => this.startTurn());
  }
  private rivalStep(): void {
    const d = decide(this.g, this.turnSeat.animal, Math.random);
    if (d.type === 'end') { this.finishTurn(true); return; }
    this.cursor = d.to; this.selected = d.from; this.refresh();
    this.time.delayedCall(850, () => {
      this.selected = null;
      if (d.type === 'move') { moveSquad(this.g, d.from, d.to, d.count); play('tick'); this.refresh(); this.time.delayedCall(600, () => this.rivalStep()); } else this.battle(d.from, d.to);
    });
  }

  private battle(from: number, to: number): void {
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
    const data: BattleData = { ...this.setup, seats: this.seats, g: this.g, from, to, done: (r) => this.afterBattle(r) };
    this.scene.launch('battle', data);
    this.scene.pause();
  }
  /** Two AIs fight off-screen while the player forages for berries. */
  private rivalsFight(from: number, to: number): void {
    const { g } = this;
    for (const [mine, theirs] of [[from, to], [to, from]]) {
      if (canCallHelper(g, mine) && wantsHelper(g.patches[mine].squad.length, g.patches[theirs].squad.length)) callHelper(g, mine);
    }
    const rack = shared.lex.dealRack(Math.random);
    const [a, d] = [from, to].map((p) => {
      const seat = this.seats[g.patches[p].owner];
      return answerBattle(shared.lex, rack, g.patches[p].squad.length, seat.animal, seat.skill, Math.random);
    });
    const settle = (helpers: number) => {
      const attacker = this.animal(g.patches[from].owner).name, defender = this.animal(g.patches[to].owner).name;
      const result = resolveBattle(g, from, to, a, d);
      this.toast(helpers ? 'You earned a helper!' : result.winner === 'attacker' ? `${attacker} takes ${this.setup.biome.patches[to].name}` : `${defender} holds on`, 900);
      this.afterBattle(result);
    };
    if (this.foraged) { play('tick'); settle(0); return; }
    this.foraged = true;
    const slowest = Math.max(...[a, d].map((x) => (Number.isFinite(x.timeMs) ? x.timeMs : 0)));
    const data: ForageData = {
      rivals: [this.seats[g.patches[from].owner], this.seats[g.patches[to].owner]], seat: this.seats[this.me], rack,
      lengthMs: Math.min(FORAGE_MAX_MS, Math.max(FORAGE_MIN_MS, slowest + FORAGE_EXTRA_MS)),
      done: (mine) => settle(forage(g, this.me, mine)),
    };
    this.scene.launch('forage', data);
    this.scene.pause();
  }
  private afterBattle(_result: BattleResult): void {
    playMusic('map', keyOf(this.setup.biome));
    this.refresh();
    // A solo player who has lost every patch is out, even if rivals are still fighting.
    if (this.g.winner !== null || (!this.duo && owned(this.g, this.me).length === 0)) { this.gameOver(); return; }
    if (this.turnSeat.human !== null) { this.busy = false; this.refresh(); this.autoEnd(); } else this.time.delayedCall(700, () => this.rivalStep());
  }
  private gameOver(): void {
    this.busy = true;
    const { winner } = this.g, { stop, biome } = this.setup;
    const won = winner === this.me;
    if (stop !== undefined && won) clearStop(stop);
    duckMusic(1100); play(won || this.duo ? 'win' : 'lose');
    // The winner faces whoever they beat. Out early, a solo player sees who is still standing.
    const happy = winner ?? this.g.turn, sad = won || this.duo ? this.seats.findIndex((_, i) => i !== happy) : this.me;
    const hero = (i: number) => ({ key: this.animal(i).id, mood: i === happy ? 'happy' as const : 'sad' as const });
    const left = this.duo ? this.me : won ? happy : sad, right = left === happy ? sad : happy;
    const shown = this.duo ? winner! : this.me;
    const best = this.g.players[shown].bestWord;
    const next = stop !== undefined && won;
    this.choose(!this.duo && won ? `${biome.name} is yours!` : winner === null ? 'You are out of animals!' : `${this.animal(winner).name} rules ${biome.name}`,
      `${this.g.round} round${this.g.round > 1 ? 's' : ''}  -  ${this.g.players[shown].words} words${best ? `  -  best: ${best.toUpperCase()}` : ''}`,
      next ? ['Onward!'] : ['Play again', 'Menu'], (i) => (!next && i === 0 ? this.scene.restart(this.setup) : this.scene.start('menu')), undefined,
      { card: { tone: won || this.duo ? 'win' : 'lose', left: hero(left), right: hero(right) } });
  }

  // ---- drawing ----
  private refresh(): void {
    const { g } = this;
    const reach = this.reach();
    this.squads.removeAll(true);
    g.patches.forEach((p, i) => {
      this.tints[i].setTint(this.animal(p.owner).colour);
      const isCursor = i === this.cursor, isPicked = i === this.selected;
      this.edges[i].setVisible(isCursor || isPicked || reach.includes(i)).setAlpha(1)
        .setTint(isPicked ? C.gold : reach.includes(i) ? (g.patches[i].owner === g.turn ? C.green : C.red) : 0xffffff);
      if (isPicked) this.edges[i].setTint(C.gold);
      const { x, y } = this.terrain.centres[i];
      const cx = LEFT + x * SCALE, cy = TOP + y * SCALE;
      const n = p.squad.length, back = Math.floor(n / 2);
      p.squad.forEach((born, k) => {
        const rear = k < back, count = rear ? back : n - back, at = rear ? k : k - back;
        const img = this.add.image(cx + (at - (count - 1) / 2) * 50, cy + (rear ? -28 : 14), this.animal(born).id).setScale(3).setFlipX(p.owner % 2 === 1);
        if (p.tired) img.setTint(0x9a8a9a);
        this.squads.add(img);
      });
      const badge = this.add.rectangle(cx, cy + 58, 52, 38, this.animal(p.owner).dark).setStrokeStyle(4, C.cream);
      this.squads.add([badge, label(this, cx, cy + 56, `${n}`, 28)]);
    });
    this.drawHud();
    const here = g.patches[this.cursor];
    let tip = `${!this.duo && here.owner === this.me ? 'Yours' : `${this.animal(here.owner).name}'s`}, ${here.squad.length} animal${here.squad.length > 1 ? 's' : ''}`;
    if (this.mine) {
      if (this.selected === null) tip += here.owner !== this.g.turn ? '.  Select one of your patches to attack.' : here.tired ? '.  Resting after a move.' : here.squad.length < 2 ? '.  Too few to act.' : '.  Press to select.';
      else if (this.cursor === this.selected) tip += '.  Red: attack   Green: move   Back: cancel';
      else if (reach.includes(this.cursor)) tip += here.owner === this.g.turn ? '.  Press to move animals.' : '.  Press to attack!';
    }
    this.hint.setText(`${this.setup.biome.patches[this.cursor].name}:  ${tip}`);
  }

  private drawHud(): void {
    this.hud.removeAll(true);
    const small = this.seats.length > 2;
    const at = small ? [225, 645, 1275, 1695] : [350, W - 350];
    const w = small ? 400 : 600, bar = small ? 170 : 300;
    this.seats.forEach(({ animal: a, human }, i) => {
      const p = this.g.players[i], x = at[i], count = owned(this.g, i).length;
      const side = small || i === 0 ? -1 : 1, mid = x - side * (small ? 50 : 45), start = mid - bar / 2;
      const who = this.duo ? `P${human! + 1} ${a.name}` : human !== null ? `${a.name} (you)` : a.name;
      const card = this.add.container(0, 0, [
        panel(this, x, 68, w, 112, a.dark, this.g.turn === i ? C.gold : C.panelLight),
        this.add.image(x + side * (w / 2 - 60), 68, a.id).setScale(small ? 4.5 : 5).setFlipX(side === 1),
        label(this, mid, 38, small ? `${who}  ${count}` : `${who}   ${count} patches`, small ? 26 : 30),
        this.add.rectangle(start, 88, bar, 26, C.ink).setOrigin(0, 0.5),
        this.add.rectangle(start + 3, 88, Math.max(1, (bar - 6) * (p.berries / BASKET_SIZE)), 20, 0xd8405f).setOrigin(0, 0.5),
        this.add.image(start - 26, 88, 'berry').setScale(small ? 3 : 4),
        label(this, mid + bar / 2 + 36, 88, `+${p.helpers}`, 32, p.helpers ? C.gold : 0xb9a3b5),
      ]);
      this.hud.add(card.setAlpha(count ? 1 : 0.4));
    });
    const bonus = stampedeAnimals(this.g);
    this.hud.add([label(this, W / 2, 48, `Round ${this.g.round}`, 40, C.gold), label(this, W / 2, 96, bonus ? `Stampede +${bonus}` : this.setup.biome.name, 28, bonus ? C.red : C.cream)]);
  }
}
