import type Phaser from 'phaser';
import { ANIMALS } from '../core/animals.ts';
import { BIOMES } from '../core/map.ts';
import { BaseScene, type Action } from './base-scene.ts';
import { choice, settle, slots, step, type Slot } from './choice.ts';
import { seats as padSeats, type Device } from './controllers.ts';
import { openDictionary } from './dictionary.ts';
import { chip } from './hints.ts';
import { play } from './sfx.ts';
import { makeSeat, type MatchSetup } from './state.ts';
import { PLAYER_COLOURS } from './join-scene.ts';
import { T } from './text.ts';
import { C, FACE, W, backdrop, button, drawn, framed, hex, label, place, plate, soften, spot, stand, tint, title, type Look } from './theme.ts';
import { toy } from './toy.ts';

const WIDE = 330, TALL = 690, PITCH = 356, MID = 508, TOP = MID - TALL / 2;
/** The picture in the upper part of a card. */
const VIEW = { w: WIDE - 28, h: 382, y: TOP + 14 + 191 };
/** The cleverest and least clever a rival can look on the meter. */
const IQ = { from: 55, to: 150 };
/** Two people on one keyboard choose with the same keys they spell with. */
const SPLIT: Record<string, [player: number, action: Action]> = {
  KeyW: [0, 'up'], KeyS: [0, 'down'], KeyA: [0, 'left'], KeyD: [0, 'right'], KeyE: [0, 'ok'], KeyP: [0, 'menu'], Escape: [0, 'back'],
  ArrowUp: [1, 'up'], ArrowDown: [1, 'down'], ArrowLeft: [1, 'left'], ArrowRight: [1, 'right'],
};
/** What to press to choose, to move on, to start and to go back. */
const KEYS: Record<Device, [string[], string, string, string]> = {
  pad: [['D-pad'], 'A', 'Start', 'B'], keys: [['Arrows'], 'Enter', 'P', 'Esc'], left: [['W', 'A', 'S', 'D'], 'E', 'P', 'Esc'], right: [['Arrows'], '', '', ''],
};

/** The second screen: everyone's animal, and the map. Player 1 chooses everything but player 2's animal. */
export class SetupScene extends BaseScene {
  private all: Slot[] = [];
  /** The card player 1 is on: an animal's, then the map, then the Play button. */
  private at = 0;
  private map!: Phaser.GameObjects.Image;
  private cards!: Phaser.GameObjects.Container;
  private hints!: Phaser.GameObjects.Container;
  /** The devices the hints were last drawn for. */
  private hinted = '';
  /** Set while the match waits for its words. */
  private waiting = false;
  private note!: Phaser.GameObjects.Text;
  constructor() { super('setup'); }

  create(): void {
    this.setupInput();
    this.all = slots(); settle(this.all); this.at = 0; this.hinted = ''; this.waiting = false;
    this.map = backdrop(this, `toy-menu-${BIOMES[choice.biome].id}`);
    title(this, W / 2, 80, choice.duo ? T.chooseAnimals : choice.game === 'tug' ? T.chooseRival : T.chooseRivals, 66);
    this.cards = this.add.container(0, 0); this.hints = this.add.container(0, 1034);
    this.note = label(this, W / 2, 868, '', 30, C.gold).setStroke(hex(C.ink), 9).setDepth(10);
    this.paint();
  }

  update(time: number): void {
    this.pollPads(time);
    if (this.scene.isActive()) this.drawHints();
  }

  // ---- input ----
  protected override onKey(e: KeyboardEvent): boolean {
    if (!padSeats.split) return false;
    const hit = SPLIT[e.code];
    if (hit && (!e.repeat || hit[1] === 'up' || hit[1] === 'down')) this.steer(...hit);
    return true;
  }
  protected onAction(a: Action, pad: number): void {
    const player = pad >= 0 ? padSeats.playerOf(pad) : padSeats.bothPads ? 0 : padSeats.typist;
    if (player >= 0) this.steer(player, a);
  }
  private steer(player: number, a: Action): void {
    const by = a === 'up' ? -1 : 1;
    if (this.waiting && a !== 'back') return;
    if (player === 1) {
      if (a === 'up' || a === 'down' || a === 'left' || a === 'right') this.change(1, a === 'left' ? -1 : by);
      return;
    }
    if (a === 'menu') { this.launch(); return; }
    if (a === 'back') { play('undo'); this.scene.start('menu'); return; }
    if (a === 'left') this.go(-1);
    if (a === 'right') this.go(1);
    if (this.at > this.all.length) { if (a === 'ok') this.launch(); return; }
    if (a === 'up' || a === 'down') this.change(this.at, by);
    if (a === 'ok') this.go(1);
  }
  /** Moves player 1 along, past player 2's card. */
  private go(by: 1 | -1): void {
    const last = this.all.length + 1;
    let to = this.at + by;
    if (this.all[to]?.player === 1) to += by;
    if (to < 0 || to > last) { play('bad'); return; }
    this.at = to; play('tick'); this.paint();
  }
  private change(card: number, by: 1 | -1): void {
    if (this.waiting) return;
    if (card === this.all.length) choice.biome = (choice.biome + by + BIOMES.length) % BIOMES.length; else step(this.all, card, by);
    play('pick'); this.paint();
  }

  /** Starts the match, once the words of its language are in. */
  private launch(): void {
    if (this.waiting) return;
    this.waiting = true; this.note.setText('');
    // Usually they are, and the note is never seen.
    const slow = this.time.delayedCall(150, () => this.note.setText(T.loadingWords));
    openDictionary().then(() => { if (this.waiting && this.scene.isActive()) this.begin(); }, (err: unknown) => {
      console.error(err);
      if (!this.waiting || !this.scene.isActive()) return;
      slow.remove(); this.waiting = false; this.note.setText(T.noWords); play('bad');
    });
  }
  private begin(): void {
    const biome = BIOMES[choice.biome], seats = this.all.flatMap((s) => { const a = s.get(); return a === null ? [] : [makeSeat(ANIMALS[a], s.player)]; });
    play('good');
    this.scene.start(choice.game, { seats, biome } satisfies MatchSetup);
  }

  // ---- drawing ----
  private paint(): void {
    this.cards.removeAll(true);
    const n = this.all.length + 1;
    for (let i = 0; i < n; i++) this.card(i, W / 2 + (i - (n - 1) / 2) * PITCH);
    this.map.setTexture(soften(this, `toy-menu-${BIOMES[choice.biome].id}`));
    this.cards.add(button(this, W / 2, 942, 440, T.play, () => this.launch(), { h: 96, size: 44, face: this.at === n ? { ...FACE.on, glow: C.gold } : FACE.on }));
  }
  /** An animal's own backcloth: rays of its colour, brightest behind it. */
  private cloth(x: number, colour: number): Phaser.GameObjects.Image {
    const { w, h, y } = VIEW;
    return place(this, x, y, drawn(this, `ui-cloth-${colour}`, w, h, (c) => {
      c.beginPath(); c.roundRect(0, 0, w, h, 24); c.clip(); c.fillStyle = hex(tint(colour, -0.12)); c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,255,255,.1)'; for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2 + 0.2; c.beginPath(); c.moveTo(w / 2, h * 0.5); c.lineTo(w / 2 + Math.cos(a) * 600, h * 0.5 + Math.sin(a) * 600); c.lineTo(w / 2 + Math.cos(a + 0.35) * 600, h * 0.5 + Math.sin(a + 0.35) * 600); c.fill(); }
      const g = c.createRadialGradient(w / 2, h * 0.48, 10, w / 2, h * 0.48, h * 0.62); g.addColorStop(0, 'rgba(255,255,255,.62)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      const d = c.createLinearGradient(0, h * 0.6, 0, h); d.addColorStop(0, 'rgba(16,14,44,0)'); d.addColorStop(1, 'rgba(16,14,44,.4)'); c.fillStyle = d; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 3; c.beginPath(); c.roundRect(1.5, 1.5, w - 3, h - 3, 22); c.stroke();
    }));
  }
  /** Round arrows at the top and bottom of a card, for whoever is changing it. */
  private arrow(x: number, y: number, up: boolean, lit: number | null): Phaser.GameObjects.Image {
    return place(this, x, y, drawn(this, `ui-arrow-${up}-${lit}`, 60, 60, (c) => {
      c.shadowColor = 'rgba(10,8,30,.5)'; c.shadowBlur = 8; c.shadowOffsetY = 3; c.fillStyle = hex(lit ?? 0x4a5a96); c.beginPath(); c.arc(30, 29, 23, 0, Math.PI * 2); c.fill(); c.shadowColor = 'transparent';
      c.strokeStyle = lit === null ? '#a9b7e6' : hex(tint(lit, -0.72)); c.lineWidth = 6; c.lineCap = c.lineJoin = 'round'; const d = up ? 1 : -1; c.beginPath(); c.moveTo(20, 29 + 5 * d); c.lineTo(30, 29 - 5 * d); c.lineTo(40, 29 + 5 * d); c.stroke();
    }));
  }
  private card(i: number, x: number): void {
    const slot = this.all[i] as Slot | undefined, second = slot?.player === 1, on = i === this.at, lit = on || second;
    const add = (...o: Phaser.GameObjects.GameObject[]) => this.cards.add(o);
    // Player 2's card is always theirs to change, so it is always lit.
    const colour = second ? PLAYER_COLOURS[1] : PLAYER_COLOURS[0], look: Look = { top: 0x3a4a8a, bottom: 0x1f2952, edge: lit ? colour : 0x5c70b4, line: lit ? 6 : 3, r: 34, sheen: 0.1, ...(lit && { glow: colour }) };
    add(plate(this, x, MID, WIDE, TALL, look));
    const zone = this.add.zone(x, MID, WIDE, TALL).setInteractive({ useHandCursor: true });
    // The top half of a card steps back, and the bottom half forward.
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => { if (!second) this.at = i; this.change(i, spot(p).y < MID ? -1 : 1); });
    const tab = () => add(plate(this, x, TOP + 2, 210, 56, lit ? { top: tint(colour, 0.2), bottom: colour, edge: 0xffffff, line: 3, r: 24, shade: 0.35 } : { top: 0x5a6db0, bottom: 0x3d4c88, edge: 0x9fb0ea, line: 3, r: 24, shade: 0.35 }), label(this, x, TOP, slot?.name ?? T.map, 28, lit ? 0x3a1c0c : C.cream));
    const ends = () => { add(this.arrow(x, TOP + 62, true, lit ? colour : null), this.arrow(x, TOP + TALL - 4, false, lit ? colour : null), zone); tab(); };
    if (!slot) {
      const biome = BIOMES[choice.biome], high = 500;
      add(framed(this, x, TOP + 14 + high / 2, VIEW.w, high, `toy-menu-${biome.id}`, { r: 24, zoom: 1.04, focus: [0.5, 0.52] }), ...T.biomes[biome.id].name.split(' ').map((word, k) => title(this, x, TOP + 566 + k * 46, word, 40)));
      ends(); return;
    }
    const a = slot.get();
    if (a === null) {
      add(place(this, x, VIEW.y, drawn(this, 'ui-nobody', VIEW.w, VIEW.h, (c) => { c.fillStyle = 'rgba(14,18,46,.5)'; c.strokeStyle = '#6f82c4'; c.lineWidth = 4; c.setLineDash([18, 13]); c.beginPath(); c.roundRect(3, 3, VIEW.w - 6, VIEW.h - 6, 22); c.fill(); c.stroke(); c.setLineDash([]); c.lineCap = 'round'; c.lineWidth = 12; c.beginPath(); c.moveTo(VIEW.w / 2 - 34, VIEW.h / 2); c.lineTo(VIEW.w / 2 + 34, VIEW.h / 2); c.moveTo(VIEW.w / 2, VIEW.h / 2 - 34); c.lineTo(VIEW.w / 2, VIEW.h / 2 + 34); c.stroke(); })),
        label(this, x, TOP + 452, T.nobody, 38, C.mist), label(this, x, TOP + 498, T.addRival, 22, C.mist));
      ends(); return;
    }
    const { id, name, iq, colour: own } = ANIMALS[a], { kind, blurb } = T.animals[id], rival = slot.player === null, feet = TOP + 366;
    add(this.cloth(x, own), stand(this, x, feet - 8, 200, own), toy(this, id, feet, 0.92, !!i, 'idle').setX(x));
    add(title(this, x, TOP + 434, name, 42), label(this, x, TOP + 476, kind.toUpperCase(), 21, C.mist).setLetterSpacing(4));
    let y = TOP + 520;
    if (rival) {
      // How clever it is, as a number and a bar.
      const w = WIDE - 150, share = (iq - IQ.from) / (IQ.to - IQ.from), left = x - (WIDE - 56) / 2;
      add(label(this, left, y, `${T.iq} ${iq}`, 28, C.gold, 0), place(this, left + 98 + w / 2, y + 1, drawn(this, `ui-iq-${iq}`, w, 20, (c) => {
        c.fillStyle = 'rgba(10,12,36,.75)'; c.beginPath(); c.roundRect(0, 0, w, 20, 10); c.fill(); const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#63c46f'); g.addColorStop(0.55, '#ffc857'); g.addColorStop(1, '#e8503f'); c.fillStyle = g; c.beginPath(); c.roundRect(3, 3, (w - 6) * share, 14, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.roundRect(6, 5, (w - 12) * share, 4, 2); c.fill();
      })));
      y += 32;
    }
    const words = label(this, x, 0, blurb, 21, 0xdfe5fb).setWordWrapWidth(WIDE - 48).setLineSpacing(2);
    add(words.setY(y + 4 + words.height / 2)); ends();
  }
  /** One line of buttons for each player, for whatever they are holding. */
  private drawHints(): void {
    const devices: Device[] = choice.duo ? [padSeats.device(0), padSeats.device(1)] : [padSeats.recent === null ? 'keys' : 'pad'];
    if (devices.join() === this.hinted) return;
    this.hinted = devices.join(); this.hints.removeAll(true);
    let x = 0;
    const word = (text: string, colour: number = C.cream) => { const t = label(this, x, 0, text, 25, colour, 0); this.hints.add(t); x += t.width + 26; };
    const press = (key: string, pad: boolean) => { x += chip(this, this.hints, key, x, 0, 21, pad) + 8; };
    devices.forEach((device, player) => {
      const [move, next, start, back] = KEYS[device], pad = device === 'pad';
      if (choice.duo) word(`${T.player(player + 1)}:`, PLAYER_COLOURS[player]);
      move.forEach((k) => press(k, pad)); word(player ? T.yourAnimal : T.choose);
      if (player) return;
      press(next, pad); word(T.next); press(start, pad); word(T.play); press(back, pad); word(T.back);
      x += choice.duo ? 40 : 0;
    });
    this.hints.setX((W - x + 26) / 2);
  }
}
