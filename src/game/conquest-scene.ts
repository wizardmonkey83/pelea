import type Phaser from 'phaser';
import { decide } from '../core/ai.ts';
import type { Animal } from '../core/animals.ts';
import {
  BASKET_SIZE, MAX_SQUAD, NO_ANSWER, canCallHelper, endTurn, hasActions, isWalkover, moveSquad, moveTargets, newConquest, owned,
  resolveBattle, stampedeAnimals, targets, type BattleResult, type Conquest,
} from '../core/conquest.ts';
import { MAP_H, MAP_W, SAVANNA } from '../core/map.ts';
import { BaseScene, type Action } from './base-scene.ts';
import type { BattleData } from './battle-scene.ts';
import { play } from './sfx.ts';
import { shared, type MatchSetup } from './state.ts';
import { C, H, W, button, hex, label, panel } from './theme.ts';

const SCALE = 5;
const LEFT = (W - MAP_W * SCALE) / 2;
const TOP = 138;
export const HUMAN = 0;

export class ConquestScene extends BaseScene {
  private setup!: MatchSetup;
  private g!: Conquest;
  private animals!: [Animal, Animal];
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
    const { terrain } = shared;
    this.animals = [this.setup.human, this.setup.rival];
    this.g = newConquest(terrain.neighbours, 2, Math.random);
    // Either side may open; the later player always gets the head-start animals.
    if (Math.random() < 0.5) {
      this.g.patches.forEach((p) => { p.owner = 1 - p.owner; p.squad.fill(p.owner); });
      this.g.turn = 1;
    }
    this.selected = null; this.moving = null; this.busy = false;
    const art = (key: string, y = TOP) => this.add.image(LEFT, y, key).setOrigin(0).setScale(SCALE);
    art('terrain');
    this.tints = terrain.centres.map((_, i) => art(`patch-${i}`).setAlpha(0.42));
    art('scenery');
    this.edges = terrain.centres.map((_, i) => art(`edge-${i}`).setVisible(false));
    this.squads = this.add.container(0, 0);
    this.hud = this.add.container(0, 0);
    this.hint = label(this, 90, 1018, '', 28, C.cream, 0);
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
    this.cursor = owned(this.g, HUMAN)[0];
    this.refresh();
    this.startTurn();
  }

  update(time: number): void {
    this.pollPads(time);
    const pulse = 0.55 + 0.45 * Math.sin(time / 160);
    const reach = this.reach();
    this.edges.forEach((e, i) => { if (reach.includes(i) && i !== this.cursor) e.setAlpha(pulse); });
  }

  private get mine(): boolean { return !this.busy && this.g.turn === HUMAN && this.g.winner === null; }
  private reach(): number[] {
    return this.selected === null ? [] : [...targets(this.g, this.selected), ...moveTargets(this.g, this.selected)];
  }

  // ---- input ----
  protected onAction(a: Action): void {
    if (this.moving) { this.adjustMove(a); return; }
    if (a === 'left' || a === 'right' || a === 'up' || a === 'down') this.steer(a);
    if (a === 'ok') this.press(this.cursor);
    if (a === 'submit') this.finishTurn();
    if (a === 'menu' || (a === 'back' && this.selected === null)) {
      this.choose('Paused', '', ['Keep playing', 'Leave match'], (i) => { if (i === 1) this.scene.start('menu'); }, 0);
    } else if (a === 'back') { this.selected = null; play('undo'); this.refresh(); }
  }

  private steer(a: 'left' | 'right' | 'up' | 'down'): void {
    const { centres } = shared.terrain;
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
      label(this, W / 2, H / 2 - 105, `Move to ${SAVANNA.patches[m.to].name}`, 40, C.gold),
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
    if (this.g.turn === HUMAN) {
      this.busy = false; this.toast('Your turn'); this.refresh(); this.autoEnd();
    } else {
      this.busy = true; this.toast(`${this.animals[1].name}'s turn`); this.refresh();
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
    const d = decide(this.g, this.animals[1], Math.random);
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
      const name = SAVANNA.patches[to].name;
      const result = resolveBattle(this.g, from, to, NO_ANSWER, NO_ANSWER);
      play('good');
      this.toast(`${name} falls without a fight!`, 900);
      this.time.delayedCall(1100, () => this.afterBattle(result));
      this.refresh();
      return;
    }
    const data: BattleData = { ...this.setup, g: this.g, from, to, done: (r) => this.afterBattle(r) };
    this.scene.launch('battle', data);
    this.scene.pause();
  }
  private afterBattle(_result: BattleResult): void {
    this.refresh();
    if (this.g.winner !== null) { this.gameOver(); return; }
    if (this.g.turn === HUMAN) { this.busy = false; this.refresh(); this.autoEnd(); } else this.time.delayedCall(700, () => this.rivalStep());
  }
  private gameOver(): void {
    const won = this.g.winner === HUMAN;
    play(won ? 'win' : 'lose');
    const best = this.g.players[HUMAN].bestWord;
    this.choose(won ? 'The savanna is yours!' : `${this.animals[1].name} rules the savanna`,
      `${this.g.round} round${this.g.round > 1 ? 's' : ''}  -  ${this.g.players[HUMAN].words} words${best ? `  -  best: ${best.toUpperCase()}` : ''}`,
      ['Play again', 'Menu'], (i) => (i === 0 ? this.scene.restart(this.setup) : this.scene.start('menu')));
  }

  // ---- drawing ----
  private refresh(): void {
    const { g } = this;
    const reach = this.reach();
    this.squads.removeAll(true);
    g.patches.forEach((p, i) => {
      this.tints[i].setTint(this.animals[p.owner].colour);
      const isCursor = i === this.cursor, isPicked = i === this.selected;
      this.edges[i].setVisible(isCursor || isPicked || reach.includes(i)).setAlpha(1)
        .setTint(isPicked ? C.gold : reach.includes(i) ? (g.patches[i].owner === g.turn ? C.green : C.red) : 0xffffff);
      if (isPicked) this.edges[i].setTint(C.gold);
      const { x, y } = shared.terrain.centres[i];
      const cx = LEFT + x * SCALE, cy = TOP + y * SCALE;
      const n = p.squad.length, back = Math.floor(n / 2);
      p.squad.forEach((born, k) => {
        const rear = k < back, count = rear ? back : n - back, at = rear ? k : k - back;
        const img = this.add.image(cx + (at - (count - 1) / 2) * 50, cy + (rear ? -28 : 14), this.animals[born].id).setScale(3).setFlipX(p.owner === 1);
        if (p.tired) img.setTint(0x9a8a9a);
        this.squads.add(img);
      });
      const badge = this.add.rectangle(cx, cy + 58, 52, 38, this.animals[p.owner].dark).setStrokeStyle(4, C.cream);
      this.squads.add([badge, label(this, cx, cy + 56, `${n}`, 28)]);
    });
    this.drawHud();
    const here = g.patches[this.cursor];
    let tip = `${here.owner === HUMAN ? 'Yours' : `${this.animals[1].name}'s`}, ${here.squad.length} animal${here.squad.length > 1 ? 's' : ''}`;
    if (this.mine) {
      if (this.selected === null) tip += here.owner !== HUMAN ? '.  Select one of your patches to attack.' : here.tired ? '.  Resting after a move.' : here.squad.length < 2 ? '.  Too few to act.' : '.  Press to select.';
      else if (this.cursor === this.selected) tip += '.  Red: attack   Green: move   Back: cancel';
      else if (reach.includes(this.cursor)) tip += here.owner === HUMAN ? '.  Press to move animals.' : '.  Press to attack!';
    }
    this.hint.setText(`${SAVANNA.patches[this.cursor].name}:  ${tip}`);
  }

  private drawHud(): void {
    this.hud.removeAll(true);
    this.animals.forEach((a, i) => {
      const p = this.g.players[i], x = i === 0 ? 350 : W - 350, side = i === 0 ? -1 : 1;
      const active = this.g.turn === i;
      this.hud.add([
        panel(this, x, 68, 600, 112, a.dark, active ? C.gold : C.panelLight),
        this.add.image(x + side * 235, 68, a.id).setScale(5).setFlipX(i === 1),
        label(this, x - side * 45, 38, `${a.name}   ${owned(this.g, i).length} patches`, 30),
        this.add.rectangle(x - side * 45 - 150, 88, 300, 26, C.ink).setOrigin(0, 0.5),
        this.add.rectangle(x - side * 45 - 147, 88, Math.max(1, 294 * (p.berries / BASKET_SIZE)), 20, 0xd8405f).setOrigin(0, 0.5),
        this.add.image(x - side * 45 - 178, 88, 'berry').setScale(4),
        label(this, x - side * 45 + 190, 88, `+${p.helpers}`, 32, p.helpers ? C.gold : 0xb9a3b5),
      ]);
    });
    const bonus = stampedeAnimals(this.g);
    this.hud.add([label(this, W / 2, 48, `Round ${this.g.round}`, 40, C.gold), label(this, W / 2, 96, bonus ? `Stampede +${bonus}` : SAVANNA.name, 28, bonus ? C.red : C.cream)]);
  }
}
