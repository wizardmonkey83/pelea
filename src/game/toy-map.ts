import Phaser from 'phaser';
import { MAP_H, MAP_W, type Terrain } from '../core/map.ts';
import type { BattleResult } from '../core/conquest.ts';
import type { Duel } from './battle-scene.ts';
import { play } from './sfx.ts';
import { Ticker } from './ticker.ts';
import type { Action } from './base-scene.ts';
import { ConquestScene, type Plan } from './conquest-scene.ts';
import { Lens } from './lens.ts';
import { holdMusic, playClip, playMusic } from './music.ts';
import { keyOf, shared } from './state.ts';
import { C, H, W, button, label, panel } from './theme.ts';
import { LAND_STEPS, Toon, loadMatch } from './toy.ts';

// These mirror art/toy.py, which rendered the pictures.
const LENS = new Lens([0, -29.5, 24.5], [0, -1.5, 0.9], 36, W, H);
const LEVEL = 1.3;
const LIFT = 1.5;
/** How long a patch takes to rise, in milliseconds. */
const RISE_MS = 190;
/** How long the opening shot lasts (130 frames at 24 a second), and the wait between squads landing after it. */
const FILM_MS = 5350;
const DROP_MS = 130;
/** Whether the player last used the mouse. Kept between matches. */
let usedMouse = false;
for (const kind of ['pointermove', 'pointerdown']) window.addEventListener(kind, () => { usedMouse = true; });
window.addEventListener('keydown', () => { usedMouse = false; });

interface Land { img: Phaser.GameObjects.Sprite; glow: Phaser.GameObjects.Sprite; at: number; goal: number; bounce: number; owner: string; squad: string; toons: Toon[]; awake: boolean; x: number; y: number }

/** The 3D-style board. Every patch lies level until it is asked to rise. */
export class ToyMap {
  private lands: Land[];
  private scene: Phaser.Scene;
  private terrain: Terrain;
  private biome: string;
  constructor(scene: Phaser.Scene, terrain: Terrain, biome: string) {
    this.scene = scene; this.terrain = terrain; this.biome = biome;
    scene.add.image(0, 0, `toy-${biome}-board`).setOrigin(0).setDisplaySize(W, H).setDepth(1);
    const boxes = scene.cache.json.get(`toy-${biome}-land`) as number[][];
    const sums = terrain.centres.map(() => [0, 0, 0]);
    terrain.cells.forEach((id, i) => { if (id >= 0) { sums[id][0] += i % MAP_W; sums[id][1] += Math.floor(i / MAP_W); sums[id][2]++; } });
    this.lands = sums.map(([sx, sy, n], i) => {
      const [bx, by] = boxes[i], key = this.ground(i, 'bare');
      const x = (sx / n - MAP_W / 2) / 10, y = (MAP_H / 2 - sy / n) / 10, depth = 20 - y;
      const add = () => scene.add.sprite(bx, by, key, 0).setOrigin(0).setDepth(depth);
      return { img: add(), glow: add().setBlendMode('ADD').setAlpha(0), at: 0, goal: 0, bounce: 0, owner: 'bare', squad: '', toons: [], awake: true, x, y };
    });
  }

  /** The picture of a patch in one animal's colours, or in nobody's. */
  private ground(i: number, id: string): string { return `toy-${this.biome}-land-${i}-${id}`; }
  own(i: number, id: string): void {
    const l = this.lands[i];
    if (l.owner === id) return;
    l.owner = id;
    for (const s of [l.img, l.glow]) s.setTexture(this.ground(i, id), s.frame.name);
  }
  /** Gives a patch a little jump, for a capture. */
  pop(i: number): void { this.lands[i].bounce = 260; }
  /** Empties the map for the opening, leaving bare land in neutral colours. */
  hide(): void { this.lands.forEach((l, i) => { l.awake = false; l.toons.forEach((t) => { t.alpha = 0; }); l.img.setTexture(this.ground(i, 'bare'), l.img.frame.name).clearTint(); }); }
  /** A squad falls onto its patch, which takes their colour and bounces. */
  drop(i: number): void {
    const l = this.lands[i];
    this.wake(i);
    this.scene.time.delayedCall(230, () => { l.bounce = Math.max(l.bounce, 150); });
    l.toons.forEach((t, k) => {
      t.alpha = 1; t.hop = 9;
      this.scene.tweens.add({ targets: t, hop: 0, duration: 280, delay: k * 25, ease: 'Quad.easeIn', onComplete: () => t.show('cheer', 900, 'idle') });
    });
  }
  private wake(i: number): void { const l = this.lands[i]; l.awake = true; l.img.setTexture(this.ground(i, l.owner), l.img.frame.name).clearTint(); }
  show(): void { this.lands.forEach((l, i) => { if (!l.awake) this.wake(i); l.toons.forEach((t) => { if (!t.alpha) { t.alpha = 1; t.hop = 0; } }); }); }
  raise(ids: (number | null)[]): void { this.lands.forEach((l, i) => { l.goal = ids.includes(i) ? 1 : 0; }); }
  shade(i: number, tint: number): void { this.lands[i].img.setTint(tint); }
  glow(i: number, tint: number, alpha: number): void { this.lands[i].glow.setTint(tint).setAlpha(alpha); }

  /** Stands a squad on a patch, in rows small enough for eight. */
  fill(i: number, ids: string[], tired: boolean, cheer = false): void {
    const l = this.lands[i], key = ids.join(), tint = () => l.toons.forEach((t) => (tired ? t.sprite.setTint(0xa9a4b8) : t.sprite.clearTint()));
    if (l.squad === key) { tint(); return; }
    l.squad = key;
    l.toons.forEach((t) => t.destroy());
    const n = ids.length, rear = n > 3 ? Math.floor(n / 2) : 0;
    l.toons = ids.map((id, k) => {
      const back = k < rear, count = back ? rear : n - rear, at = back ? k : k - rear;
      const t = new Toon(this.scene, id, 'map', l.x + (at - (count - 1) / 2) * 1.02 + (rear && back ? 0.2 : 0), l.y + (rear ? (back ? 0.5 : -0.42) : 0), LEVEL, 0.9);
      if (cheer) t.show('cheer', 1500, 'idle');
      return t.depth(20 - l.y + 0.2 + (back ? 0 : 0.1) + k * 0.001);
    });
    tint();
    this.settle(l);
  }

  /** Turns two patches into the squads given, with whoever changes sides hopping across. */
  march(from: number, to: number, stay: string[], join: string[]): void {
    const a = this.lands[from], b = this.lands[to], n = join.length - b.toons.length;
    if (!n || !a.toons.length) return;
    const was = [a, b].map((l) => l.toons.map(({ x, y, hop }) => ({ x, y, hop })));
    this.fill(from, stay, false); this.fill(to, join, false);
    // The last to line up are always the ones who go, so they arrive at the end of the other row.
    const m = Math.abs(n), [giver, taker] = n > 0 ? [0, 1] : [1, 0], left = was[giver].slice(-m);
    [a, b].forEach((l, side) => l.toons.forEach((t, k) => {
      const hopper = side === taker ? k - (l.toons.length - m) : -1, crosses = hopper >= 0, start = crosses ? left[hopper] : was[side][k];
      if (!start) return;
      Object.assign(t, start);
      const { x, y } = t.home, delay = Math.max(0, hopper) * 90, deep = t.sprite.depth;
      this.scene.tweens.add({ targets: t, x, y, duration: crosses ? 420 : 220, delay, ease: 'Sine.easeInOut' });
      if (!crosses) { this.scene.tweens.add({ targets: t, hop: 0, duration: 150 }); return; }
      t.depth(deep + 60); t.act('run');
      this.scene.tweens.add({ targets: t, hop: 2, duration: 210, delay, yoyo: true, ease: 'Quad.easeOut', onComplete: () => { t.hop = 0; t.depth(deep); t.show('cheer', 500, 'idle'); } });
    }));
    this.settle(a); this.settle(b);
  }
  /** Which way one patch lies from another: 1 for right or up, -1 for left or down. */
  side(from: number, to: number, axis: 'x' | 'y'): 1 | -1 { return this.lands[to][axis] >= this.lands[from][axis] ? 1 : -1; }

  tick(delta: number): void {
    for (const l of this.lands) {
      const goal = l.bounce > 0 ? 0.6 : l.goal;
      l.bounce = Math.max(0, l.bounce - delta);
      if (l.at !== goal) { const step = delta / RISE_MS; l.at = Math.abs(goal - l.at) <= step ? goal : l.at + Math.sign(goal - l.at) * step; }
      this.settle(l);
    }
  }
  private settle(l: Land): void {
    // Ease in and out, then snap to the nearest rendered step so animals and ground always agree.
    const step = Math.round(l.at * l.at * (3 - 2 * l.at) * (LAND_STEPS - 1));
    l.img.setFrame(step); l.glow.setFrame(step);
    l.toons.forEach((t) => { t.z = LEVEL + (LIFT * step) / (LAND_STEPS - 1); t.place(LENS.at); });
  }

  /** The patch under a point on screen. Raised ones are checked first, since they stand in front. */
  under(sx: number, sy: number): number {
    const hit = (z: number) => {
      const { x, y } = LENS.ground(sx, sy, z), cx = Math.floor(x * 10 + MAP_W / 2), cy = Math.floor(MAP_H / 2 - y * 10);
      return cx < 0 || cy < 0 || cx >= MAP_W || cy >= MAP_H ? -1 : this.terrain.cells[cy * MAP_W + cx];
    };
    const high = hit(LEVEL + LIFT);
    return high >= 0 && this.lands[high].at > 0.5 ? high : hit(LEVEL);
  }
}

/** Conquest on the raised-platform map. The rules and turns are all inherited. */
export class ToyConquestScene extends ConquestScene {
  private map!: ToyMap;
  private owners: number[] = [];
  /** While the mouse is in use, only the patch right under it counts as looked at. */
  private pointing = false;
  /** Ends the opening early; null once play has begun. */
  private skip: (() => void) | null = null;

  preload(): void { loadMatch(this, this.setup, 'conquest'); }
  protected override drawMap(): void {
    this.map = new ToyMap(this, this.terrain, this.setup.biome.id);
    this.owners = []; this.skip = null; this.ticker = null; this.anagrams = []; this.marching = this.marched = null;
    const zone = this.add.zone(0, 0, W, H).setOrigin(0);
    this.listen(zone);
    // Coming off the land, or out of the window, matters as much as reaching a new patch.
    zone.on('pointermove', () => this.look(true)).on('pointerout', () => this.look(true));
    const left = () => this.look(true), keys = () => this.look(false);
    this.input.on('gameout', left);
    window.addEventListener('keydown', keys);
    this.events.once('shutdown', () => window.removeEventListener('keydown', keys));
    this.pointing = usedMouse;
  }
  private seen: number | null = null;
  private look(mouse: boolean): void {
    this.pointing = usedMouse = mouse;
    if (this.focus !== this.seen && !this.moving && !this.away && !this.skip) this.refresh();
  }
  /** The patch being looked at, if any. */
  private get focus(): number | null {
    if (!this.mine) return null;
    if (!this.pointing) return this.cursor;
    const p = this.input.activePointer, id = this.input.manager.isOver ? this.map.under(p.x, p.y) : -1;
    return id >= 0 ? id : null;
  }
  protected override under(x: number, y: number): number { return this.map.under(x, y); }

  protected override onAction(a: Action, pad: number): void {
    if (this.skip) { if (a === 'ok' || a === 'back' || a === 'menu' || a === 'submit') this.skip(); return; }
    if (pad >= 0) this.look(false);
    super.onAction(a, pad);
  }

  // ---- the opening ----
  /** This map's own opening shot, then everyone drops onto their land. Any button skips it. */
  protected override open(): void {
    const { biome } = this.setup, key = `toy-${biome.id}-intro`;
    if (!this.cache.video.has(key)) { this.startTurn(); return; }
    this.busy = true;
    // The scene has a soundtrack of its own, cut to the picture; the map's tune waits for it to die away.
    holdMusic(true);
    const hush = playClip(this.cache.binary.get(`toy-${biome.id}-song`) as ArrayBuffer);
    const chrome = [this.hud, this.hint, ...this.corners.map((c) => c.img)];
    chrome.forEach((o) => o.setAlpha(0));
    this.map.hide();
    const film = this.add.video(0, 0, key).setOrigin(0).setDepth(300), cover = this.add.rectangle(W / 2, H / 2, W, H, 0x1d0f24).setDepth(302);
    // A video only knows its size once it has begun.
    const fit = () => film.setDisplaySize(W, H);
    film.on('created', fit).on('playing', fit); film.play();
    this.tweens.add({ targets: cover, alpha: 0, duration: 700 });
    const name = label(this, W / 2, 190, biome.name, 120, C.gold).setStroke('#5a2418', 20), line = label(this, W / 2, 290, this.duo ? this.setup.seats.map((s) => s.animal.name).join(' against ') : `You against ${this.seats.filter((s) => s.human === null).map((s) => s.animal.name).join(', ').replace(/, ([^,]*)$/, ' and $1')}`, 46, C.cream).setStroke('#5a2418', 12);
    const title = this.add.container(0, 0, [name, line]).setDepth(303).setAlpha(0);
    this.tweens.add({ targets: title, alpha: 1, y: { from: 40, to: 0 }, duration: 700, delay: 700, ease: 'Quad.easeOut' });
    const timers: Phaser.Time.TimerEvent[] = [], at = (ms: number, does: () => void) => timers.push(this.time.delayedCall(ms, does));
    at(FILM_MS, () => { this.tweens.add({ targets: film, alpha: 0, duration: 450 }); this.tweens.add({ targets: title, alpha: 0, duration: 450 }); });
    // Patches wake from left to right, each squad landing on its own.
    const order = this.g.patches.map((_, i) => i).sort((a, b) => this.terrain.centres[a].x - this.terrain.centres[b].x);
    order.forEach((i, k) => at(FILM_MS + 350 + k * DROP_MS, () => this.map.drop(i)));
    const end = (early = true) => {
      if (!this.skip) return;
      this.skip = null;
      timers.forEach((t) => t.remove());
      this.tweens.killTweensOf([film, title, cover]);
      film.destroy(); title.destroy(); cover.destroy();
      this.map.show();
      this.tweens.add({ targets: chrome, alpha: 1, duration: 300 });
      if (early) hush();
      this.time.delayedCall(early ? 500 : 1600, () => playMusic('map', keyOf(biome)));
      this.startTurn();
    };
    this.events.once('shutdown', () => { hush(); holdMusic(false); });
    this.skip = end;
    at(FILM_MS + 350 + order.length * DROP_MS + 650, () => end(false));
    this.input.once('pointerdown', () => this.skip?.());
  }

  protected override drawTools(): void {
    this.hud.setDepth(200);
    this.hint = label(this, W / 2, 1036, '', 40, C.cream).setStroke('#0d3a55', 10).setDepth(200);
    this.addCorners();
  }
  protected override get free(): boolean { return super.free && !this.moving && !this.skip && !this.over; }

  // ---- rival turns: slow enough to follow, with a line saying what is going on ----
  private news = '';

  // ---- moving animals: they hop across one at a time ----
  /** A rival's move, while its animals are on their way. */
  private marching: { from: number; to: number; count: number } | null = null;
  private marched: { from: number; to: number } | null = null;
  protected override showMove(): void {
    this.moveBox?.destroy();
    const m = this.moving!, { patches } = this.setup.biome, y = H - 122, toRight = this.map.side(m.from, m.to, 'x') > 0;
    const count = (id: number) => this.g.patches[id].squad.length + (id === m.to ? m.count : -m.count);
    const [left, right] = toRight ? [m.from, m.to] : [m.to, m.from];
    const end = (id: number, dir: 1 | -1) => [
      button(this, W / 2 + dir * 560, y, 96, dir < 0 ? '<' : '>', () => this.adjustMove(dir < 0 ? 'left' : 'right')),
      label(this, W / 2 + dir * 375, y - 42, patches[id].name, 28, id === m.to ? C.gold : C.cream), label(this, W / 2 + dir * 375, y + 22, `${count(id)}`, 72, id === m.to ? C.gold : C.cream),
    ];
    this.moveBox = this.add.container(0, 0, [
      this.add.zone(W / 2, H / 2, W, H).setInteractive(),
      panel(this, W / 2, y, 1290, 190, C.panel, C.gold), ...end(left, -1), ...end(right, 1),
      label(this, W / 2, y - 52, m.count ? 'Both patches rest until next turn' : 'Left and right send animals across', 24, 0xd8c3d3),
      button(this, W / 2 - 112, y + 26, 200, 'Move', () => this.adjustMove('ok')), button(this, W / 2 + 112, y + 26, 200, 'Cancel', () => this.adjustMove('back')),
    ]).setDepth(400);
    this.refresh();
  }
  protected override adjustMove(a: Action): void {
    const m = this.moving!, dir = { left: -1, right: 1, up: 1, down: -1 }[a as string];
    if (dir) {
      // Animals go to whichever patch lies that way.
      const next = Phaser.Math.Clamp(m.count + dir * this.map.side(m.from, m.to, a === 'left' || a === 'right' ? 'x' : 'y'), 0, m.max);
      play(next === m.count ? 'bad' : 'tick');
      if (next !== m.count) { m.count = next; this.showMove(); }
    } else if (a === 'ok' && !m.count) play('bad');
    else super.adjustMove(a);
  }

  private tell(text: string): void { this.news = text; this.hint.setText(text); }
  protected override startTurn(): void { this.news = ''; this.marching = null; super.startTurn(); if (!this.mine) this.tell(`${this.turnSeat.animal.name} is thinking...`); }
  protected override showPlan(d: Plan, then: () => void): void {
    const { patches } = this.setup.biome, who = this.turnSeat.animal.name, n = this.g.patches[d.from].squad.length;
    // First the squad that is acting, then where it is going.
    this.cursor = this.selected = d.from; this.news = `${who}'s squad of ${n} in ${patches[d.from].name} is on the move`; this.refresh();
    this.time.delayedCall(1300, () => {
      this.cursor = d.to;
      if (d.type === 'move') this.marching = d;
      const { owner, squad } = this.g.patches[d.to], whose = this.seats[owner].human !== null ? 'your' : `${this.animal(owner).name}'s`;
      this.news = d.type === 'move' ? `${who} moves ${d.count} from ${patches[d.from].name} to ${patches[d.to].name}` : `${who} attacks ${whose} ${squad.length} in ${patches[d.to].name}!`;
      this.refresh();
      this.time.delayedCall(1700, () => { this.marching = null; then(); });
    });
  }
  protected override afterBattle(r: BattleResult, duel?: Duel): void {
    if (this.turnSeat.human === null) this.news = r.winner === 'attacker' ? `${this.turnSeat.animal.name} took ${this.setup.biome.patches[this.cursor].name}` : `${this.setup.biome.patches[this.cursor].name} held on`;
    super.afterBattle(r);
    if (duel) { this.anagrams = [...duel.racks]; this.explain(); }
  }
  /** After a duel or a free word, the word that used every letter drifts along the bottom: the most familiar with a known meaning, if there are several. Two players' letters hold a word each, shown one after the other. */
  private anagrams: string[] = [];
  private explain(): void {
    const rack = this.anagrams.shift();
    if (!rack) return;
    const meaning = (word: string) => shared.defs?.meaning(word) ?? '';
    const full = shared.lex.solve(rack).filter((c) => c.word.length === rack.length).sort((a, b) => Number(!meaning(a.word)) - Number(!meaning(b.word)) || a.tier - b.tier)[0];
    if (full) { this.ticker?.stop(); this.ticker = new Ticker(this, full.word, full.score, meaning(full.word), this.over ? 1050 : 210); }
  }
  private ticker: Ticker | null = null;
  protected override describe(): string {
    if (this.moving) return '';
    if (!this.mine && this.news) return this.news;
    const id = this.mine ? this.focus ?? this.selected : this.selected !== null ? this.cursor : null;
    return id === null ? '' : this.setup.biome.patches[id].name;
  }

  /** The map settles as soon as there is nothing left to choose. */
  protected override autoEnd(): void { super.autoEnd(); if (this.busy) this.refresh(); }

  protected override drawPatches(reach: number[]): void {
    const { g } = this;
    // Only the patch being looked at and the one picked stand up; otherwise the map is level.
    this.seen = this.focus;
    const pair = this.moving ?? this.marching, moved = pair ?? this.marched;
    if (moved) {
      const ids = (squad: number[]) => squad.map((born) => this.animal(born).id), [a, b] = [ids(g.patches[moved.from].squad), ids(g.patches[moved.to].squad)];
      if (pair?.count) b.push(...a.splice(-pair.count));
      this.map.march(moved.from, moved.to, a, b);
    }
    this.marched = pair;
    this.map.raise(pair ? [pair.from, pair.to] : this.mine ? [this.seen, this.selected] : this.selected !== null ? [this.cursor, this.selected] : []);
    g.patches.forEach((p, i) => {
      const taken = this.owners[i] !== undefined && this.owners[i] !== p.owner;
      this.owners[i] = p.owner;
      this.map.own(i, this.animal(p.owner).id);
      if (i !== pair?.from && i !== pair?.to) this.map.fill(i, p.squad.map((born) => this.animal(born).id), p.tired, taken);
      if (taken) this.map.pop(i);
      this.map.shade(i, (pair ? i === pair.from || i === pair.to : this.selected === null || i === this.selected || reach.includes(i)) ? 0xffffff : 0xb4bdd0);
    });
  }

  protected override animate(time: number, delta: number): void {
    const reach = this.moving ? [] : this.reach(), pulse = 0.5 + 0.5 * Math.sin(time / 190);
    this.g.patches.forEach((p, i) => {
      if (reach.includes(i)) this.map.glow(i, p.owner === this.g.turn ? 0x9dff9d : 0xffb0a0, (i === (this.mine ? this.seen : this.cursor) ? 0.16 : 0.03) + 0.13 * pulse);
      else this.map.glow(i, 0xffffff, i === this.selected ? 0.1 : 0);
    });
    this.map.tick(delta);
    this.ticker?.tick(delta);
    if (this.ticker?.done) { this.ticker = null; this.explain(); }
    // The line along the bottom makes way for the move panel, and the patch names for the line.
    this.ticker?.setVisible(!this.moving);
    this.hint.setY(this.ticker ? 946 : 1036);
  }
}
