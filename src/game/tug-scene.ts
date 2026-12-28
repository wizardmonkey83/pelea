import Phaser from 'phaser';
import type { Biome } from '../core/map.ts';
import { ROPE, TUG_RACK_MS, Tug, isAnagram } from '../core/tug.ts';
import { badge, type Badge } from './badge.ts';
import { BaseScene, type Action } from './base-scene.ts';
import { pads, seats as padSeats } from './controllers.ts';
import { Hand } from './hand.ts';
import { Lens } from './lens.ts';
import { duckMusic, playMusic } from './music.ts';
import { keyMove, padMove, type Move } from './player-input.ts';
import { play } from './sfx.ts';
import { isDuo, keyOf, shared, type MatchSetup } from './state.ts';
import { C, Gauge, H, W, hex, label, panel, plate, title } from './theme.ts';
import { World, lob } from './physics.ts';
import { SOIL, Toon, dust, floor, loadMatch } from './toy.ts';

const LOCK_MS = 900;
// Mirrors TUG_CAM in art/toy.py.
const LENS = new Lens([0, -16.4, 4.6], [0, 0, 0.15], 32, W, H);
const GROUND = 0.06, SIZE = 1.15, TEAM = 3;
/** Where the front puller stands, the space between pullers, and how far the rope travels before they are in the pit. */
const FRONT = 2.5, SPACE = 1.5, REACH = 2.6;
/** How high the near paws are when pulling and when heaving, as printed by the grip job in art/toy.py, and how far in front of its feet. */
const PULL = 1.19, HEAVE = 1.36, AHEAD = 0.14;
/** How much spare rope trails behind each team. */
const TAIL = 0.9;
const END = FRONT + (TEAM - 1) * SPACE + TAIL;
/** Pixels in the rope's picture per unit of its 12.8 length, and the size of the cloth's picture on screen. */
const FINE = 2560 / 12.8, CLOTH = (1.1 * 106 * 0.85) / 256;
const X = [W / 4, (W * 3) / 4], HUD = [110, W - 110];
/** What each map drags the losers into, and its colours: filling, highlight and shadow. */
const PITS: Record<Biome['id'], { name: string; colours: [number, number, number] }> = {
  savanna: { name: 'mud', colours: [0x6b3f22, 0x8a5632, 0x4f2d18] }, tundra: { name: 'icy water', colours: [0x2f77a6, 0xdff3fc, 0x7fc4e6] },
  jungle: { name: 'swamp', colours: [0x4a5a2c, 0x7fb04a, 0x33401f] }, desert: { name: 'quicksand', colours: [0xd0995a, 0xefc68a, 0xa96f38] },
};

/** Half the width of the pit on screen, with its rim. */
const PIT_W = 172, PIT = PIT_W / LENS.at(0, 0, GROUND).k;
/** How deep whoever falls in floats. */
const AFLOAT = -0.78;

/** Tug-of-war, for one or two players: every word is a heave on the rope, and the losers end up in the pit. */
export class TugScene extends BaseScene {
  private setup!: MatchSetup;
  private tug!: Tug;
  private duo = false;
  private hands: Hand[] = [];
  private playing = false;
  /** The word a rival is about to play, and when. */
  private aiWord: string | null = null;
  private aiAt = 0;
  private lastBeep = 0;
  private clock!: Phaser.GameObjects.Text;
  private totals: Phaser.GameObjects.Text[] = [];
  private lists: Phaser.GameObjects.Text[] = [];
  private notes: Phaser.GameObjects.Text[] = [];
  private badges: Badge[] = [];
  private teams: Toon[][] = [];
  private rope!: Phaser.GameObjects.Rope;
  private shade!: Phaser.GameObjects.Graphics;
  private ribbon!: Phaser.GameObjects.Image;
  private paws: Phaser.GameObjects.Sprite[] = [];
  /** How much the rope is quivering, how far the cloth hangs back, and where the rope was a moment ago. */
  private shiver = 0;
  private swing = 0;
  private lag = 0;
  private rackBar!: Gauge;
  /** How far the rope has moved, to the right if positive. */
  private pull = 0;
  /** For each side, 1 while the rope is held, falling to 0 as it is dropped, and how high it is at each puller. */
  private grip = { left: 1, right: 1 };
  private heights: number[] = [];
  /** Set once someone is on their way into the pit. */
  private falling = false;
  /** Moves whoever has left the ground. */
  private world = new World(() => true);
  /** Those who are in the pit, or on their way there, and how far the rest have been dragged since they last kicked up dust. */
  private sunk = new Set<Toon>();
  private skid = 0;

  constructor() { super('tug'); }
  init(data: MatchSetup): void { this.setup = data; }
  preload(): void { loadMatch(this, this.setup, 'tug'); }

  create(): void {
    this.setupInput();
    const { seats, biome } = this.setup;
    this.duo = isDuo(seats);
    padSeats.begin(this.duo, pads().map((p) => p.index));
    this.hands = []; this.totals = []; this.lists = []; this.notes = []; this.playing = false; this.lastBeep = 0;
    this.tug = new Tug(shared.lex, Math.random);
    playMusic('battle', keyOf(biome));
    this.stage();
    const text = title(this, W / 2, H / 2 + 105, '3', 130);
    const intro = this.add.container(0, 0, [
      panel(this, W / 2, H / 2 + 20, 1280, 420), title(this, W / 2, H / 2 - 112, 'Tug-of-war', 76),
      label(this, W / 2, H / 2 - 30, `Every word is a pull. Get ${ROPE} points ahead to drag them into the ${PITS[biome.id].name}`, 32), text,
    ]).setDepth(200);
    let n = 3;
    this.time.addEvent({ delay: 800, repeat: 2, callback: () => {
      n--; play('tick');
      if (n > 0) text.setText(`${n}`); else { intro.destroy(); this.begin(); }
    } });
    this.paint();
  }

  /** Draws everything that stands still. */
  private stage(): void {
    const { seats, biome } = this.setup;
    this.pull = this.shiver = this.swing = this.lag = this.skid = 0; this.grip = { left: 1, right: 1 }; this.world.clear(); this.sunk.clear(); this.heights = []; this.falling = false;
    this.add.zone(W / 2, H / 2, W, H).setInteractive();
    this.add.image(0, 0, `toy-${biome.id}-tug`).setOrigin(0).setDisplaySize(W, H);
    this.teams = seats.map(({ animal }, i) => Array.from({ length: TEAM }, (_, k) => {
      const t = new Toon(this, animal.id, 'tug', (i ? 1 : -1) * (FRONT + k * SPACE), 0, GROUND, SIZE).depth(40 - k);
      t.sprite.setFlipX(i === 1); t.act('pull');
      return t.place(LENS.at);
    }));
    this.shade = this.add.graphics().setDepth(30);
    this.rope = this.add.rope(0, 0, 'toy-rope', undefined, Array.from({ length: 97 }, (_, i) => new Phaser.Math.Vector2(i, 0)), true).setDepth(50).setScale(LENS.at(0, -0.3, 1).k / FINE);
    this.ribbon = this.add.image(0, 0, 'toy-ribbon').setOrigin(0.5, 0.21).setDepth(52);
    this.paws = this.teams.flat().map((t) => this.add.sprite(0, 0, `toy-${t.id}-grip`).setDepth(51));
    seats.forEach(({ animal }, i) => {
      const x = HUD[i], out = i ? 1 : -1;
      // The ring shows how close they are to winning.
      const b = badge(this, x, 76, animal, this.duo || i ? animal.name : 'You', { note: this.duo ? `Player ${i + 1}` : '', flip: i === 1, ring: C.gold }); b.root.setDepth(100); this.badges[i] = b;
      this.totals.push(label(this, x - out * 82, 62, '0', 76, C.gold, i).setStroke(hex(C.ink), 14).setDepth(101));
      this.lists.push(label(this, x - out * 84, 124, '', 26, C.cream, i).setStroke(hex(C.ink), 9).setDepth(100));
      this.notes.push((this.duo || !i ? label(this, this.duo ? X[i] : W / 2, 708, '', 36, C.gold) : label(this, 1420, 262, '', 36, C.gold)).setStroke(hex(C.ink), 10).setDepth(100));
    });
    plate(this, W / 2, 76, 124, 124, { top: 0x3a4a8a, bottom: 0x1b2450, edge: 0xfff6e0, line: 8, r: 62 }).setDepth(100);
    this.clock = label(this, W / 2, 75, '', 58).setDepth(101);
    if (this.duo) this.add.rectangle(W / 2, 876, 6, 360, C.cream, 0.5);
    this.rackBar = new Gauge(this, W / 2, 1052, 420, 14); this.rackBar.root.setDepth(100).setVisible(false);
    this.drawPull();
  }

  private begin(): void {
    this.playing = true;
    this.tug.start(this.now);
    this.rackBar.root.setVisible(true);
    this.dealHands();
    this.planAi();
  }
  private dealHands(): void {
    this.hands.forEach((h) => h.root.destroy());
    this.hands = (this.duo ? [0, 1] : [0]).map((i) => {
      const { rack } = this.tug, hand = this.duo ? new Hand(this, X[i], 940, 812, rack, 8, 0.98) : new Hand(this, W / 2, 940, 800, rack, 8, 1.15);
      hand.root.setDepth(90); hand.enabled = true;
      return hand;
    });
  }

  private planAi(): void {
    const { animal } = this.setup.seats[1];
    this.aiWord = this.tug.aiWord(animal);
    this.aiAt = this.now + this.tug.aiPause(animal, this.aiWord);
  }
  private aiMove(): void {
    // Someone quicker may have played its word in the meantime.
    if (this.aiWord && this.tug.submit(1, this.aiWord) === 'claimed') this.claimed(1);
    this.planAi();
  }

  update(time: number, delta = 16): void {
    this.pollPads(time);
    if (this.playing) this.play();
    const goal = this.falling ? -Math.sign(this.tug.lead) * REACH * 1.05 : -Math.max(-1, Math.min(1, this.tug.lead / ROPE)) * REACH * 0.92;
    const step = (goal - this.pull) * Math.min(1, delta / 300);
    this.pull += step;
    this.teams.flat().forEach((t) => { if (!this.sunk.has(t)) t.x += step; });
    const dragged = this.teams[step > 0 ? 0 : 1];
    // Heels scrape up dust as they are dragged along.
    this.skid += Math.abs(step);
    if (this.skid > 0.22) { this.skid = 0; for (const t of dragged) if (!this.sunk.has(t)) { const p = LENS.at(t.x, -0.2, GROUND); dust(this, p.x, p.y, 2, 46, SOIL[this.setup.biome.id].dust, 45); } }
    if (this.falling) this.teams[1 - this.tug.winner!].slice(0, 2).forEach((t, k) => { if (!this.sunk.has(t) && Math.abs(t.x) < PIT * 0.94) this.plunge(t, k); });
    this.world.step(delta);
    this.teams.flat().forEach((t) => t.place(LENS.at));
    this.drawPull(delta);
  }
  private play(): void {
    const { now } = this;
    for (const event of this.tug.update(now)) {
      if (event === 'over') { this.finish(); return; }
      this.dealHands(); this.paint(); this.planAi(); play('tick'); this.notes.forEach((n) => n.setText('New letters!'));
    }
    if (!this.duo && now >= this.aiAt) this.aiMove();
    const secs = Math.ceil(this.tug.timeLeft(now) / 1000);
    this.clock.setText(`${secs}`).setColor(hex(secs <= 5 ? C.red : C.cream));
    if (secs <= 5 && secs !== this.lastBeep) play('hurry');
    this.lastBeep = secs;
    this.rackBar.set(this.tug.rackLeft(now) / TUG_RACK_MS);
  }

  protected onKey(e: KeyboardEvent): boolean {
    if (e.key === 'Escape') { if (padSeats.may(0, -1)) this.quit(); return true; }
    const move = this.playing ? keyMove(e) : null;
    if (move) this.act(move);
    return this.playing;
  }
  protected onAction(a: Action, pad: number): void {
    if (a === 'menu') { if (padSeats.may(0, pad)) this.quit(); return; }
    const move = this.playing ? padMove(a, pad) : null;
    if (move) this.act(move);
  }

  private act({ player, action, letter }: Move): void {
    const hand = this.hands[player];
    if (!hand?.enabled || !this.playing) return;
    if (letter) { hand.type(letter); return; }
    if (action === 'quit') return;
    if (action && action !== 'submit') { hand.apply(action); return; }
    if (!hand.ready || !hand.word) return;
    const { word } = hand, result = this.tug.submit(player, word);
    if (result === 'claimed') { hand.clear(); play('good'); this.claimed(player); return; }
    play('bad'); hand.lock(LOCK_MS);
    this.notes[player].setText(`${word.toUpperCase()} is ${result === 'taken' ? 'already taken' : 'not a word'}`);
  }

  /** A claimed word is a heave on the rope. */
  private claimed(player: number): void {
    this.shiver = 1;
    this.teams[player].forEach((t) => t.show('heave', 900, 'pull'));
    const { word, score } = this.tug.claims.at(-1)!;
    this.notes[player].setText(`${word.toUpperCase()}  +${score}${isAnagram(word) ? '  Double points!' : ''}`);
    this.paint();
  }

  private paint(): void {
    [0, 1].forEach((p) => {
      this.totals[p].setText(`${this.tug.totals[p]}`);
      this.badges[p].fill(((p ? -1 : 1) * this.tug.lead) / ROPE);
      this.lists[p].setText(this.tug.taken(p).reverse().slice(0, 4).map((c) => c.word.toUpperCase()).join('   '));
    });
  }

  /** The rope hangs from the pullers' paws, sags a little in the middle and shivers after a heave. */
  private drawPull(delta = 0): void {
    this.shiver *= Math.exp(-delta / 260);
    // Everyone in the order they stand, so that the rope can run from paw to paw.
    const line = this.teams.flat().map((t, i) => {
      const goal = t.sprite.anims.getName().endsWith('heave') ? HEAVE : PULL;
      this.heights[i] = (this.heights[i] ?? goal) + (goal - (this.heights[i] ?? goal)) * Math.min(1, delta / 70);
      return { x: (i < TEAM ? -1 : 1) * (FRONT + (i % TEAM) * SPACE - AHEAD), z: this.heights[i] };
    }).sort((a, b) => a.x - b.x);
    const paw = (x: number) => {
      const k = line.findIndex((q) => q.x >= x);
      if (k < 1) return k ? line[line.length - 1].z : line[0].z;
      const a = line[k - 1], b = line[k];
      return a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x);
    };
    // Slack on one side runs into the tight half of the other.
    const hold = (x: number) => { const k = Math.min(1, Math.max(0, x / 2 + 0.5)); return this.grip.left + (this.grip.right - this.grip.left) * k; };
    const held = hold(0), wave = Math.sin(this.time.now / 26) * this.shiver * 0.07;
    const at = (x: number) => {
      // Both ends hang down behind the last in line.
      const over = Math.max(0, Math.abs(x) - (END - TAIL + 0.1)), mid = Math.max(0, 1 - (x / FRONT) ** 2);
      return LENS.at(x + this.pull, -0.3, Math.max(GROUND + 0.05, GROUND + 0.08 + (paw(x) - 0.08) * hold(x) - over * over * 1.4 - mid * held * 0.05 + Math.cos(x * 2.2) * wave));
    };
    const { points } = this.rope, last = points.length - 1, s = this.rope.scaleX;
    this.shade.clear().fillStyle(0x3a1a08, 0.05);
    points.forEach((q, i) => {
      const x = -END + (i * 2 * END) / last, p = at(x), g = LENS.at(x + this.pull, -0.1, GROUND);
      q.x = p.x / s; q.y = p.y / s;
      // A soft shadow, broken by the pit.
      if (i % 2 === 0 && Math.abs(g.x - W / 2) > PIT_W) for (const wide of [1, 0.6]) this.shade.fillEllipse(g.x, g.y, 58 * wide, 15 * wide);
    });
    this.rope.setDirty();
    const m = at(0);
    // The cloth lags behind as the rope is dragged, and lies flat once it is dropped.
    this.swing += ((this.pull - this.lag) * -60 - this.swing) * Math.min(1, delta / 120);
    this.lag += (this.pull - this.lag) * Math.min(1, delta / 200);
    this.ribbon.setPosition(m.x, m.y).setAngle(this.swing + wave * 60).setScale(CLOTH, CLOTH * (0.45 + 0.55 * held));
    // Near paws close over the rope for as long as they are pulling.
    this.teams.flat().forEach((t, i) => {
      const { sprite } = t, on = /-(pull|heave)$/.test(sprite.anims.getName());
      this.paws[i].setVisible(on);
      if (on) this.paws[i].setFrame(sprite.frame.name).setPosition(sprite.x, sprite.y).setScale(sprite.scale).setOrigin(sprite.originX, sprite.originY).setFlipX(sprite.flipX);
    });
  }

  private quit(): void {
    if (this.dialog) return;
    this.choose('Leave this match?', this.playing ? 'The clock is still running.' : '', ['Keep playing', 'Leave'], (i) => { if (i === 1) this.scene.start('menu'); }, 0);
  }

  private finish(): void {
    this.dialog?.close();
    this.playing = false;
    this.paint();
    this.hands.forEach((h) => { h.enabled = false; });
    const { seats } = this.setup, { winner, totals, rack } = this.tug;
    const won = winner === 0;
    const used = new Set(this.tug.claims.map((c) => c.word));
    const missed = shared.lex.solve(rack).find((c) => c.tier <= 4 && c.word.length > 2 && !used.has(c.word));
    const title = winner === null ? "It's a draw!" : !this.duo && won ? 'You win!' : `${seats[winner].animal.name} wins${this.duo ? '!' : ''}`;
    const mood = (i: number) => ({ key: seats[i].animal.id, mood: winner === null ? 'calm' as const : winner === i ? 'happy' as const : 'sad' as const });
    // Best first; doubled ones are marked.
    const lists = seats.map(({ animal }, i) => ({ head: this.duo || i ? animal.name : 'You', words: this.tug.claims.filter((c) => c.player === i).sort((a, b) => b.score - a.score).map((c) => `${c.word.toUpperCase()}\u00a0${c.score}${isAnagram(c.word) ? '\u00a0(x2)' : ''}`) }));
    duckMusic(1100); play(won || this.duo ? 'win' : 'lose');
    this.time.delayedCall(this.ending(), () => this.choose(title, `${totals[0]} - ${totals[1]}${missed ? `\nNobody found ${missed.word.toUpperCase()}` : ''}`, ['Rematch', 'Menu'],
      (i) => (i === 0 ? this.scene.restart(this.setup) : this.scene.start('menu')), undefined,
      { card: { tone: winner === null ? 'draw' : won || this.duo ? 'win' : 'lose', left: mood(0), right: mood(1) }, lists }));
  }

  /** The winners haul the other team into the pit, or simply cheer if time ran out. Returns how long to wait before the result. */
  private ending(): number {
    const { winner, lead } = this.tug;
    this.rackBar.root.setVisible(false);
    this.hands.forEach((h) => h.root.setVisible(false));
    this.notes.forEach((n) => n.setText(''));
    const drop = (to: object = { left: 0, right: 0 }) => this.tweens.add({ targets: this.grip, ...to, duration: 350, ease: 'Bounce.easeOut' });
    if (winner === null) { drop(); this.teams.flat().forEach((t) => this.stand(t, 'idle')); return 900; }
    const cheer = () => { drop(); this.teams[winner].forEach((t, k) => { this.stand(t, 'cheer'); for (let n = 0; n < 6; n++) this.time.delayedCall(k * 70 + n * 420, () => this.world.jump(t, 0.35 + Math.random() * 0.2)); }); };
    const losers = this.teams[1 - winner];
    if (Math.abs(lead) < ROPE) { cheer(); losers.forEach((t) => this.stand(t, 'dizzy')); return 1500; }
    this.falling = true; play('charge');
    this.teams[winner].forEach((t) => t.act('heave'));
    // They have already let go when the first of them reaches the edge.
    this.time.delayedCall(300, () => { drop(winner ? { left: 0 } : { right: 0 }); losers.forEach((t) => this.stand(t, 'hit')); });
    this.time.delayedCall(1150, () => { this.stand(losers[2], 'dizzy'); cheer(); });
    return 3000;
  }
  /** Over the edge, into whatever is down there, and up again to float. */
  private plunge(t: Toon, k: number): void {
    this.sunk.add(t); this.stand(t, 'hit'); t.depth(44 - k);
    const out = this.tug.winner ? -1 : 1, to = out * (k ? 0.72 : -0.55), seconds = 0.5;
    this.world.push(t, { kind: 'feet', ghost: true, vx: (to - t.x) / seconds, vz: lob(0, -0.1, seconds).vz * 0.8, w: out * -30, past: { hop: 0.02, hit: () => {
      this.world.stop(t); t.sunk = 0.05; t.act('dizzy'); this.splash(t, to);
      this.tweens.add({ targets: t, spin: 0, duration: 400, ease: 'Sine.easeOut' });
      this.tweens.chain({ targets: t, tweens: [
        { hop: AFLOAT - 0.4, x: to, duration: 260, ease: 'Quad.easeOut' }, { hop: AFLOAT + 0.08, duration: 360, ease: 'Sine.easeInOut' },
        { hop: AFLOAT - 0.06, duration: 620, ease: 'Sine.easeInOut', yoyo: true, repeat: -1 },
      ] });
    } } });
  }
  private stand(t: Toon, pose: 'idle' | 'cheer' | 'dizzy' | 'hit'): void { t.look('front'); t.act(pose); }
  /** Whoever falls in throws up drops, then floats at `rest` with ripples going out round them, all within the pit. */
  private splash(t: Toon, rest: number): void {
    const p = LENS.at(t.x, 0, GROUND), q = LENS.at(rest, 0, GROUND), [fill, light, dark] = PITS[this.setup.biome.id].colours;
    play('clash');
    this.add.ellipse(q.x, q.y + 1, 128, 24, dark, 0.55).setDepth(42);
    // The pit is narrower to whichever side they float on.
    const room = Math.max(60, PIT_W * 0.78 - Math.abs(q.x - W / 2));
    for (let i = 0; i < 2; i++) {
      const ring = this.add.ellipse(q.x, q.y + 2, room * 2, room * 0.32).setStrokeStyle(4, light, 1).setDepth(45).setAlpha(0);
      this.tweens.add({ targets: ring, scale: { from: 0.42, to: 1 }, alpha: { from: 0.7, to: 0 }, duration: 1500, delay: i * 750, repeat: -1, ease: 'Sine.easeOut' });
    }
    // Drops stretch out along the way they fly.
    const along = (d: Phaser.GameObjects.Particles.Particle) => Phaser.Math.RadToDeg(Math.atan2(d.velocityY, d.velocityX));
    for (const [count, size, fast] of [[9, 0.72, 430], [24, 0.36, 620]]) {
      this.add.particles(p.x, p.y, 'toy-pixel', {
        speed: { min: fast * 0.35, max: fast }, angle: { min: 212, max: 328 }, gravityY: 1300, lifespan: 1000, x: { min: -34, max: 34 }, rotate: { onEmit: (d) => (d ? along(d) : 0), onUpdate: along },
        scaleX: { start: size * 1.5, end: size * 0.7 }, scaleY: { start: size * 0.7, end: size * 0.5 }, deathZone: floor(p.y + 24), tint: [fill, light, dark], emitting: false,
      }).setDepth(60).explode(count);
    }
  }
}
