import type Phaser from 'phaser';
import type { Animal } from '../core/animals.ts';
import { GRAVITY, lift, lob, type Push, type Thing, type World } from './physics.ts';
import { stunt } from './sfx.ts';
import { T } from './text.ts';
import { C, FINE, hex, label } from './theme.ts';
import { PROPS, Prop, dust, floor, type Toon } from './toy.ts';

type Point = { x: number; y: number; k: number };
/** What a finisher has to work with. The winners stand on one side of the middle and the losers on the other. */
export interface Cast {
  scene: Phaser.Scene; world: World;
  lens: (x: number, y: number, z: number) => Point;
  /** Whoever performs it, the rest of the winners, and those about to regret coming. */
  star: Toon; crowd: Toon[]; victims: Toon[];
  /** Which way the losers are: 1 for right, -1 for left. */
  dir: 1 | -1;
  /** The middle of the joined land, and of the losers. */
  x: number; y: number; there: number;
  ground: number;
  /** What flies off this land when it is landed on or dug into. */
  soil: { dust: number[]; dirt: number[] };
  /** Turns the camera towards the losers' edge, to watch them go. */
  follow: () => void;
}

const WHITE = [0xffffff, 0xe6f6ff, 0xbfe6fa], PULP = [0xff5a6a, 0x3f9c48, 0xffd0c8];
/** Where things come in from: out of the picture, but still on the land. */
const WINGS = 6.4;

/** Plays one ending to a battle. Skipping it is a matter of calling `stop`. */
export class Finisher {
  private c: Cast;
  private props: Prop[] = [];
  private extras: Phaser.GameObjects.GameObject[] = [];
  /** Checked every frame until they say they are done. */
  private watches: (() => boolean | void)[] = [];
  private over = false;
  constructor(cast: Cast) { this.c = cast; }

  /** Runs every frame, once everything has moved. */
  tick(): void {
    this.watches = this.watches.filter((f) => !f());
    for (const t of this.c.victims) if (t.hop < -7) t.alpha = 0;
    this.props.forEach((p) => p.place(this.c.lens));
  }
  stop(): void {
    this.over = true; this.watches = [];
    for (const p of this.props) { this.c.scene.tweens.killTweensOf(p); this.c.world.stop(p); p.destroy(); }
    for (const e of this.extras) { this.c.scene.tweens.killTweensOf(e); e.destroy(); }
    [this.c.star, ...this.c.victims].forEach((t) => { this.c.scene.tweens.killTweensOf(t); t.sprite.clearTint(); t.sprite.anims.resume(); t.sunk = null; });
    this.props = []; this.extras = [];
  }

  // ---- building blocks ----
  private at(ms: number, does: () => void): void { this.c.scene.time.delayedCall(ms, () => { if (!this.over) does(); }); }
  private watch(f: () => boolean | void): void { this.watches.push(f); }
  private move(targets: object | object[], ms: number, to: object, ease = 'Linear', delay = 0): void { this.c.scene.tweens.add({ targets, duration: ms, delay, ease, ...to }); }
  /** Adds a thing at a place, in front of whoever stands at the same depth unless `lift` says otherwise. */
  private prop(name: keyof typeof PROPS, x: number, y: number, hop = 0, front = 0.05): Prop {
    const p = new Prop(this.c.scene, name, x, y, this.c.ground); p.hop = hop;
    p.place(this.c.lens).depth(60 - y + front).img.setFlipX(this.c.dir < 0); this.props.push(p);
    return p;
  }
  private keep<T extends Phaser.GameObjects.GameObject>(o: T): T { this.extras.push(o); return o; }
  private shake(ms: number, force: number): void { this.c.scene.cameras.main.shake(ms, force / FINE); }
  /** Bits that fly up and drop again, at up to so many units a second. */
  private bits(x: number, z: number, tint: number[], n: number, speed = 6): void {
    const p = this.c.lens(x, this.c.y - 0.4, this.c.ground + z);
    this.keep(this.c.scene.add.particles(p.x, p.y, 'toy-pixel', { speed: { min: speed * p.k * 0.25, max: speed * p.k }, angle: { min: 195, max: 345 }, lifespan: { min: 380, max: 760 }, gravityY: GRAVITY * p.k * 0.8, scale: { start: 0.62, end: 0.18 }, deathZone: floor(this.c.lens(x, this.c.y - 0.4, this.c.ground).y + 26), tint, emitting: false }).setDepth(80)).explode(n);
  }
  /** Dust that billows out along the ground, slows and thins away. */
  private dust(x: number, tint: number[], n: number, speed = 3, z = 0.15): void {
    const p = this.c.lens(x, this.c.y - 0.4, this.c.ground + z);
    this.extras.push(...dust(this.c.scene, p.x, p.y, Math.ceil(n), speed * p.k * 0.42, tint, 80));
  }
  private stars(x: number, z: number, n: number): void {
    const p = this.c.lens(x, this.c.y, this.c.ground + z);
    this.keep(this.c.scene.add.particles(p.x, p.y, 'toy-star', { speed: { min: 180, max: 620 }, angle: { min: 200, max: 340 }, gravityY: 1500, lifespan: 750, scale: { start: 1, end: 0.2 }, rotate: { min: 0, max: 360 }, emitting: false }).setDepth(81)).explode(n);
  }
  /** A comic-book word that bursts out and fades. */
  private shout(text: string, x: number, z: number, size = 110, ms = 700): void {
    const p = this.c.lens(x, this.c.y, this.c.ground + z), t = this.keep(label(this.c.scene, p.x, Math.max(p.y, 40 + size), text, size, C.gold).setStroke(hex(0x8a2412), size * 0.2).setAngle(-7).setScale(0.3).setDepth(95));
    this.move(t, 170, { scale: 1 }, 'Back.easeOut'); this.move(t, 200, { alpha: 0, y: t.y - 30 }, 'Linear', ms);
  }
  private alarm(): void { this.c.victims.forEach((t, k) => this.at(k * 25, () => this.c.world.jump(t, 0.35))); this.shout('!', this.c.there, 3, 120, 380); }
  /** Knocked back a step, but still standing. */
  private knock(t: Toon, v: number, up = 2.5): void { t.act('hit'); t.spin += this.c.dir * 16; this.c.world.push(t, { kind: 'feet', vx: this.c.dir * v, vz: up, bounce: 0.1, grip: 0.7 }); this.c.world.squash(t, 0.1); }
  /** Sends one of the losers tumbling, hard enough to end up over the edge. */
  private launch(t: Toon, vx: number, vz: number, more: Push = {}): void {
    const { world, dir } = this.c;
    this.c.follow(); this.c.scene.tweens.killTweensOf(t); t.sprite.clearTint(); t.sprite.anims.resume(); t.alpha = 1; t.sunk = null; t.act(Math.random() < 0.5 ? 'hit' : 'dizzy');
    world.push(t, { kind: 'box', vx: dir * vx, vy: (t.y - this.c.y) * 0.5, vz, w: dir * (200 + Math.random() * 260), bounce: 0.34, grip: 0.16, onLand: (v) => { if (v > 3) { stunt('bonk'); this.dust(t.x, this.c.soil.dust, 5, 1.6); } }, ...more });
  }
  /** A blow at one spot throws everyone: soonest and hardest for whoever is closest. */
  private blast(from: number, vx: number, vz: number): void {
    const far = (t: Toon) => Math.abs(t.x - from);
    this.c.victims.forEach((t) => this.at(far(t) * 34, () => this.launch(t, vx * (1.1 - Math.min(0.25, far(t) * 0.05)) + Math.random() * 0.8, vz * (1.12 - Math.min(0.4, far(t) * 0.09)) + Math.random())));
    this.at(700, () => stunt('fall'));
  }
  /** Keeps riders where they are inside something, however it moves or turns. */
  private carry(by: Prop, riders: Toon[]): void {
    const middle = (t: Thing) => t.hop + t.com * t.size, held = riders.map((t) => { this.c.world.stop(t); return { t, dx: t.x - by.x, dy: t.y - by.y, dz: middle(t) - middle(by), spin: t.spin }; });
    this.watch(() => {
      const a = (by.spin * Math.PI) / 180;
      for (const { t, dx, dy, dz, spin } of held) { t.x = by.x + dx * Math.cos(a) + dz * Math.sin(a); t.y = by.y + dy; t.hop = middle(by) - dx * Math.sin(a) + dz * Math.cos(a) - t.com * t.size; t.spin = spin + by.spin; t.place(this.c.lens); }
    });
  }
  private cheer(): void {
    const again = (t: Toon, n: number) => { if (n) this.c.world.push(t, { kind: 'feet', vx: 0, vy: 0, vz: lift(0.35 + Math.random() * 0.2), bounce: 0, grip: 1, onLand: () => this.at(60, () => again(t, n - 1)) }); };
    [this.c.star, ...this.c.crowd].forEach((t, k) => { t.look('front'); t.act('cheer'); this.at(k * 60, () => again(t, 3)); });
  }
  /** Runs somewhere and stops there. */
  private dash(t: Toon, x: number, y: number, then?: () => void, top = 9): void { t.act('run'); this.c.world.run(t, { x, y, top, push: 40, brake: 34, pace: (v) => t.pace(v), done: () => { if (!this.over) then?.(); } }); }
  /** Bends the knees before a jump. */
  private crouch(t: Toon, ms: number, then: () => void): void { this.move(t, ms, { give: -0.22 }, 'Sine.easeOut'); this.at(ms, () => { t.give = 0.12; this.c.world.squash(t, -0.05); then(); }); }
  /** How large something must be to cover all the losers. */
  private get cover(): number { return Math.min(1.12, 0.66 + 0.12 * this.c.victims.length); }

  // ---- the endings: each returns how long it lasts ----
  /** A cannon, a volley of snowballs, and a block of ice. */
  snow(): number {
    const { star, victims, dir, x, y, there, world } = this.c, from = x - dir * 1.5, gy = y - 0.9, gun = this.prop('cannon', x - dir * WINGS, gy);
    stunt('dig'); world.run(gun, { x: from, y: gy, top: 11, push: 60, brake: 30, done: () => world.squash(gun, 0.05) });
    const fire = (size: number, seconds: number, hit: () => void) => {
      const mouth = from + dir * 1.25, ball = this.prop('snowball', mouth, gy + 0.05, 0.95, 0.5); ball.size = size;
      stunt('boom'); this.dust(mouth, WHITE, 8, 2.4, 1.3); star.show('cheer', 260, 'idle');
      // The gun kicks back, and rolls home.
      world.push(gun, { kind: 'feet', vx: -dir * (1.6 + size), vz: 1.2, bounce: 0.1, grip: 0.35 }); gun.spin = -dir * 7;
      this.at(240, () => world.run(gun, { x: from, y: gy, top: 3 }));
      const { vx, vz } = lob(there - dir * 0.7 - mouth, 0.7 - 0.95, seconds);
      world.push(ball, { kind: 'ball', vx, vz, vy: (y - gy) / seconds, w: dir * 500, past: { hop: 0.72, hit: () => { world.stop(ball); ball.alpha = 0; hit(); } } });
    };
    [0, 1, 2].forEach((k) => this.at(760 + k * 330, () => fire(0.8, 0.36, () => {
      stunt('splat'); this.bits(there - dir * 0.5, 1.1, WHITE, 16, 5); this.dust(there - dir * 0.5, WHITE, 4, 1.2, 1);
      victims.forEach((t, i) => { if (i % 3 === k || victims.length < 3) this.knock(t, 1.2, 1.5); });
    })));
    this.at(1900, () => fire(2.3, 0.46, () => {
      stunt('boom'); this.shake(260, 0.012); this.bits(there, 1.2, WHITE, 40, 9); this.dust(there, WHITE, 14, 4); this.shout(T.shouts.freeze, there, 3.4);
      const ice = this.prop('ice', there, y - 0.6, 0, 0.3); ice.size = this.cover; ice.give = -0.35; world.squash(ice, 0);
      victims.forEach((t) => { world.stop(t); t.act('hit'); t.hop = 0; t.spin *= 0.4; t.sprite.anims.pause(); t.sprite.setTint(0xa8dcff); });
      this.carry(ice, victims);
      // One good shoulder, and it slides clean off the edge.
      this.at(760, () => {
        star.look('front'); const push = there - dir * (PROPS.ice[2] * ice.size + 0.45);
        star.act('hit'); this.move(star, 180, { give: -0.16, spin: -dir * 8 }, 'Sine.easeOut');
        this.at(180, () => { star.give = 0; world.run(star, { x: push, y: y - 0.3, top: 11, push: 70, brake: 400, done: () => {
          stunt('bonk'); this.shake(120, 0.006); this.stars(push + dir * 0.4, 1, 6); world.squash(star, 0.2); world.squash(ice, 0.04);
          world.push(star, { kind: 'feet', vx: -dir * 1.6, vz: 2, grip: 0.6, bounce: 0 }); world.push(ice, { kind: 'box', vx: dir * 7.6, vz: 0, w: 0, grip: 0.015, bounce: 0.1 });
          this.c.follow(); this.at(500, () => stunt('fall')); this.at(620, () => this.cheer());
        } }); });
      });
    }));
    return 4500;
  }

  /** One very deep breath. */
  roar(): number {
    const { star, victims, dir, x, y, scene, world } = this.c, at = x - dir * 1.5;
    this.dash(star, at, y - 0.3, () => {
      star.act('hit'); world.stop(star);
      // In it comes: up on the toes, leaning back...
      this.move(star, 620, { size: 1.55, spin: -dir * 13, give: 0.07 }, 'Sine.easeInOut'); this.at(120, () => victims.forEach((t) => world.push(t, { kind: 'feet', lean: -dir * 5, vx: 0, vz: 0, grip: 1 })));
      this.at(700, () => {
        // ...and out it goes, all at once.
        stunt('roar'); star.act('cheer'); this.move(star, 110, { spin: dir * 11, give: -0.05 }, 'Back.easeOut'); this.shake(1000, 0.006); this.shout(T.shouts.roar, x - dir * 0.6, 4.1, 150, 950);
        for (let k = 0; k < 9; k++) this.at(k * 105, () => {
          const p = this.c.lens(at + dir * 0.9, y, 2.1), ring = this.keep(scene.add.ellipse(p.x, p.y, 80, 170).setStrokeStyle(12, 0xfff1cf, 0.75).setDepth(79));
          this.move(ring, 560, { x: p.x + dir * p.k * 7, scaleX: 2.8, scaleY: 2.8, alpha: 0 });
          this.dust(x + dir * (1 + k * 0.4), this.c.soil.dust, 2, 3.5);
        });
        // Digging in against the gale, then losing their footing, the nearest first.
        victims.forEach((t) => {
          const near = Math.abs(t.x - at); t.act('hit');
          this.at(near * 45, () => world.push(t, { kind: 'feet', lean: dir * 24, ax: dir * 13.5, vx: dir * 0.6, vz: 0, grip: 0.5 }));
          this.at(520 + near * 60, () => { const v = world.body(t)?.vx ?? 0; this.launch(t, Math.max(3.4, Math.abs(v)), 5.5 + Math.random() * 1.5, { ax: dir * 9 }); });
        });
        this.at(1050, () => stunt('fall'));
        this.at(1150, () => { this.move(star, 320, { size: 1, spin: 0, give: 0 }, 'Sine.easeInOut'); this.at(420, () => this.cheer()); });
      });
    });
    return 3700;
  }

  /** Nobody can resist a cake. */
  trap(): number {
    const { victims, dir, x, y, there, world } = this.c, spot = x + dir * 0.2, size = this.cover, REST = 0.35;
    const low = this.prop('jawlow', spot, y - 0.3, 0, 0.9), cake = this.prop('cake', spot, y - 0.4, 6, 0.4);
    low.size = size; low.give = -0.4; world.squash(low, 0); cake.size = 1.5; stunt('leap'); this.dust(spot, this.c.soil.dust, 8, 2);
    world.push(cake, { kind: 'feet', vz: -2, bounce: 0.28, grip: 1, onLand: (v) => { if (v > 4) { stunt('splat'); this.dust(spot, this.c.soil.dust, 4, 1.2); } } });
    this.at(900, () => { this.shout(T.shouts.cake, there, 3.1, 64, 620); victims.forEach((t, k) => { t.act('cheer'); this.at(k * 40, () => world.jump(t, 0.4)); }); });
    this.at(1400, () => victims.forEach((t, k) => this.at(k * 30, () => this.dash(t, spot + (t.x - there) * 0.62, y + (t.y - y) * 0.5, () => { t.look('front'); t.act('cheer'); }, 6))));
    this.at(2150, () => {
      const top = this.prop('jawtop', spot, y - 0.3, 5.2, 1); top.size = size;
      const drop = (vz: number, hit: () => void) => world.push(top, { kind: 'feet', vz, vx: 0, past: { hop: REST, hit: () => { world.stop(top); top.hop = REST; hit(); } } });
      drop(-6, () => {
        stunt('snap'); this.shake(260, 0.013); this.stars(spot, 1.4, 14); this.dust(spot, this.c.soil.dust, 10, 3); this.shout(T.shouts.chomp, spot, 3.5); cake.alpha = 0; world.squash(top, 0.2); world.squash(low, 0.2);
        victims.forEach((t) => { t.act('hit'); world.squash(t, 0.3); });
        // It chews, does not care for the taste, and spits them out.
        const chew = (n: number) => drop(lift(0.5), () => {
          stunt('bonk'); this.shake(80, 0.004); world.squash(top, 0.1); victims.forEach((t) => { world.squash(t, 0.25); });
          if (n > 1) { this.at(70, () => chew(n - 1)); return; }
          this.at(240, () => {
            this.shout(T.shouts.spit, spot, 4, 80); stunt('boing'); world.squash(low, 0.25);
            world.push(top, { kind: 'feet', vz: lift(2.6), vx: 0, lean: -dir * 16, past: { hop: 2.3, hit: () => { world.stop(top); } } });
            this.blast(spot - dir * 1.5, 9.6, 9.5); this.at(260, () => this.cheer());
          });
          this.at(1100, () => { this.move(low, 220, { size: 0.05, alpha: 0 }, 'Back.easeIn'); this.move(top, 220, { size: 0.05, alpha: 0 }, 'Back.easeIn'); });
        });
        this.at(300, () => chew(3));
      });
    });
    return 6000;
  }

  /** Up, up, up, and down. */
  flop(): number {
    const { star, victims, dir, y, there, x, world } = this.c, from = x - dir * 1.4, high = 12, seconds = (2 * lift(high)) / GRAVITY, lean = dir * star.prone();
    this.dash(star, from, y - 0.3, () => {
      star.act('idle'); star.look('front');
      this.crouch(star, 260, () => {
        stunt('leap'); star.act('cheer'); this.dust(from, this.c.soil.dust, 12, 3); this.shake(90, 0.004);
        // One leap, all the way up and back down on top of them, turning over on the way.
        world.push(star, { kind: 'feet', lean, vx: (there - dir * 0.6 - from) / seconds, vy: -0.15, vz: lift(high), w: 0, bounce: 0.16, grip: 0.9, onLand: land });
      });
    });
    let hit = false;
    this.at(1900, () => { stunt('fall'); this.alarm(); star.act('idle'); star.size = 1.6; star.spin = lean; this.at(300, () => victims.forEach((t) => t.act('dizzy'))); });
    const land = () => {
      if (hit) { this.dust(star.x, this.c.soil.dust, 6, 2); return; }
      hit = true; stunt('boom'); this.shake(420, 0.02); this.bits(there, 0.2, this.c.soil.dirt, 26, 9); this.dust(there, this.c.soil.dust, 26, 6); this.stars(there, 1, 12); this.shout(T.shouts.flop, there - dir * 1.4, 4.3, 110, 800);
      this.blast(there - dir * 1.6, 6.4, 10.5);
      // Springs up off its belly, and is upright by the time its feet are down.
      this.at(820, () => { const up = 0.52; world.push(star, { kind: 'feet', vx: 0, vz: lob(0, -star.hop, up).vz, w: -star.spin / up, bounce: 0, grip: 1 }); this.move(star, 380, { size: 1 }, 'Sine.easeInOut'); this.at(520, () => this.cheer()); });
    };
    return 4400;
  }

  /** Lunch is served from a great height. */
  fruit(): number {
    const { star, victims, dir, y, there, x, world } = this.c, high = 7.5, head = 1.75;
    stunt('leap'); star.look('duel'); star.act('throw'); [0, 1, 2].forEach((k) => this.at(k * 420, () => world.jump(star, 0.7)));
    for (let k = 0; k < 11; k++) this.at(300 + k * 125, () => {
      const t = victims[k % victims.length], off = (Math.random() - 0.5) * 0.5, f = this.prop(k % 3 === 1 ? 'pineapple' : 'coconut', t.x + off, t.y - 0.1, high, 0.3);
      world.push(f, { kind: 'box', vz: -2, vx: 0, w: (Math.random() - 0.5) * 500, past: { hop: head, hit: () => {
        // Off a head, away from its middle, and then wherever it bounces.
        stunt('bonk'); this.stars(f.x, 2, 3); t.act(k > 4 ? 'dizzy' : 'hit'); world.squash(t, 0.3); t.spin -= Math.sign(off) * 7;
        const v = Math.sign(off || 1) * (1.4 + Math.random() * 2.2);
        world.push(f, { kind: k % 3 === 1 ? 'box' : 'ball', vx: v, vy: -0.8 - Math.random(), vz: 3.5 + Math.random() * 1.5, w: v * 160, bounce: 0.45, grip: 0.3 }); f.depth(60 - y + 1.2);
      } } });
    });
    this.at(2350, () => {
      // Bowled in from behind the winners, over their heads.
      const big = this.prop('watermelon', x - dir * 5.2, y - 0.3, 6.5, 0.5), size = Math.max(0.72, this.cover * 0.9), wide = PROPS.watermelon[2] * size; let down = false;
      big.size = size; stunt('fall'); this.alarm();
      const seconds = 0.62, { vx, vz } = lob(x - dir * 0.2 - big.x, -6.5, seconds), left = new Set(victims);
      world.push(big, { kind: 'ball', vx, vz, bounce: 0.24, onLand: (v) => { this.shake(v > 6 ? 300 : 90, v > 6 ? 0.015 : 0.004); stunt(v > 6 ? 'boom' : 'bonk'); this.dust(big.x, this.c.soil.dust, v > 6 ? 18 : 6, 4); if (!down) this.bits(big.x, 0.4, PULP, 14, 6); down = true; } });
      this.watch(() => {
        for (const t of left) if (dir * (t.x - big.x) < wide + 0.25 && Math.abs(big.hop) < 1.4) {
          if (left.size === victims.length) { this.shout(T.shouts.strike, there, 4, 140); stunt('boom'); this.stars(t.x, 1.2, 10); star.look('front'); star.act('cheer'); this.at(500, () => stunt('fall')); this.at(700, () => this.cheer()); }
          left.delete(t); stunt('bonk'); this.launch(t, 7 + Math.random() * 1.4, 6.5 + Math.random() * 3.5);
        }
        return !left.size;
      });
    });
    return 4900;
  }

  /** Down here, and up over there. */
  tunnel(): number {
    const { star, victims, dir, y, there, x, world, scene } = this.c, from = star.x, size = this.cover, wide = PROPS.pit[2] * size;
    // The front lip of a hole hides whatever is in it, less so towards the sides.
    const lip = (dx: number, r: number) => 0.2 * Math.sqrt(Math.max(0, r * r - dx * dx));
    star.look('front');
    this.crouch(star, 200, () => {
      stunt('leap'); star.act('cheer'); star.sunk = 0.12;
      world.push(star, { kind: 'feet', vz: lift(1.5), vx: 0, ghost: true, past: { hop: 0, hit: () => { stunt('dig'); this.bits(from, 0.1, this.c.soil.dirt, 22, 7); this.dust(from, this.c.soil.dust, 8, 2); } } });
    });
    this.at(1050, () => {
      world.stop(star); star.alpha = 0;
      const heap = this.prop('mound', from, y - 0.3), seconds = 0.9;
      scene.tweens.add({ targets: heap, give: { from: -0.12, to: 0.12 }, duration: 70, yoyo: true, repeat: -1 });
      for (let k = 0; k < 7; k++) this.at(k * 125, () => { stunt('dig'); this.bits(heap.x, 0.1, this.c.soil.dirt, 6, 4); this.dust(heap.x, this.c.soil.dust, 2, 1); });
      world.run(heap, { x: there, y: y - 0.3, top: Math.abs(there - from) / seconds + 1, push: 22, brake: 22, done: () => {
        scene.tweens.killTweensOf(heap); heap.alpha = 0; victims.forEach((t) => t.act('hit')); this.shout(T.shouts.uhOh, there, 3.2, 76, 480); this.shake(420, 0.004); this.bits(there, 0.1, this.c.soil.dirt, 12, 4);
        this.at(430, () => {
          // The ground opens from the middle outwards, and down they go as it reaches them.
          const hole = this.prop('pit', there, y + 0.1, 0, -4); hole.shade.setVisible(false); hole.size = 0.1; this.move(hole, 260, { size: size * 1.05 }, 'Quad.easeOut'); stunt('snap'); this.bits(there, 0.1, this.c.soil.dirt, 26, 7); this.dust(there, this.c.soil.dust, 10, 3); stunt('fall');
          victims.forEach((t, k) => { const dx = t.x - there; this.at(60 + Math.abs(dx) * 110 + k * 12, () => { t.act('dizzy'); t.sunk = lip(dx * 0.4, wide * 0.68) + (t.y - y) * 0.2; t.shadow.setVisible(false); world.push(t, { kind: 'feet', ghost: true, vx: -dx * 1.5, vy: (y - t.y) * 1.5, vz: 1.2, lean: 0 }); }); });
          this.at(1150, () => { this.dust(there, this.c.soil.dust, 10, 2); stunt('boom'); this.move(hole, 220, { size: 0.05, alpha: 0 }, 'Quad.easeIn', 200); });
          this.at(1350, () => {
            star.x = x - dir * 0.8; star.hop = -1.9; star.alpha = 1; star.sunk = 0.12; star.act('cheer'); stunt('leap'); this.bits(star.x, 0.1, this.c.soil.dirt, 18, 7); this.dust(star.x, this.c.soil.dust, 8, 2);
            world.push(star, { kind: 'feet', ghost: true, vx: 0, vz: Math.sqrt(2 * GRAVITY * 3.3), past: { hop: 1.2, hit: () => { star.sunk = null; world.push(star, { kind: 'feet', bounce: 0, grip: 1, onLand: () => { this.dust(star.x, this.c.soil.dust, 5, 1.6); this.cheer(); } }); } } });
          });
        });
      } });
    });
    return 5200;
  }

  /** It was hanging up there all along. */
  cage(): number {
    const { star, victims, y, there, world } = this.c, size = this.cover;
    star.look('duel'); star.act('throw'); stunt('leap'); world.jump(star, 0.4); this.shout(T.shouts.now, star.x, 3, 80, 350);
    this.at(420, () => {
      const bars = this.prop('cage', there, y - 0.6, 10, 0.4); let hits = 0; bars.size = size; stunt('fall'); this.alarm();
      world.push(bars, { kind: 'feet', vz: 0, vx: 0, bounce: 0.13, grip: 1, onLand: (v) => {
        stunt('clang'); this.shake(40 + v * 18, v * 0.001); this.dust(there, this.c.soil.dust, v * 1.6, v * 0.3); victims.forEach((t) => world.jump(t, v * 0.02));
        if (hits++) return;
        this.shout(T.shouts.clang, there, 4.4); victims.forEach((t) => t.act('hit')); star.look('front'); star.act('cheer');
        [560, 860, 1160].forEach((ms, k) => this.at(ms, () => {
          // They throw themselves at the bars, which barely rock.
          const way = k % 2 ? -1 : 1; stunt('bonk'); bars.spin = way * 2.4; world.push(bars, { kind: 'feet', vz: 0.7, vx: way * 0.25, bounce: 0, grip: 1 });
          victims.forEach((t) => world.push(t, { kind: 'feet', vx: way * 1.5, vz: 1.8, bounce: 0, grip: 1, lean: way * 6 }));
        }));
        this.at(1650, () => {
          // Hauled off, slowly at first.
          stunt('leap'); victims.forEach((t) => t.act('dizzy')); this.carry(bars, victims); world.push(bars, { kind: 'feet', ghost: true, pull: -0.42, vx: 0, vz: 0 }); this.dust(there, this.c.soil.dust, 8, 1.5);
          this.move(bars, 260, { spin: 3 }, 'Sine.easeInOut'); this.move(bars, 420, { spin: -3 }, 'Sine.easeInOut', 260); this.at(350, () => this.cheer());
        });
      } });
    });
    return 4600;
  }

  /** Special delivery. */
  punch(): number {
    const { star, victims, dir, x, y, there, world } = this.c, home = x - dir * 0.5, cy = y - 0.4, crate = this.prop('crate', x - dir * WINGS, cy, 0, 0.6);
    // The star shoves the crate in, and lets it slide to a stop.
    const behind = PROPS.crate[2] + 0.5; stunt('dig');
    this.dash(star, x - dir * (WINGS - 0.2), y - 0.3, () => {
      star.sprite.setFlipX(dir < 0); this.dash(star, x - dir * 2.3, y - 0.3, () => { star.look('front'); star.act('idle'); }, 8);
      this.watch(() => { crate.x = Math.max(dir * crate.x, dir * star.x + behind) * dir; if (dir * (x - dir * 2.6 - star.x) > 0) return false; const gap = Math.abs(home - crate.x); world.push(crate, { kind: 'feet', vx: dir * Math.sqrt(2 * 0.5 * GRAVITY * gap), grip: 0.5, bounce: 0 }); return true; });
    }, 12);
    this.at(1750, () => { victims.forEach((t) => t.act('idle')); this.shout('?', there, 3, 110, 600); });
    // Whatever is inside wants out.
    [1900, 2150, 2350, 2500].forEach((ms, k) => this.at(ms, () => { stunt('bonk'); world.squash(crate, 0.1 + k * 0.03); crate.spin = (k % 2 ? -1 : 1) * (3 + k); world.push(crate, { kind: 'feet', vx: 0, vz: 1 + k * 0.45, bounce: 0.1, grip: 1 }); }));
    this.at(2850, () => {
      const start = crate.x, coil = this.prop('spring', start, cy, -0.32, 0.45), fist = this.prop('glove', start, cy, -0.45, 0.5), left = new Set(victims), rest = 2.25, arm = { v: 0, d: 0 };
      coil.wide = 0.05; fist.size = 1.3; stunt('boing'); this.bits(start + dir * 0.6, 0.8, [0xe0a060, 0xc98545, 0x8f5528], 16, 7); star.act('cheer'); this.crouch(star, 60, () => world.jump(star, 0.6));
      // A real spring: let go all at once, it overshoots, and swings back and forth until it runs out.
      const far = dir * (there - start) + 0.9; arm.v = far * 9; const began = this.c.scene.time.now; let prev = began;
      this.watch(() => {
        const now = this.c.scene.time.now;
        for (let ms = Math.min(50, now - prev); ms > 0; ms -= 4) { arm.v += (-190 * (arm.d - rest) - 6.5 * arm.v) * 0.004; arm.d = Math.max(0.1, arm.d + arm.v * 0.004); if (arm.d === 0.1 && arm.v < 0) arm.v *= -0.3; }
        prev = now; fist.x = start + dir * arm.d; coil.x = start + (dir * arm.d) / 2; coil.wide = Math.max(0.05, arm.d / 3); 
        // It sags once it has slowed down.
        const tired = Math.min(1, Math.max(0, (now - began - 350) / 500)); fist.spin = dir * 9 * tired; coil.spin = fist.spin * 0.7; fist.hop = -0.45 - 0.14 * tired; coil.hop = -0.32 - 0.07 * tired;
        for (const t of left) if (dir * (t.x - fist.x) < 1.1) {
          if (left.size === victims.length) { stunt('boom'); this.shake(300, 0.017); this.stars(t.x, 1.4, 16); this.shout(T.shouts.kapow, there - dir, 4, 140); this.dust(t.x, this.c.soil.dust, 8, 3); this.at(650, () => stunt('fall')); }
          left.delete(t); this.launch(t, 7 + Math.random() * 1.6, 7 + Math.random() * 3); arm.v *= 0.93;
        }
      });
      // Nobody is left standing, whatever happens.
      this.at(260, () => { for (const t of left) this.launch(t, 7.5, 8); left.clear(); });
      this.at(900, () => this.cheer());
      this.at(1500, () => this.move([fist, coil], 160, { alpha: 0 }));
    });
    return 4900;
  }
}

export type Ending = 'snow' | 'roar' | 'trap' | 'flop' | 'fruit' | 'tunnel' | 'cage' | 'punch';
/** Every animal has a trick of its own, and all of them know the last two. */
export const TRICKS: Record<Animal['id'], Ending> = { penguin: 'snow', lion: 'roar', croc: 'trap', bear: 'flop', toucan: 'fruit', fennec: 'tunnel' };
const SHARED: Ending[] = ['cage', 'punch'];
let last: Ending | null = null;
/** Usually the winner's own trick, but never the same ending twice running. */
export function pickEnding(id: Animal['id'], random: () => number): Ending {
  const own = TRICKS[id], pool = own === last || random() < 0.35 ? SHARED.filter((e) => e !== last) : [own];
  return (last = pool[Math.floor(random() * pool.length)]);
}
