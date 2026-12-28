import Phaser from 'phaser';
import { CARD_INK, HERO_W, dressCard, popIn, type CardLook } from './cards.ts';
import { pads, seats } from './controllers.ts';
import { CONTROLS } from './controls.ts';
import { chip } from './hints.ts';
import { C, FACE, H, W, button, buttonText, drawn, label, panel, place, plate, sharpen, spot, surface, title } from './theme.ts';
import { isMuted, play, toggleMute } from './sfx.ts';
import { ICONS } from './toy.ts';
import { musicOn, toggleMusic } from './music.ts';

export type Action = 'left' | 'right' | 'up' | 'down' | 'ok' | 'back' | 'alt' | 'submit' | 'menu';

const KEYS: Record<string, Action> = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  Enter: 'ok', ' ': 'ok', Escape: 'back', Backspace: 'back', e: 'submit', E: 'submit', p: 'menu', P: 'menu',
};
// Standard gamepad layout: A, B, X, Y, Start, d-pad.
const BUTTONS: [number, Action][] = [[0, 'ok'], [1, 'back'], [2, 'alt'], [3, 'submit'], [9, 'menu'], [12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']];

const STEERING: Action[] = ['left', 'right', 'up', 'down'];

/** A heading, then a line or two about it. */
const HOW_TO: [string, string][] = [
  ['Goal', 'Take every patch on the map.'],
  ['Attack', 'Pick one of your patches, then a rival patch next to it.'],
  ['Spell', 'Both sides get the same 8 letters, and one letter per animal. The highest score wins; ties go to the faster word. Three bad words lose the battle. Two players each get different letters worth the same in total.'],
  ['Win', 'Your squad marches in, leaving one behind. Beat a bigger squad to gain recruits.'],
  ['Move', 'Pick one of your patches, then another of yours next to it. Both rest until next turn.'],
  ['End turn', 'Press E, or Y on a controller. Each of your patches grows by one animal, up to 8.'],
  ['Stampede', 'Keep winning with the same squad to earn bonus animals when your turn ends.'],
  ['Helpers', 'Words fill your basket with berries. A full basket, or an 8-letter word, earns a helper to call into battle.'],
  ['Rivals', 'Every animal has its own IQ. A low one sticks to short, common words; the highest uses every letter it can and knows the whole dictionary.'],
  ['Tug-of-war', 'Every word you claim pulls the rope, and nobody can claim it twice. Using all 8 letters scores double. Drag the other team into the pit.'],
];

/** The words one player made, for a result card. */
export interface WordList { head: string; words: string[] }
/** How wide each player's list is, and how many words fit before the writing shrinks. */
const LIST_W = 430, LIST_FULL = 24;

export type PanelKind = 'settings' | 'help';
export interface Dialog { act: (a: Action) => void; close: () => void }

/** Shared keyboard and controller handling, plus a simple choice dialog. */
export abstract class BaseScene extends Phaser.Scene {
  private held = new Map<number, Map<Action, number>>();
  private fresh = true;
  private polledAt = 0;
  private skipped = 0;
  private resumed = false;
  /** Whether a spare controller can join a two-player match here. */
  protected joins = true;
  /** Milliseconds on this scene's clock. Unlike Phaser's `time.now`, it stands still while the scene is paused. */
  now = 0;
  private shown: Dialog | null = null;
  /** Who may answer the open dialog in a two-player match. Unless it is meant for player 2, that is player 1, who runs the game. */
  private asked: number | null = null;
  protected get dialog(): Dialog | null { return this.shown; }
  protected set dialog(d: Dialog | null) { this.shown = d; this.asked = null; this.onDialog(!!d); }
  /** Runs the moment a dialog opens or closes. */
  protected onDialog(_open: boolean): void { /* Most scenes carry on. */ }

  /** `pad` is the controller's browser index, or -1 for keyboard. */
  protected abstract onAction(action: Action, pad: number): void;
  /** Return true when the scene has used the key itself. */
  protected onKey(_e: KeyboardEvent): boolean { return false; }

  protected setupInput(): void {
    sharpen(this);
    this.dialog = null; this.fresh = true; this.held.clear(); this.resumed = false;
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
    if (this.dialog) { if (seats.may(this.asked ?? 0, pad)) this.dialog.act(action); }
    else this.onAction(action, pad);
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
  }

  protected choose(name: string, body: string, options: string[], done: (index: number) => void, backIndex = options.length - 1, extra: { start?: number; card?: CardLook; /** Shown side by side under the text. */ lists?: WordList[]; /** Can be waved away with Pause or a click outside it. */ light?: boolean; /** In a two-player match, the player this is for, if not player 1. */ player?: number } = {}): void {
    const layer = this.add.container(0, 0).setDepth(1000), { card } = extra;
    const pop = this.add.container(0, 0);
    // A result is dark on cream, and a short score is written large.
    const tile = !!card, [first, ...rest] = body.split('\n'), big = tile && first.length < 12;
    const score = big ? label(this, W / 2, 0, first, 64, CARD_INK) : null;
    const text = label(this, W / 2, 0, big ? rest.join('\n') : body, 30, tile ? CARD_INK : C.cream);
    const lists = (extra.lists ?? []).map(({ head, words }, i) => {
      const x = W / 2 + (i ? 1 : -1) * (LIST_W / 2 + 15), size = words.length > LIST_FULL ? 24 : 27;
      return { head: label(this, x, 0, head, 32, 0x9c4a1c), body: label(this, x, 0, words.join('   ') || 'no words', size, CARD_INK).setWordWrapWidth(LIST_W) };
    });
    const listed = lists.length ? 62 + Math.max(...lists.map((l) => l.body.height)) : 0;
    const h = 310 + text.height + listed + (big ? 60 : 0) - (tile ? 40 : 0), sides = card ? 2 * HERO_W : 0;
    const w = Math.max(860, options.length * 330 + 80 + sides, Math.max(text.width, lists.length * (LIST_W + 30)) + 100 + sides, card ? name.length * 36 + 120 : 0);
    const top = H / 2 - h / 2;
    const shade = this.add.rectangle(W / 2, H / 2, W, H, 0x0c1030, card ? 0.68 : 0.6).setInteractive();
    if (extra.light) shade.on('pointerdown', (p: Phaser.Input.Pointer) => { const { x, y } = spot(p); if (Math.abs(x - W / 2) > w / 2 || Math.abs(y - H / 2) > h / 2) finish(backIndex); });
    layer.add([shade, pop]);
    if (card) { dressCard(this, pop, W / 2, H / 2, w, h, name, card); popIn(this, pop, W / 2, H / 2); }
    else { pop.add([panel(this, W / 2, H / 2, w, h), title(this, W / 2, top + 62, name, 46)]); popIn(this, pop, W / 2, H / 2); }
    pop.add(text.setY(top + (big ? 164 : 104) + text.height / 2));
    for (const { head, body: made } of lists) {
      const y = text.y + text.height / 2 + 34;
      pop.add([head.setY(y), made.setY(y + 24 + made.height / 2)]);
    }
    if (score) pop.add(score.setY(top + 118));
    const foot = H / 2 + h / 2 - (tile ? 82 : 122);
    let index = extra.start ?? 0;
    const faces: Phaser.GameObjects.Image[] = [];
    options.forEach((option, i) => {
      const x = W / 2 + (i - (options.length - 1) / 2) * 330;
      const box = this.add.zone(x, foot, 300, 76).setInteractive({ useHandCursor: true });
      box.on('pointerover', () => { index = i; paint(); }).on('pointerdown', () => finish(i));
      pop.add([faces[i] = plate(this, x, foot, 300, 76, FACE.off), buttonText(this, x, foot, option, 30), box]);
    });
    const paint = () => faces.forEach((f, i) => f.setTexture(surface(this, 300, 76, i === index ? FACE.on : FACE.off)));
    const close = () => { layer.destroy(); this.dialog = null; };
    const finish = (i: number) => { close(); play('pick'); done(i); };
    this.dialog = {
      close,
      act: (a) => {
        if (a === 'left' || a === 'right') { index = (index + (a === 'left' ? -1 : 1) + options.length) % options.length; play('tick'); paint(); }
        if (a === 'ok') finish(index);
        if (a === 'back' || (a === 'menu' && extra.light)) finish(backIndex);
      },
    };
    this.asked = extra.player ?? null;
    paint();
  }

  /** Read-only: the controls are the same for everyone. */
  protected showControls(after: () => void): void {
    const cols = [150, 640, 960, 1290, 1560], top = 218;
    const layer = this.add.container(0, 0).setDepth(1000);
    layer.add([
      this.add.rectangle(W / 2, H / 2, W, H, 0x0c1030, 0.72).setInteractive(),
      panel(this, W / 2, 536, 1740, 990), title(this, W / 2, 100, 'Controls', 56),
      ...['', 'Controller', 'Keyboard', 'Shared: P1', 'Shared: P2'].map((t, i) => label(this, cols[i], 165, t, 30, C.gold, 0)),
    ]);
    let y = top;
    for (const { title, rows } of CONTROLS) {
      layer.add(label(this, cols[0], y, title, 30, C.mist, 0));
      y += 48;
      for (const [action, ...devices] of rows) {
        layer.add(label(this, cols[0], y, action, 28, C.cream, 0));
        devices.forEach((keys, i) => { let x = cols[i + 1]; for (const k of keys) x += chip(this, layer, k, x, y, 24, i === 0) + 8; });
        y += 48;
      }
      y += 14;
    }
    layer.add([
      label(this, W / 2, 880, 'Two players: use a controller each, a controller and the keyboard, or share the keyboard.\nPlayer 1 runs the game: only they can pause, change settings or leave.', 26),
    ]);
    const close = () => { layer.destroy(); this.dialog = null; };
    const back = () => { close(); play('undo'); after(); };
    layer.add(this.add.zone(W / 2, 964, 400, 70).setInteractive({ useHandCursor: true }).on('pointerdown', back));
    this.dialog = { close, act: (a) => { if (a === 'ok' || a === 'back' || a === 'menu') back(); } };
  }

  /** Closed with Back, Pause, a click outside, or the corner icon that opened it. */
  protected settings(start = 0): void {
    const layer = this.add.container(0, 0).setDepth(1000), wide = 760, tall = 500, top = H / 2 - tall / 2, list = this.add.container(0, 0); let at = start;
    const rows: { name: string; on?: () => boolean; does: () => void }[] = [
      { name: 'Sounds', on: () => !isMuted(), does: toggleMute }, { name: 'Music', on: musicOn, does: toggleMusic },
      { name: 'Controls', does: () => { close(); this.showControls(() => this.settings(2)); } },
    ];
    const close = () => { layer.destroy(); this.dialog = null; }, done = () => { close(); play('undo'); this.panelClosed(); };
    const pick = (i: number) => { at = i; rows[i].does(); play('pick'); if (list.active) paint(); };
    const outside = (p: Phaser.Input.Pointer) => { const { x, y } = spot(p); if (Math.abs(x - W / 2) > wide / 2 || Math.abs(y - H / 2) > tall / 2) done(); };
    layer.add([this.add.rectangle(W / 2, H / 2, W, H, 0x0c1030, 0.6).setInteractive().on('pointerdown', outside), panel(this, W / 2, H / 2, wide, tall), title(this, W / 2, top + 70, 'Settings', 52), list]);
    const paint = () => {
      list.removeAll(true);
      rows.forEach(({ name, on }, i) => {
        const y = top + 190 + i * 116, picked = i === at;
        const zone = this.add.zone(W / 2, y, wide - 80, 96).setInteractive({ useHandCursor: true }).on('pointermove', () => { if (at !== i) { at = i; paint(); } }).on('pointerdown', () => pick(i));
        list.add([plate(this, W / 2, y, wide - 80, 96, { top: picked ? 0x4a5da6 : 0x33417a, bottom: picked ? 0x35458a : 0x273364, edge: picked ? C.gold : 0x4a5a96, line: picked ? 4 : 2, r: 22, shade: 0.25 }), label(this, W / 2 - wide / 2 + 84, y - 1, name, 36, C.cream, 0)]);
        const x = W / 2 + wide / 2 - 130;
        if (on) list.add([label(this, x - 84, y - 1, on() ? 'On' : 'Off', 28, on() ? C.green : C.mist), this.toggle(x, y, on())]);
        else list.add(label(this, x + 32, y - 3, '›', 58, C.gold));
        list.add(zone);
      });
    };
    this.dialog = { close, act: (a) => {
      if (a === 'up' || a === 'down') { at = (at + (a === 'up' ? -1 : 1) + rows.length) % rows.length; play('tick'); paint(); }
      if (a === 'ok' || ((a === 'left' || a === 'right') && rows[at].on)) pick(at);
      if (a === 'back' || a === 'menu') done();
    } };
    this.asked = null; paint(); popIn(this, layer, W / 2, H / 2);
  }
  /** A switch. */
  private toggle(x: number, y: number, on: boolean): Phaser.GameObjects.Image {
    return place(this, x, y, drawn(this, `ui-switch-${on}`, 104, 56, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 56); g.addColorStop(0, on ? '#3f9a4b' : '#1a2248'); g.addColorStop(1, on ? '#62c56d' : '#2a3566'); c.fillStyle = g; c.beginPath(); c.roundRect(2, 4, 100, 48, 24); c.fill();
      c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 6; c.shadowOffsetY = 3; c.fillStyle = on ? '#ffffff' : '#a9b5dc'; c.beginPath(); c.arc(on ? 78 : 26, 28, 19, 0, Math.PI * 2); c.fill();
    }));
  }

  protected help(): void {
    const layer = this.add.container(0, 0).setDepth(1000), wide = 1480, tall = 960, left = (W - wide) / 2, top = (H - tall) / 2;
    const close = () => { layer.destroy(); this.dialog = null; }, done = () => { close(); play('undo'); this.panelClosed(); };
    const outside = (p: Phaser.Input.Pointer) => { const { x, y } = spot(p); if (Math.abs(x - W / 2) > wide / 2 || Math.abs(y - H / 2) > tall / 2) done(); };
    layer.add([
      this.add.rectangle(W / 2, H / 2, W, H, 0x0c1030, 0.72).setInteractive().on('pointerdown', outside),
      panel(this, W / 2, H / 2, wide, tall), title(this, W / 2, top + 68, 'How to play', 54),
    ]);
    const rows = HOW_TO.map(([head, text]) => ({ head: label(this, left + 70, 0, head, 34, C.gold, 0), text: label(this, left + 320, 0, text, 28, C.cream, 0).setWordWrapWidth(wide - 390).setLineSpacing(4) }));
    // Share out whatever room the words leave, with a thin line between rows.
    const from = top + 118, room = tall - 118 - 118, gap = (room - rows.reduce((n, r) => n + r.text.height, 0)) / rows.length;
    let y = from;
    rows.forEach(({ head, text }, i) => {
      const h = text.height + gap;
      if (i) layer.add(this.add.rectangle(W / 2, y, wide - 140, 2, C.cream, 0.14));
      layer.add([head.setY(y + h / 2), text.setY(y + h / 2)]);
      y += h;
    });
    layer.add(button(this, W / 2, top + tall - 62, 260, 'Got it', done));
    this.dialog = { close, act: (a) => { if (a === 'ok' || a === 'back' || a === 'menu') done(); } };
  }

  // ---- corner icons ----
  /** Which corner panel is showing. */
  protected openPanel: PanelKind | null = null;
  protected corners: { kind: PanelKind; img: Phaser.GameObjects.Image }[] = [];
  /** The icon a keyboard or controller has stepped to. */
  private pointed: PanelKind | null = null;
  protected addCorners(): void {
    this.openPanel = null; this.pointed = null;
    this.corners = (['settings', 'help'] as const).map((kind) => {
      // Above the dialogs, so that the same icon closes what it opened.
      const img = this.add.image(kind === 'settings' ? 84 : W - 84, H - 84, ICONS[kind]).setDepth(1100).setInteractive({ useHandCursor: true });
      img.on('pointerdown', () => this.togglePanel(kind)).on('pointerover', () => img.setScale(1.1)).on('pointerout', () => this.pointCorner(this.pointed));
      return { kind, img };
    });
  }
  protected pointCorner(kind: PanelKind | null): void {
    this.pointed = kind;
    this.corners.forEach(({ kind: k, img }) => img.setTexture(ICONS[k] + (this.openPanel === k || kind === k ? '-on' : '')).setScale(kind === k ? 1.15 : 1));
  }
  protected panelClosed(): void { this.openPanel = null; this.pointCorner(this.pointed); }
  /** Whether a corner panel may open just now. */
  protected get free(): boolean { return !this.dialog; }
  /** Opens a panel, closes it if it was already open, or swaps one for the other. */
  protected togglePanel(kind: PanelKind): void {
    const was = this.openPanel;
    if (was) { this.dialog?.close(); this.panelClosed(); play('undo'); if (was === kind) return; }
    if (!this.free) return;
    if (!was) play('pick');
    this.openPanel = kind; this.pointCorner(this.pointed);
    if (kind === 'settings') this.settings(); else this.help();
  }
}
