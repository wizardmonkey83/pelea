import Phaser from 'phaser';
import { HERO_W, dressCard, popIn, type CardLook } from './cards.ts';
import { pads, seats, type Device } from './controllers.ts';
import { dialogHints, type Hint } from './controls.ts';
import { HintBar } from './hints.ts';
import { C, H, W, label, panel } from './theme.ts';
import { play } from './sfx.ts';

export type Action = 'left' | 'right' | 'up' | 'down' | 'ok' | 'back' | 'alt' | 'submit' | 'menu';

const KEYS: Record<string, Action> = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  Enter: 'ok', ' ': 'ok', Escape: 'back', e: 'submit', E: 'submit', p: 'menu', P: 'menu',
};
// Standard gamepad layout: A, B, X, Y, Start, d-pad.
const BUTTONS: [number, Action][] = [[0, 'ok'], [1, 'back'], [2, 'alt'], [3, 'submit'], [9, 'menu'], [12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']];

const STEERING: Action[] = ['left', 'right', 'up', 'down'];

export interface Dialog { act: (a: Action) => void; close: () => void }

/** Shared keyboard and controller handling, plus a simple choice dialog. */
export abstract class BaseScene extends Phaser.Scene {
  private held = new Map<number, Map<Action, number>>();
  private fresh = true;
  private bars: HintBar[] = [];
  private polledAt = 0;
  private skipped = 0;
  private resumed = false;
  /** Whether a spare controller can join a two-player match here. */
  protected joins = true;
  /** Milliseconds on this scene's clock. Unlike Phaser's `time.now`, it stands still while the scene is paused. */
  now = 0;
  protected dialog: Dialog | null = null;

  /** `pad` is the controller's browser index, or -1 for keyboard. */
  protected abstract onAction(action: Action, pad: number): void;
  /** Return true when the scene has used the key itself. */
  protected onKey(_e: KeyboardEvent): boolean { return false; }

  protected setupInput(): void {
    this.dialog = null; this.fresh = true; this.held.clear(); this.bars = []; this.resumed = false;
    // Read keys from the window: Phaser replays its queue when several arrive in one frame, doubling letters.
    const onKeyDown = (e: KeyboardEvent) => {
      if (!this.scene.isActive()) return;
      seats.use(null);
      if (['Tab', 'ArrowUp', 'ArrowDown', ' ', 'Backspace'].includes(e.key)) e.preventDefault();
      if (!this.dialog && this.onKey(e)) return;
      const action = KEYS[e.key];
      if (action && !(e.repeat && !['left', 'right', 'up', 'down'].includes(action))) this.route(action, -1);
    };
    window.addEventListener('keydown', onKeyDown);
    const reset = () => { this.fresh = true; this.resumed = true; };
    this.events.on('resume', reset);
    this.events.once('shutdown', () => {
      window.removeEventListener('keydown', onKeyDown);
      this.events.off('resume', reset);
    });
  }

  private route(action: Action, pad: number): void {
    if (this.dialog) this.dialog.act(action);
    else this.onAction(action, pad);
  }

  /** Button prompts that follow whichever device is in use. */
  protected hints(x: number, y: number, read: (d: Device) => Hint[], size = 24, device = (): Device => seats.latest(pads().map((p) => p.index)), align: 'centre' | 'left' = 'centre'): HintBar {
    const bar = new HintBar(this, x, y, () => { const d = device(); return { hints: read(d), pad: d === 'pad' }; }, size, align);
    this.bars.push(bar);
    return bar;
  }

  /** A player's controller has gone: stop everything until they are ready. */
  protected onLost(lost: number[]): void {
    this.scene.launch('pause', { from: this.scene.key, lost, duo: seats.isDuo });
    this.scene.pause();
  }

  protected pollPads(now: number): void {
    if (this.resumed) { this.skipped += now - this.polledAt; this.resumed = false; }
    this.polledAt = now; this.now = now - this.skipped;
    const list = pads(), connected = list.map((p) => p.index);
    for (const slot of this.held.keys()) if (!connected.includes(slot)) this.held.delete(slot);
    const lost = seats.lost(connected);
    if (lost.length) { this.onLost(lost); return; }
    const pressed: [Action, number][] = [];
    list.forEach((pad) => {
      const slot = pad.index;
      const before = this.held.get(slot) ?? new Map<Action, number>();
      const down = new Set<Action>(BUTTONS.filter(([b]) => pad.buttons[b]?.pressed).map(([, a]) => a));
      const [x = 0, y = 0] = pad.axes;
      if (Math.abs(x) > 0.55 && Math.abs(x) >= Math.abs(y)) down.add(x < 0 ? 'left' : 'right');
      else if (Math.abs(y) > 0.55) down.add(y < 0 ? 'up' : 'down');
      const after = new Map<Action, number>();
      for (const a of down) {
        const next = before.get(a);
        const repeats = a === 'left' || a === 'right';
        if (next === undefined) {
          // Buttons already held when a scene opens must be released first.
          if (!this.fresh) pressed.push([a, slot]);
          after.set(a, now + 320);
        } else if (repeats && now >= next) { pressed.push([a, slot]); after.set(a, now + 130); } else after.set(a, next);
      }
      this.held.set(slot, after);
    });
    this.fresh = false;
    for (const [a, slot] of pressed) {
      if (!this.scene.isActive()) break;
      if (this.joins && !STEERING.includes(a) && seats.join(slot)) { play('good'); continue; }
      seats.use(slot);
      this.route(a, slot);
    }
    this.bars = this.bars.filter((b) => b.root.active);
    this.bars.forEach((b) => b.refresh());
  }

  protected choose(title: string, body: string, options: string[], done: (index: number) => void, backIndex = options.length - 1, extra: { start?: number; card?: CardLook } = {}): void {
    const layer = this.add.container(0, 0).setDepth(1000), { card } = extra;
    const pop = this.add.container(0, 0);
    const text = label(this, W / 2, 0, body, 30);
    const h = 310 + text.height, sides = card ? 2 * HERO_W : 0;
    const w = Math.max(860, options.length * 330 + 80 + sides, text.width + 100 + sides, card ? title.length * 36 + 120 : 0);
    const top = H / 2 - h / 2;
    layer.add([this.add.rectangle(W / 2, H / 2, W, H, 0x000000, card ? 0.68 : 0.55).setInteractive(), pop]);
    if (card) { dressCard(this, pop, W / 2, H / 2, w, h, title, card); popIn(this, pop, W / 2, H / 2); }
    else pop.add([panel(this, W / 2, H / 2, w, h, C.panel, C.gold), label(this, W / 2, top + 58, title, 44, C.gold)]);
    pop.add([
      text.setY(top + 104 + text.height / 2),
      this.hints(W / 2, H / 2 + h / 2 - 46, dialogHints).root,
    ]);
    let index = extra.start ?? 0;
    const boxes = options.map((option, i) => {
      const x = W / 2 + (i - (options.length - 1) / 2) * 330;
      const box = this.add.rectangle(x, H / 2 + h / 2 - 122, 300, 66, C.panelLight).setInteractive({ useHandCursor: true });
      box.on('pointerover', () => { index = i; paint(); }).on('pointerdown', () => finish(i));
      pop.add([box, label(this, x, H / 2 + h / 2 - 124, option, 30)]);
      return box;
    });
    const paint = () => boxes.forEach((b, i) => b.setFillStyle(i === index ? 0x9c4a1c : C.panelLight).setStrokeStyle(i === index ? 5 : 0, C.gold));
    const close = () => { layer.destroy(); this.dialog = null; };
    const finish = (i: number) => { close(); play('pick'); done(i); };
    this.dialog = {
      close,
      act: (a) => {
        if (a === 'left' || a === 'right') { index = (index + (a === 'left' ? -1 : 1) + options.length) % options.length; play('tick'); paint(); }
        if (a === 'ok') finish(index);
        if (a === 'back') finish(backIndex);
      },
    };
    paint();
  }
}
