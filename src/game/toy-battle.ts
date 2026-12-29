import type Phaser from 'phaser';
import { NO_ANSWER } from '../core/conquest.ts';
import { BATTLE_MS, BattleScene } from './battle-scene.ts';
import { CARD_INK, dressCard, popIn } from './cards.ts';
import { Finisher, pickEnding } from './finishers.ts';
import { Hand } from './hand.ts';
import { Lens } from './lens.ts';
import { World, lift, lob } from './physics.ts';
import { faceOff, landMap, podium, squadSpots, type Join, type Spot } from './staging.ts';
import { play } from './sfx.ts';
import { T } from './text.ts';
import { RACK_SIZE } from '../core/words.ts';
import { C, Gauge, FINE, H, W, button, hex, label, panel, title } from './theme.ts';
import { JOIN_STEPS, SOIL, Toon, dust } from './toy.ts';

// This mirrors FACE_CAM in art/toy.py.
const LENS = new Lens([0, -12.5, 5], [0, 7.5, -0.55], 32, W, H);
const GROUND = 0.06;
const JOIN_MS = 620;
const BAR_W = 860;
/** How long an animal celebrates each letter its player picks. */
const LETTER_MS = 420;
/** The row of face-down letters over the rival's squad. */
const BACK = { x: 1090, y: 310, step: 52 };
/** Where two players spell: each beside their own squad, player 1 below and player 2 across the gap. */
const DESKS = [{ x: 560, word: 680, rack: 808, status: 906 }, { x: 1400, word: 200, rack: 328, status: 426 }], DESK_SIZE = 0.98;

/** The battle seen from behind your own squad. The rules and timing are all inherited. */
export class ToyBattleScene extends BattleScene {
  private ground!: Phaser.GameObjects.Image;
  /** The near and far platforms' tops, in their owners' colours. */
  private tops: Phaser.GameObjects.Image[] = [];
  /** Animals by side: yours close by, the rival's across the gap. */
  private crews: Toon[][] = [[], []];
  private backs: Phaser.GameObjects.Image[] = [];
  private join!: Join;
  /** Moves everyone, on whatever land is under them. */
  private world!: World;
  /** How far the platforms have slid, as a step in `Join`. */
  private joined = 0;
  private squads: number[][] = [];
  /** The bar along the top, with the clock. */
  private title!: Phaser.GameObjects.Container;
  private words: Phaser.GameObjects.Container[] = [];

  protected override stage(patches: number[]): void {
    const { g, to, seats, biome } = this.d;
    this.join = this.cache.json.get(`toy-${biome.id}-join`) as Join; this.joined = 0;
    this.words = []; this.crews = [[], []]; this.finisher = null;
    // Until the halves meet, everyone keeps to their own.
    const land = landMap(this.join); this.world = new World((x, y) => this.joined < JOIN_STEPS - 1 || land(x, y));
    this.sides = patches.map((patch) => ({
      patch, seat: seats[g.patches[patch].owner], answer: NO_ANSWER, done: false, strikes: 0, hand: null, shown: 0, quitAt: -Infinity,
      status: label(this, 800, 806, '', 32).setStroke(hex(C.ink), 9).setDepth(110),
    }));
    // A rival's news appears by its own squad.
    this.sides[1].status.setPosition(480, 500);
    if (this.duo) this.sides.forEach((s, i) => s.status.setPosition(DESKS[i].x, DESKS[i].status));
    this.ground = this.add.image(0, 0, 'toy-pixel').setOrigin(0);
    this.tops = [0, 1].map(() => this.add.image(0, 0, 'toy-pixel').setOrigin(0).setDepth(0.1));
    this.lay(0);
    this.backs = Array.from({ length: this.duo ? 0 : RACK_SIZE }, (_, k) => this.add.image(BACK.x + (k - 3.5) * BACK.step, BACK.y, 'toy-card-back').setScale(0.26).setDepth(40));
    this.title = this.add.container(0, 0, [
      panel(this, W / 2, 66, BAR_W + 80, 112), title(this, W / 2, 42, T.battleFor(T.patches[biome.id][to]), 38),
      (this.bar = new Gauge(this, W / 2, 90, BAR_W, 18)).root,
    ]).setDepth(120);
  }

  // ---- squads ----
  protected override drawCrowd(enter = false): void {
    // By the time a fight is shown its losses are already counted, so keep the squads that went in.
    if (this.phase !== 'clash') this.squads = this.sides.map((s) => [...this.d.g.patches[s.patch].squad]);
    this.crews.flat().forEach((t) => { this.world.stop(t); t.destroy(); });
    this.crews = this.squads.map((squad, i) => {
      const near = i === 0, spots = squadSpots(squad.length, near);
      return squad.map((born, k) => {
        const { x, y, size } = spots[k], t = new Toon(this, this.d.seats[born].animal.id, near ? 'near' : 'far', x, y, GROUND, size).depth((near ? 60 : 20) - y);
        if (enter) {
          const settled = () => { t.pace(0); if (this.phase === 'intro') t.act('idle'); };
          // Yours run in from beside you. The rival's leap across from the next patch.
          t.x += near ? 5 : -8; if (!near) t.hop = 1.5;
          this.time.delayedCall(k * 60, () => {
            if (near) t.act('run'); else t.leap();
            if (near) this.world.run(t, { x, y, top: 8, push: 60, brake: 30, pace: (v) => t.pace(v), done: settled });
            else { const seconds = 0.72; this.world.push(t, { kind: 'feet', ...lob(x - t.x, -1.5, seconds), bounce: 0, grip: 5, onLand: () => { t.x = x; this.world.push(t, { kind: 'feet', vx: 0, vz: 0, grip: 1, bounce: 0 }); settled(); } }); }
          });
        }
        return t.place(LENS.at);
      });
    });
  }
  private bounce(t: Toon, height: number, delay = 0): void { this.time.delayedCall(delay, () => this.world.jump(t, height)); }
  protected override cheer(i: number): void { this.crews[i].forEach((t, k) => { t.show('cheer', 1000, 'idle'); this.bounce(t, 0.5, k * 40); }); }
  protected override flinch(i: number): void { this.crews[i].forEach((t) => t.show('hit', 700, 'idle')); }
  protected override onPicked(i: number, count: number): void {
    this.crews[i].forEach((t, k) => { if (k === count - 1) { t.show('cheer', LETTER_MS, 'idle'); this.bounce(t, 0.22); } });
  }

  // ---- spelling ----
  protected override dealHand(i: number, limit: number): Hand {
    const desk = DESKS[i], rack = this.racks[i];
    const hand = this.duo ? new Hand(this, desk.x, desk.rack, desk.word, rack, limit, DESK_SIZE) : new Hand(this, 800, 696, 556, rack, limit, 1.15);
    hand.root.setDepth(100);
    return hand;
  }

  override update(time: number, delta = 16): void {
    super.update(time);
    // On joined land the squads mix, so whoever is nearer is drawn in front.
    if (this.joined === JOIN_STEPS - 1 && this.phase === 'clash') this.crews.flat().forEach((t) => t.depth(60 - t.y));
    const up = this.phase === 'spell' ? this.risen() : 0;
    this.backs.forEach((b, k) => {
      // The rival's letters lift out of the row one by one, face down.
      const y = BACK.y - (k < up ? BACK.step * 0.95 : 0);
      b.y += (y - b.y) * Math.min(1, delta / 90);
    });
    this.world.step(delta);
    this.crews.flat().forEach((t) => t.place(LENS.at));
    this.finisher?.tick();
  }
  /** How many of the rival's letters are up. All of them rise by the time it is ready, so the length of its word stays secret. */
  private risen(): number {
    const { answer: { timeMs }, done } = this.sides[1];
    return Math.floor(RACK_SIZE * (done ? 1 : Math.min(1, this.elapsed / Math.min(timeMs, BATTLE_MS))));
  }

  // ---- the fight ----
  protected override reveal(revealed: number, walkover: boolean): void {
    this.sides.forEach((s) => { s.hand?.root.destroy(); s.hand = null; s.status.setVisible(false); });
    this.backs.forEach((b) => b.destroy()); this.backs = [];
    if (walkover) return;
    // Your word below, theirs across the gap.
    this.sides.forEach((s, i) => {
      const { word, score } = s.answer, near = i === 0, size = near ? 1.05 : 0.8;
      const x = near ? 610 : 1190, y = near ? 800 : 270, group = this.add.container(x, y).setDepth(90);
      this.words.push(group);
      [...word].forEach((c, k) => {
        const tile = this.add.container((k - (word.length - 1) / 2) * 96 * size, 0, [this.add.image(0, 0, 'toy-card').setScale(0.5 * size), label(this, 0, -8 * size, c.toUpperCase(), 52 * size, C.ink)]).setScale(0, 1);
        this.tweens.add({ targets: tile, scaleX: 1, duration: 130, delay: 110 * k, ease: 'Back.easeOut' });
        group.add(tile);
      });
      if (!word) group.add(label(this, 0, 0, T.noWord, 48 * size).setStroke(hex(C.ink), 10));
      const points = label(this, 0, 82 * size, '', 50 * size, C.cream).setStroke(hex(C.ink), 11);
      group.add(points);
      this.time.delayedCall(revealed, () => {
        points.setText(T.points(score)).setColor(hex(this.winner === i ? C.gold : C.cream)).setScale(1.6);
        this.tweens.add({ targets: points, scale: 1, duration: 200, ease: 'Back.easeOut' });
      });
    });
  }

  private puff(big: boolean): void {
    const [x, y] = this.join.meet, p = LENS.at(x, y, GROUND + 1);
    play('clash'); this.cameras.main.shake(big ? 220 : 120, (big ? 0.008 : 0.004) / FINE);
    dust(this, p.x, p.y, big ? 30 : 18, big ? 420 : 260, SOIL[this.d.biome.id].dust, 80);
    const stars = this.add.particles(p.x, p.y, 'toy-star', { speed: { min: 200, max: big ? 700 : 480 }, angle: { min: 180, max: 360 }, gravityY: 900, lifespan: 800, scale: { start: 1.1, end: 0.2 }, rotate: { min: 0, max: 360 }, emitting: false }).setDepth(81);
    stars.explode(big ? 14 : 7);
    this.time.delayedCall(1000, () => { stars.destroy(); });
  }

  /** Shows both platforms at one step, each topped with its owner's colours. */
  private lay(step: number): void {
    const land = `toy-${this.d.biome.id}`;
    this.ground.setTexture(`${land}-join-${step}`).setDisplaySize(W, H);
    this.tops.forEach((top, i) => {
      const side = i ? 'far' : 'near', [x, y, w, h] = this.join.boxes[side][step];
      top.setTexture(`${land}-${side}-${this.sides[i].seat.animal.id}-${step}`).setPosition(x * W, y * H).setDisplaySize(w * W, h * H);
    });
  }
  /** Moves both platforms, and everyone on them, to one step of the slide. */
  private slide(step: number): void {
    this.lay(step);
    this.crews.forEach((crew, i) => {
      const to = i === 0 ? this.join.near : this.join.far, [ax, ay] = to[this.joined], [bx, by] = to[step];
      crew.forEach((t) => { t.x += bx - ax; t.y += by - ay; });
    });
    this.joined = step;
  }
  /** The two territories slide together and touch, dust flying from the seam. */
  private close(): void {
    play('charge');
    for (let k = 1; k < JOIN_STEPS; k++) this.time.delayedCall((JOIN_MS * k) / (JOIN_STEPS - 1), () => { if (this.phase === 'clash' && k > this.joined) this.slide(k); });
    this.time.delayedCall(JOIN_MS, () => {
      if (this.phase !== 'clash') return;
      this.slide(JOIN_STEPS - 1);
      play('clash'); this.cameras.main.shake(200, 0.007 / FINE);
      const { near, far, meet } = this.join, d = [near[near.length - 1][0] - far[far.length - 1][0], near[near.length - 1][1] - far[far.length - 1][1]], n = Math.hypot(d[0], d[1]);
      for (const s of [-3, -1.5, 0, 1.5, 3]) {
        const p = LENS.at(meet[0] - (d[1] / n) * s, meet[1] + (d[0] / n) * s, GROUND);
        dust(this, p.x, p.y, 8, 130, SOIL[this.d.biome.id].dust, 39);
      }
    });
  }

  private finisher: Finisher | null = null;
  /** Moves the camera in on part of the scene, keeping its edges out of view, or back out to all of it. */
  private focus(zoom: number, x = W / 2, y = H / 2, ms = 420): void {
    const cam = this.cameras.main, keep = (at: number, size: number) => Math.min(size - size / zoom / 2, Math.max(size / zoom / 2, at));
    // The camera grows from its top left corner.
    const cx = keep(x, W) - W / zoom / 2, cy = keep(y, H) - H / zoom / 2;
    this.tweens.killTweensOf(cam);
    this.tweens.add({ targets: cam, zoom: FINE * zoom, scrollX: cx, scrollY: cy, duration: ms, ease: 'Sine.easeInOut' });
  }
  /** The land closes up, both squads run out to face each other, and the winners finish it in style. */
  protected override clash(recruits: number, walkover: boolean): void {
    const { winner } = this, loser = 1 - winner, dir = loser === 0 ? 1 : -1, on = (does: () => void) => () => { if (this.phase === 'clash') does(); };
    this.close();
    // Nothing below may run on if the player has already skipped to the result.
    const at = (ms: number, does: () => void) => this.time.delayedCall(ms, on(does));
    // Recruits change sides before the trouble starts.
    const joiners = this.crews[loser].slice(0, recruits), victims = this.crews[loser].slice(recruits), sprung = victims.length > 0;
    const clever = this.crews[winner].find((t) => t.id === this.sides[winner].seat.animal.id) ?? this.crews[winner][0], rest = this.crews[winner].filter((t) => t !== clever);
    const spots = faceOff(rest.length, victims.length, recruits, dir, this.join.meet), [mx] = this.join.meet;
    /** Sends a line to its places, and says when the last of them is there. */
    const march = (crew: Toon[], to: Spot[], right: boolean, then: () => void) => {
      let left = crew.length; if (!left) then();
      crew.forEach((t, k) => at(k * 35, () => {
        t.act('run');
        this.tweens.add({ targets: t, size: to[k].size, duration: 420 });
        this.world.run(t, { x: to[k].x, y: to[k].y, top: 11.5, push: 46, brake: 34, pace: (v) => t.pace(v), done: () => { t.pace(0); on(() => { t.look('front'); t.sprite.setFlipX(!right); t.act('idle'); if (!--left) then(); })(); } });
      }));
    };
    let groups = 3;
    const ready = () => { if (!--groups) { if (recruits) at(120, () => march(joiners, spots.joined, dir > 0, () => at(150, start))); else at(150, start); } };
    at(JOIN_MS + 120, () => {
      march([clever, ...rest], [spots.star, ...spots.crowd], dir > 0, ready);
      march(victims, spots.losers, dir < 0, ready); march(joiners, spots.joiners, dir < 0, ready);
    });
    const start = () => {
      if (walkover || !sprung) {
        // A lone animal is simply bowled over; a squad that all changed sides has nobody left to finish off.
        const over = () => {
          this.puff(true); this.crews[winner].forEach((t, k) => { t.look('front'); t.act('cheer'); this.bounce(t, 0.4, k * 50); });
          victims.forEach((t) => { t.act('hit'); this.world.push(t, { kind: 'box', vx: dir * 7.5, vz: 8, w: dir * 420, bounce: 0.34, grip: 0.16 }); });
          at(1300, () => this.showCard());
        };
        if (!sprung) { over(); return; }
        clever.act('hit'); this.world.run(clever, { x: spots.there - dir * 0.9, y: spots.y - 0.1, top: 13, push: 60, brake: 500, done: on(() => { this.world.push(clever, { kind: 'feet', vx: -dir * 1.2, vz: 2, bounce: 0, grip: 0.8 }); over(); }) });
        return;
      }
      // The words have done their job, and would be in the way of the show.
      this.tweens.add({ targets: [...this.words, this.title], alpha: 0, duration: 200 });
      const p = LENS.at(mx, spots.y, GROUND + 2); let followed = false;
      this.focus(1.45, p.x, p.y);
      this.finisher = new Finisher({ scene: this, world: this.world, lens: LENS.at, star: clever, crowd: [...rest, ...joiners], victims, dir, x: mx, y: spots.y, there: spots.there, ground: GROUND, soil: SOIL[this.d.biome.id], follow: () => { if (!followed) { followed = true; this.focus(1.14, dir > 0 ? W : 0, p.y, 520); } } });
      const lasts = this.finisher[pickEnding(this.sides[winner].seat.animal.id, Math.random)]();
      at(lasts, () => this.showCard());
    };
  }

  /** The winners, and anyone who joined them, stand on the ground they won or held and celebrate. */
  protected override lineUp(recruits: number): void {
    const { winner } = this, beaten = this.crews[1 - winner];
    this.finisher?.stop(); this.finisher = null;
    this.focus(1, W / 2, H / 2, 260); [...this.words, this.title].forEach((o) => { this.tweens.killTweensOf(o); o.setAlpha(1); });
    this.world.clear();
    beaten.slice(recruits).forEach((t) => { this.tweens.killTweensOf(t); t.alpha = 0; });
    const line = [...this.crews[winner], ...beaten.slice(0, recruits)];
    this.slide(JOIN_STEPS - 1);
    // Everyone bounds over to the far side of the joined land, clear of the result card, and goes on celebrating.
    const near = winner === 0, spots = podium(line.length, this.join);
    line.forEach((t, k) => {
      this.tweens.killTweensOf(t);
      const { x, y, size } = spots[k], seconds = 0.4 + Math.hypot(x - t.x, y - t.y) * 0.035;
      Object.assign(t, { hop: 0, spin: 0, give: 0, alpha: 1 });
      t.look('front'); t.pace(0); t.act('cheer'); t.sprite.setFlipX(near); t.depth(40 - y);
      const again = () => this.world.push(t, { kind: 'feet', vx: 0, vy: 0, vz: lift(0.3 + Math.random() * 0.3), bounce: 0, grip: 1, onLand: () => this.time.delayedCall(140 + Math.random() * 420, again) });
      this.tweens.add({ targets: t, size, duration: seconds * 1000 });
      this.time.delayedCall(k * 40, () => this.world.push(t, { kind: 'feet', ...lob(x - t.x, 0, seconds), vy: (y - t.y) / seconds, bounce: 0, grip: 5, onLand: () => { t.x = x; t.y = y; this.world.push(t, { kind: 'feet', vx: 0, vy: 0, vz: 0, grip: 1 }); this.time.delayedCall(k * 60, again); } }));
    });
  }

  protected override drawCard(title: string, tone: 'win' | 'lose', lines: string[]): void {
    // The card says what was played, and the winners are standing where the far word was.
    this.words.forEach((w) => w.destroy()); this.words = [];
    const card = this.add.container(0, 0).setDepth(130), x = 660, y = 770;
    dressCard(this, card, x, y, 1080, 290, title, { tone, left: this.hero(0), right: this.hero(1) });
    const text = label(this, x, y + 24, lines.join('\n'), 30, CARD_INK);
    // Between the two portraits.
    text.setScale(Math.min(1, 560 / text.width));
    card.add([text, button(this, x, y + 214, 320, T.continue, () => this.leave(), { h: 84, size: 36 })]);
    popIn(this, card, x, y);
  }
}
