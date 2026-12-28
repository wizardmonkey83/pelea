import type Phaser from 'phaser';
import type { Action } from './base-scene.ts';
import { BaseScene } from './base-scene.ts';
import { pads, seats } from './controllers.ts';
import { prompt } from './hints.ts';
import { holdMusic } from './music.ts';
import { play } from './sfx.ts';
import { C, H, W, button, drawn, label, panel, place, title } from './theme.ts';

/** Ignore the keyboard briefly, so someone still typing cannot dismiss this by accident. */
const KEY_GUARD_MS = 1000;
const COUNTDOWN_MS = 2400;

export interface PauseData { from: string; lost: number[]; duo: boolean }

/** Covers the match when a controller drops out. It hides the letters, so unplugging buys no thinking time. */
export class PauseScene extends BaseScene {
  private d!: PauseData;
  private queue: number[] = [];
  private openFor = 0;
  private left = 0;
  private title!: Phaser.GameObjects.Text;
  private body!: Phaser.GameObjects.Text;
  private count!: Phaser.GameObjects.Text;
  private prompt!: Phaser.GameObjects.Container;
  protected override joins = false;

  constructor() { super('pause'); }
  init(data: PauseData): void { this.d = data; }

  create(): void {
    this.setupInput();
    this.queue = []; this.openFor = 0;
    holdMusic(true);
    this.add.zone(W / 2, H / 2, W, H).setInteractive();
    place(this, W / 2, H / 2, drawn(this, 'ui-night', W, H, (c) => { const g = c.createRadialGradient(W / 2, H * 0.45, 80, W / 2, H / 2, W * 0.62); g.addColorStop(0, '#34437f'); g.addColorStop(1, '#10152f'); c.fillStyle = g; c.fillRect(0, 0, W, H); }));
    panel(this, W / 2, H / 2 + 30, 1120, 760);
    this.title = title(this, W / 2, 290, 'Paused', 84);
    this.body = label(this, W / 2, 440, '', 38).setLineSpacing(8);
    this.count = label(this, W / 2, 620, '', 150, C.gold);
    this.prompt = this.add.container(0, 0, [
      prompt(this, W / 2, 640, 'A', 'Carry on with a controller', 34, true),
      prompt(this, W / 2, 730, 'Enter', 'Carry on with the keyboard', 34, false),
      button(this, W / 2, 850, 340, 'Use keyboard', () => this.useKeyboard()),
    ]);
    play('bad');
    this.onLost(this.d.lost);
  }

  /** Also called if another controller goes while this is open. */
  protected override onLost(players: number[]): void {
    for (const p of players) { seats.release(p); if (!this.queue.includes(p)) this.queue.push(p); }
    this.queue.sort();
    this.paint();
  }

  private paint(): void {
    const [player] = this.queue, waiting = player !== undefined;
    this.prompt.setVisible(waiting); this.count.setVisible(!waiting);
    this.title.setText(waiting ? 'Paused' : 'Get ready');
    this.body.setText(!waiting ? '' : `${this.d.duo ? `Player ${player + 1}'s` : 'Your'} controller disconnected.\nReconnect it, then press A${this.d.duo ? ` on player ${player + 1}'s controller` : ''}.`);
    if (!waiting) this.left = COUNTDOWN_MS;
  }
  private seated(): void { this.queue.shift(); play('good'); this.paint(); }
  private useKeyboard(): void { if (this.queue.length) this.seated(); }

  protected onAction(a: Action, pad: number): void {
    const [player] = this.queue;
    if (a !== 'ok' || player === undefined) return;
    if (pad < 0) { if (this.openFor >= KEY_GUARD_MS) this.useKeyboard(); } else if (seats.claim(player, pad)) this.seated();
  }

  update(time: number, delta: number): void {
    this.openFor += delta;
    this.pollPads(time);
    if (this.queue.length || seats.lost(pads().map((p) => p.index)).length) return;
    this.left -= delta;
    this.count.setText(`${Math.max(1, Math.ceil(this.left / (COUNTDOWN_MS / 3)))}`);
    if (this.left > 0) return;
    holdMusic(false);
    if (this.scene.isPaused(this.d.from)) this.scene.resume(this.d.from);
    this.scene.stop();
  }
}
