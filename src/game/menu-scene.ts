import type Phaser from 'phaser';
import { ANIMALS, SKILLS } from '../core/animals.ts';
import type { DuelMode } from '../core/duel.ts';
import { EXPEDITION } from '../core/expedition.ts';
import { BIOMES, type Biome } from '../core/map.ts';
import { pick, shuffle } from '../core/rng.ts';
import { BaseScene, type Action } from './base-scene.ts';
import { CONTROLS, menuHints } from './controls.ts';
import { seats as padSeats } from './controllers.ts';
import { chip } from './hints.ts';
import { DUEL_NAMES, type DuelSetup } from './duel-scene.ts';
import { cleared, dailyBest, today } from './save.ts';
import { musicOn, playMusic, toggleMusic } from './music.ts';
import { isMuted, play, toggleMute } from './sfx.ts';
import { makeTerrain } from './sprites.ts';
import { animalById, biomeById, makeSeat, terrainOf, type MatchSetup } from './state.ts';
import { C, H, W, label, panel } from './theme.ts';

type Mode = 'conquest' | 'expedition' | 'daily' | DuelMode;
const MODES: { id: Mode; name: string; about: string }[] = [
  { id: 'conquest', name: 'Conquest', about: 'Take over the whole map, one word battle at a time.' },
  { id: 'expedition', name: 'Expedition', about: '' },
  { id: 'blitz', name: 'Blitz', about: '30 seconds, one set of letters. Each word goes to whoever claims it first.' },
  { id: 'tug', name: 'Tug-of-war', about: 'Every word pulls the rope. Drag your rival over the line.' },
  { id: 'last', name: 'Last Word', about: 'Take turns finding new words. Run dry and you lose the round.' },
  { id: 'biome', name: 'Biome Duel', about: '' },
  { id: 'daily', name: 'Daily Five', about: '' },
];
const choice = { mode: 0, duo: false, animal: 0, rival: 1, rivals: 1, biome: 0, skill: 0, stop: -1 };

const HOW_TO = [
  'Pick one of your patches, then a neighbour. Rival patch: attack. Your own: move animals.',
  'Both sides spell from the same 8 letters, one letter per animal. Highest score wins; ties go to the faster word.',
  'Win and your squad marches in, leaving one behind. Win while outnumbered and you gain recruits.',
  'Keep winning with one squad to build a stampede: bonus animals when you end your turn.',
  'Words fill your basket with berries. A full basket, or an 8-letter word, earns a helper to call into battle.',
  'Each patch grows by one animal when you end your turn, up to 8. Three bad words lose the battle.',
  'When two rivals fight each other, forage for berries of your own.',
];

interface Row { name: string; value: () => string; change: (step: number) => void; plain?: boolean }

export class MenuScene extends BaseScene {
  private row = 0;
  private list!: Phaser.GameObjects.Container;
  private backdrop: Phaser.GameObjects.Image[] = [];
  private about!: Phaser.GameObjects.Text;
  private you!: Phaser.GameObjects.Image;
  private them!: Phaser.GameObjects.Image;
  constructor() { super('menu'); }

  create(): void {
    this.setupInput();
    padSeats.end();
    playMusic('menu');
    if (choice.stop < 0 || choice.stop < cleared()) choice.stop = Math.min(cleared(), EXPEDITION.length - 1);
    makeTerrain(this, this.biome, terrainOf(this.biome));
    this.backdrop = ['terrain', 'scenery'].map((k) => this.add.image(W / 2, H / 2 + 50, `${k}-${this.biome.id}`).setScale(6).setAlpha(0.22));
    label(this, W / 2 + 6, 112, 'PELEA', 150, 0x7a2f22);
    label(this, W / 2, 104, 'PELEA', 150, C.gold);
    label(this, W / 2, 206, 'wild words, fierce animals', 34);
    this.you = this.add.image(270, 640, 'lion').setScale(16);
    this.them = this.add.image(W - 270, 640, 'croc').setScale(16).setFlipX(true);
    for (const [img, delay] of [[this.you, 0], [this.them, 350]] as const) this.tweens.add({ targets: img, y: 622, duration: 700, yoyo: true, repeat: -1, delay, ease: 'Stepped', easeParams: [3] });
    this.time.addEvent({ delay: 2600, loop: true, callback: () => { this.portraits(true); this.time.delayedCall(140, () => this.portraits()); } });
    this.list = this.add.container(0, 0);
    this.about = label(this, W / 2, 968, '', 30);
    this.hints(W / 2, 1036, menuHints, 26);
    this.paint();
  }

  update(time: number): void { this.pollPads(time); }

  private get mode(): Mode { return MODES[choice.mode].id; }
  private get stop() { return EXPEDITION[choice.stop]; }
  private get biome(): Biome { return this.mode === 'expedition' ? biomeById(this.stop?.biome ?? 'savanna') : BIOMES[choice.biome]; }
  private get canDuo(): boolean { return this.mode !== 'expedition' && this.mode !== 'daily'; }
  private get duo(): boolean { return this.canDuo && choice.duo; }

  private rows(): Row[] {
    const wrap = (n: number, step: number, size: number) => (n + step + size) % size;
    const animal = (i: number) => `${ANIMALS[i].name} ${ANIMALS[i].title}`;
    const { mode, duo } = this;
    const rows: Row[] = [{ name: 'Mode', value: () => MODES[choice.mode].name, change: (s) => { choice.mode = wrap(choice.mode, s, MODES.length); } }];
    if (mode === 'expedition') rows.push({ name: 'Stop', value: () => `${choice.stop + 1}. ${this.stop.name}`, change: (s) => { choice.stop = wrap(choice.stop, s, Math.min(cleared() + 1, EXPEDITION.length)); } });
    if (this.canDuo) rows.push({ name: 'Players', value: () => (duo ? '2 on this screen' : '1 vs rivals'), change: () => { choice.duo = !choice.duo; } });
    if (mode !== 'daily') {
      // Two players cannot share an animal, so stepping onto a taken one skips past it.
      rows.push({ name: duo ? 'Player 1' : 'Your animal', value: () => animal(choice.animal), change: (s) => { do choice.animal = wrap(choice.animal, s, ANIMALS.length); while (this.canDuo && choice.animal === choice.rival); } });
    }
    if (this.canDuo) {
      rows.push({ name: duo ? 'Player 2' : 'Rival', value: () => animal(choice.rival), change: (s) => { do choice.rival = wrap(choice.rival, s, ANIMALS.length); while (choice.rival === choice.animal); } });
      if (mode === 'conquest' && !duo) rows.push({ name: 'How many rivals', value: () => `${choice.rivals}`, change: (s) => { choice.rivals = 1 + wrap(choice.rivals - 1, s, 3); } });
      if (mode === 'conquest' || mode === 'biome') rows.push({ name: 'Biome', value: () => BIOMES[choice.biome].name, change: (s) => { choice.biome = wrap(choice.biome, s, BIOMES.length); } });
      if (!duo) rows.push({ name: 'Rival skill', value: () => SKILLS[choice.skill].name, change: (s) => { choice.skill = wrap(choice.skill, s, SKILLS.length); } });
    }
    rows.push(
      { name: 'Settings', value: () => '', change: () => this.settings(), plain: true },
      { name: 'How to play', value: () => '', change: () => this.help(), plain: true },
      { name: 'Start', value: () => '', change: () => this.launch(), plain: true },
    );
    // Only the desktop app can close itself; it serves the game from app://.
    if (location.protocol === 'app:') rows.push({ name: 'Quit', value: () => '', change: () => window.close(), plain: true });
    return rows;
  }

  protected onAction(a: Action): void {
    const rows = this.rows();
    if (a === 'up' || a === 'down') { this.row = (this.row + (a === 'up' ? -1 : 1) + rows.length) % rows.length; play('tick'); this.paint(); }
    if (a === 'left' || a === 'right') { if (!rows[this.row].plain) this.change(a === 'left' ? -1 : 1); }
    if (a === 'ok') this.change(1);
    if (a === 'menu') this.launch();
  }

  private change(step: number): void {
    const row = this.rows()[this.row];
    play('pick');
    row.change(step);
    if (!row.plain) this.paint();
  }

  private paint(): void {
    const rows = this.rows();
    this.row = Math.min(this.row, rows.length - 1);
    this.list.removeAll(true);
    const pitch = Math.min(80, 680 / rows.length), h = pitch - 8, top = 250 + (680 - pitch * rows.length) / 2 + pitch / 2;
    rows.forEach((r, i) => {
      const y = top + i * pitch, on = i === this.row, text = r.value();
      const box = this.add.rectangle(W / 2, y, 800, h, C.gold, on ? 0.12 : 0).setStrokeStyle(on ? 6 : 0, C.gold).setInteractive({ useHandCursor: true });
      box.on('pointermove', () => { if (this.row !== i) { this.row = i; this.paint(); } });
      box.on('pointerdown', (p: Phaser.Input.Pointer) => { this.row = i; this.change(!r.plain && p.x < W / 2 + 60 ? -1 : 1); });
      this.list.add([panel(this, W / 2, y, 800, h), box, label(this, r.plain ? W / 2 : W / 2 - 370, y - 2, r.name, r.plain ? 36 : 30, r.plain ? C.gold : C.cream, r.plain ? 0.5 : 0)]);
      if (text) this.list.add(label(this, W / 2 + 160, y - 2, `< ${text} >`, 32, C.gold));
    });

    makeTerrain(this, this.biome, terrainOf(this.biome));
    this.backdrop.forEach((img, i) => img.setTexture(`${i ? 'scenery' : 'terrain'}-${this.biome.id}`));
    this.portraits();
    this.about.setText(this.describe(rows[this.row].name));
  }

  private describe(row: string): string {
    if (row === 'Your animal') return ANIMALS[choice.animal].blurb;
    if (row === 'Rival') return ANIMALS[choice.rival].blurb;
    if (this.mode === 'biome') return `45 seconds. ${this.biome.twistName}: ${this.biome.twistText}`;
    if (this.mode === 'daily') { const best = dailyBest(today()); return `Five racks, one word each, new every day.${best ? `  Your best today: ${best}` : ''}`; }
    if (this.mode === 'expedition') {
      const { kind, rivals, skill } = this.stop;
      return `${kind === 'conquest' ? 'Conquest' : DUEL_NAMES[kind]} vs ${rivals.map((r) => animalById(r).name).join(', ')} (${SKILLS[skill].name})   -   ${cleared()} of ${EXPEDITION.length} stops won`;
    }
    return MODES[choice.mode].about;
  }

  private portraits(blink = false): void {
    const other = this.mode === 'expedition' ? animalById(this.stop.rivals[0]) : ANIMALS[choice.rival];
    this.you.setTexture(ANIMALS[choice.animal].id + (blink ? '-shut' : ''));
    this.them.setTexture(other.id + (blink ? '-shut' : ''));
  }

  private settings(start = 0): void {
    this.choose('Settings', '', [`Sounds: ${isMuted() ? 'Off' : 'On'}`, `Music: ${musicOn() ? 'On' : 'Off'}`, 'Controls', 'Back'], (i) => {
      if (i === 0) toggleMute();
      if (i === 1) toggleMusic();
      if (i < 2) this.settings(i);
      if (i === 2) this.controls();
    }, 3, { start });
  }

  /** Read-only: the controls are the same for everyone. */
  private controls(): void {
    const cols = [150, 640, 960, 1290, 1560], top = 218;
    const layer = this.add.container(0, 0).setDepth(1000);
    layer.add([
      this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0.7).setInteractive(),
      panel(this, W / 2, 536, 1740, 990, C.panel, C.gold),
      label(this, W / 2, 96, 'Controls', 56, C.gold),
      ...['', 'Controller', 'Keyboard', 'Shared: P1', 'Shared: P2'].map((t, i) => label(this, cols[i], 165, t, 30, C.gold, 0)),
    ]);
    let y = top;
    for (const { title, rows } of CONTROLS) {
      layer.add(label(this, cols[0], y, title, 30, 0xb9a3b5, 0));
      y += 52;
      for (const [action, ...devices] of rows) {
        layer.add(label(this, cols[0], y, action, 28, C.cream, 0));
        devices.forEach((keys, i) => { let x = cols[i + 1]; for (const k of keys) x += chip(this, layer, k, x, y, 24, i === 0) + 8; });
        y += 52;
      }
      y += 14;
    }
    layer.add([
      label(this, W / 2, 880, 'Two players: use a controller each, one controller (player 2) and the keyboard (player 1), or share the keyboard.', 26),
      this.hints(W / 2, 964, (d) => [[[d === 'pad' ? 'B' : 'Esc'], 'Back']], 30).root,
    ]);
    const close = () => { layer.destroy(); this.dialog = null; };
    const back = () => { close(); play('undo'); this.settings(); };
    layer.add(this.add.zone(W / 2, 964, 400, 70).setInteractive({ useHandCursor: true }).on('pointerdown', back));
    this.dialog = { close, act: (a) => { if (a === 'ok' || a === 'back') back(); } };
  }

  private help(): void {
    const wrap = HOW_TO.flatMap((t) => {
      const lines: string[] = [''];
      for (const w of t.split(' ')) {
        if (`${lines[lines.length - 1]} ${w}`.length > 82) lines.push(w);
        else lines[lines.length - 1] = `${lines[lines.length - 1]} ${w}`.trim();
      }
      return lines;
    });
    this.choose('How to play', wrap.join('\n'), ['Got it'], () => undefined);
  }

  private launch(): void {
    const { mode, duo } = this, me = ANIMALS[choice.animal];
    if (mode === 'daily') { this.scene.start('daily'); return; }
    if (mode === 'expedition') {
      const { kind, rivals, skill, biome } = this.stop;
      // If you picked the animal this stop features, a different one stands in.
      const spare = ANIMALS.filter((a) => a !== me && !rivals.includes(a.id));
      const cast = rivals.map((r) => (r === me.id ? pick(spare, Math.random) : animalById(r)));
      const setup: MatchSetup = { seats: [makeSeat(me, 0), ...cast.map((a) => makeSeat(a, null, skill))], biome: biomeById(biome), stop: choice.stop };
      if (kind === 'conquest') this.scene.start('conquest', setup); else this.scene.start('duel', { ...setup, mode: kind } satisfies DuelSetup);
      return;
    }
    const rival = ANIMALS[choice.rival];
    const seats = [makeSeat(me, 0), makeSeat(rival, duo ? 1 : null, choice.skill)];
    if (mode === 'conquest') {
      if (!duo) seats.push(...shuffle(ANIMALS.filter((a) => a !== me && a !== rival), Math.random).slice(0, choice.rivals - 1).map((a) => makeSeat(a, null, choice.skill)));
      this.scene.start('conquest', { seats, biome: this.biome } satisfies MatchSetup);
    } else this.scene.start('duel', { seats, biome: this.biome, mode } satisfies DuelSetup);
  }
}
