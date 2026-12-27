import type Phaser from 'phaser';
import { NO_ANSWER } from '../core/conquest.ts';
import { BATTLE_MS, BattleScene } from './battle-scene.ts';
import { CARD_INK, dressCard, popIn } from './cards.ts';
import { Hand } from './hand.ts';
import { Lens } from './lens.ts';
import { play } from './sfx.ts';
import { RACK_SIZE } from '../core/words.ts';
import { C, H, W, button, hex, label, panel } from './theme.ts';
import { JOIN_STEPS, Toon } from './toy.ts';

// These mirror FACE_CAM and SPOTS in art/toy.py.
const LENS = new Lens([0, -12.5, 5], [0, 7.5, -0.55], 32, W, H);
const SPOTS = { near: [3.7, -3], far: [-7, 12.5] };
const GROUND = 0.06;
/** How the platforms slide together, step by step, and where they touch. */
interface Join { /** Where each platform's owned ground goes at each step: x, y, width and height as shares of the screen. */ boxes: Record<'near' | 'far', number[][]>; near: [number, number][]; far: [number, number][]; meet: [number, number] }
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
  /** How far the platforms have slid, as a step in `Join`. */
  private joined = 0;
  private squads: number[][] = [];
  private words: Phaser.GameObjects.Container[] = [];

  protected override stage(patches: number[]): void {
    const { g, to, seats, biome } = this.d;
    this.join = this.cache.json.get(`toy-${biome.id}-join`) as Join; this.joined = 0;
    this.words = []; this.crews = [[], []];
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
    this.add.container(0, 0, [
      panel(this, W / 2, 62, BAR_W + 60, 104, C.panel, C.gold),
      label(this, W / 2, 42, `Battle for ${biome.patches[to].name}`, 38, C.gold),
      this.add.rectangle(W / 2, 86, BAR_W + 8, 26, C.ink),
    ]).setDepth(120);
    this.bar = this.add.rectangle(W / 2 - BAR_W / 2, 86, BAR_W, 18, C.gold).setOrigin(0, 0.5).setDepth(121);
  }

  // ---- squads ----
  protected override drawCrowd(enter = false): void {
    // By the time a fight is shown its losses are already counted, so keep the squads that went in.
    if (this.phase !== 'clash') this.squads = this.sides.map((s) => [...this.d.g.patches[s.patch].squad]);
    this.crews.flat().forEach((t) => t.destroy());
    this.crews = this.squads.map((squad, i) => {
      const near = i === 0, n = squad.length, [cx, cy] = near ? SPOTS.near : SPOTS.far, size = near ? 0.86 : 1.2;
      const rear = n > 3 ? Math.floor(n / 2) : 0;
      return squad.map((born, k) => {
        const back = k < rear, count = back ? rear : n - rear, at = back ? k : k - rear;
        const x = cx + ((at - (count - 1) / 2) * 1.1 + (back ? 0.28 : 0)) * size, y = cy + (rear ? (back ? 0.75 : -0.65) : 0) * size;
        const t = new Toon(this, this.d.seats[born].animal.id, near ? 'near' : 'far', x, y, GROUND, size).depth((near ? 60 : 20) - y);
        if (enter) {
          t.x += near ? 5 : -7; t.act('run');
          this.tweens.add({ targets: t, x, duration: 700, delay: k * 45, ease: 'Quad.easeOut' });
          this.tweens.add({ targets: t, hop: 0.45, duration: 105, yoyo: true, repeat: 3, delay: k * 45 });
          this.time.delayedCall(720 + k * 45, () => { if (this.phase === 'intro') t.act('idle'); });
        }
        return t.place(LENS.at);
      });
    });
  }
  private bounce(t: Toon, height: number, delay = 0): void {
    this.tweens.add({ targets: t, hop: height, duration: 140, delay, yoyo: true, ease: 'Quad.easeOut', onComplete: () => { t.hop = 0; } });
  }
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
    this.crews.flat().forEach((t) => t.place(LENS.at));
  }
  /** How many of the rival's letters are up. All of them rise by the time it is ready, so the length of its word stays secret. */
  private risen(): number {
    const { answer: { timeMs }, done } = this.sides[1];
    return Math.floor(RACK_SIZE * (done ? 1 : Math.min(1, (this.now - this.startedAt) / Math.min(timeMs, BATTLE_MS))));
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
      if (!word) group.add(label(this, 0, 0, 'no word', 48 * size).setStroke(hex(C.ink), 10));
      const points = label(this, 0, 82 * size, '', 50 * size, C.cream).setStroke(hex(C.ink), 11);
      group.add(points);
      this.time.delayedCall(revealed, () => {
        points.setText(`${score} points`).setColor(hex(this.winner === i ? C.gold : C.cream)).setScale(1.6);
        this.tweens.add({ targets: points, scale: 1, duration: 200, ease: 'Back.easeOut' });
      });
    });
  }

  private puff(big: boolean): void {
    const [x, y] = this.join.meet, p = LENS.at(x, y, GROUND + 1);
    play('clash'); this.cameras.main.shake(big ? 220 : 120, big ? 0.008 : 0.004);
    const dust = this.add.particles(p.x, p.y, 'toy-pixel', { speed: { min: 60, max: big ? 420 : 280 }, lifespan: 720, scale: { start: big ? 3 : 2, end: 0.2 }, alpha: { start: 0.95, end: 0 }, tint: [0xfff6e0, 0xf0dcb4, 0xdcc090], emitting: false }).setDepth(80);
    const stars = this.add.particles(p.x, p.y, 'toy-star', { speed: { min: 200, max: big ? 700 : 480 }, angle: { min: 180, max: 360 }, gravityY: 900, lifespan: 800, scale: { start: 1.1, end: 0.2 }, rotate: { min: 0, max: 360 }, emitting: false }).setDepth(81);
    dust.explode(big ? 34 : 20); stars.explode(big ? 14 : 7);
    this.time.delayedCall(1000, () => { dust.destroy(); stars.destroy(); });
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
      play('clash'); this.cameras.main.shake(200, 0.007);
      const { near, far, meet } = this.join, d = [near[near.length - 1][0] - far[far.length - 1][0], near[near.length - 1][1] - far[far.length - 1][1]], n = Math.hypot(d[0], d[1]);
      for (const s of [-3, -1.5, 0, 1.5, 3]) {
        const p = LENS.at(meet[0] - (d[1] / n) * s, meet[1] + (d[0] / n) * s, GROUND);
        const dust = this.add.particles(p.x, p.y, 'toy-pixel', { speed: { min: 30, max: 170 }, angle: { min: 200, max: 340 }, lifespan: 600, scale: { start: 1.7, end: 0.2 }, alpha: { start: 0.9, end: 0 }, tint: [0xfff6e0, 0xf0dcb4, 0xdcc090], emitting: false }).setDepth(39);
        dust.explode(9); this.time.delayedCall(800, () => dust.destroy());
      }
    });
  }

  /** The land closes up, both squads charge across it, scuffle in a cloud of dust, and the losers go flying. */
  protected override clash(recruits: number, walkover: boolean): void {
    const loser = 1 - this.winner;
    this.close();
    // Nothing below may run on if the player has already skipped to the result.
    const at = (ms: number, does: () => void) => this.time.delayedCall(JOIN_MS + 180 + ms, () => { if (this.phase === 'clash') does(); });
    at(0, () => {
      const [mx, my] = this.join.meet;
      this.crews.forEach((crew, i) => {
        const side = i === 0 ? 1 : -1;
        crew.forEach((t, k) => {
          // Ranks of three, side-on to us, so that neither squad hides the other.
          const row = Math.floor(k / 3), file = (k % 3) - (Math.min(3, crew.length - row * 3) - 1) / 2, back = side * (0.75 + row * 1.05);
          this.tweens.killTweensOf(t); t.hop = 0; t.act('run');
          this.tweens.add({ targets: t, x: mx + back + file * 0.35, y: my - 0.3 - back * 0.25 + file * 1.05, z: GROUND, size: 1, duration: 470, delay: k * 25, ease: 'Quad.easeIn' });
          this.tweens.add({ targets: t, hop: 0.35, duration: 80, delay: k * 25, yoyo: true, repeat: 2 });
        });
      });
    });
    at(540, () => {
      this.puff(walkover);
      if (!walkover) this.crews.flat().forEach((t, k) => this.tweens.add({ targets: t, hop: 0.35, spin: k % 2 ? 9 : -9, duration: 70, delay: 60 + k * 12, yoyo: true, repeat: 4 }));
    });
    if (!walkover) { at(830, () => this.puff(false)); at(1150, () => this.puff(true)); }
    const out = walkover ? 580 : 1170;
    at(out, () => {
      const dir = loser === 0 ? 1 : -1;
      this.crews[loser].slice(recruits).forEach((t, k) => {
        this.tweens.killTweensOf(t); t.act(k % 2 ? 'hit' : 'dizzy');
        this.tweens.add({ targets: t, x: t.x + dir * (8 + k * 0.7), duration: 900, delay: k * 35 });
        this.tweens.add({ targets: t, hop: 4.6 + (k % 3) * 0.7, duration: 420, delay: k * 35, ease: 'Quad.easeOut' });
        this.tweens.add({ targets: t, hop: -5, duration: 480, delay: 420 + k * 35, ease: 'Quad.easeIn' });
        this.tweens.add({ targets: t, spin: dir * 720, duration: 900, delay: k * 35 });
        this.tweens.add({ targets: t, alpha: 0, duration: 160, delay: 740 + k * 35 });
      });
    });
    at(out + 800, () => this.showCard());
  }

  /** The winners, and anyone who joined them, stand on the ground they won or held and celebrate. */
  protected override lineUp(recruits: number): void {
    const { winner } = this, beaten = this.crews[1 - winner];
    beaten.slice(recruits).forEach((t) => { this.tweens.killTweensOf(t); t.alpha = 0; });
    const line = [...this.crews[winner], ...beaten.slice(0, recruits)];
    this.slide(JOIN_STEPS - 1);
    // Everyone gathers on the far side of the joined land, clear of the result card.
    const near = winner === 0, shift = this.join.far[JOIN_STEPS - 1];
    const [cx, cy] = [SPOTS.far[0] + shift[0], SPOTS.far[1] + shift[1]], size = 1.1, rear = line.length > 3 ? Math.floor(line.length / 2) : 0;
    line.forEach((t, k) => {
      this.tweens.killTweensOf(t);
      const back = k < rear, count = back ? rear : line.length - rear, at = back ? k : k - rear;
      Object.assign(t, { hop: 0, spin: 0, alpha: 1 });
      const y = cy + (rear ? (back ? 0.75 : -0.65) : 0) * size;
      t.look('front'); t.act('cheer'); t.sprite.setFlipX(near); t.depth(40 - y);
      this.tweens.add({ targets: t, x: cx + ((at - (count - 1) / 2) * 1.1 + (back ? 0.28 : 0)) * size, y, z: GROUND, size, duration: 380, ease: 'Quad.easeOut' });
      this.tweens.add({ targets: t, hop: 0.5, duration: 210, delay: 380 + k * 70, yoyo: true, repeat: -1, repeatDelay: 260, ease: 'Quad.easeOut' });
    });
  }

  protected override drawCard(title: string, tone: 'win' | 'lose', lines: string[]): void {
    this.words[0]?.destroy();
    const card = this.add.container(0, 0).setDepth(130), x = 660, y = 770;
    dressCard(this, card, x, y, 1080, 290, title, { tone, left: this.hero(0), right: this.hero(1) });
    card.add([label(this, x, y + 24, lines.join('\n'), 30, CARD_INK), button(this, x, y + 210, 300, 'Continue', () => this.leave())]);
    popIn(this, card, x, y);
  }
}
