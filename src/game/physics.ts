/** The battles' physics: gravity, bounces, friction, rolling, toppling and running. Distances are in the scene's units, of which an animal is about two tall. */
export const GRAVITY = 24;
const DEG = 180 / Math.PI, STEP = 1 / 240;
/** Slower than this, a landing is not worth a bounce. */
const REST = 1.5;
/** Anything this far below the surface has gone over the edge for good. */
const LOST = 0.7;

/** Something that can be moved. `hop` is the height of its underside when upright, and `spin` turns it clockwise about its middle. */
export interface Thing {
  x: number; y: number; hop: number; spin: number;
  /** Stretched above 0, squashed below. */
  give: number;
  size: number;
  /** Height of its middle, and half its width, at size 1. */
  com: number; half: number;
}
export interface Push {
  vx?: number; vy?: number; vz?: number;
  /** Degrees a second, clockwise. */
  w?: number;
  /** How things move: animals keep their feet down, boxes tumble, and balls roll. */
  kind?: 'feet' | 'box' | 'ball';
  /** Share of its speed kept by a bounce, and how hard it rubs against the ground. */
  bounce?: number; grip?: number;
  /** A steady push sideways, like wind, and how much of gravity it feels: less than 0 pulls it up. */
  ax?: number; pull?: number;
  /** How far something on its feet leans, in degrees. */
  lean?: number;
  /** Passes through the ground, for whatever falls down a hole or is hauled away. */
  ghost?: boolean;
  /** Called with the speed of every landing, and once on the way down past a height. */
  onLand?: (speed: number) => void; past?: { hop: number; hit: () => void };
}
export class Body implements Required<Omit<Push, 'onLand' | 'past'>> {
  vx = 0; vy = 0; vz = 0; w = 0; ax = 0; pull = 1; lean = 0; ghost = false;
  kind: 'feet' | 'box' | 'ball' = 'box'; bounce = 0.3; grip = 0.55;
  onLand: Push['onLand']; past: Push['past'];
  lost = false; grounded = false;
  readonly thing: Thing;
  constructor(thing: Thing) { this.thing = thing; }
}
export interface Run { x: number; y: number; /** Top speed, and how fast it is reached and lost. */ top?: number; push?: number; brake?: number; /** Told the speed as it changes. */ pace?: (v: number) => void; done?: () => void }
interface Trip extends Run { thing: Thing; v: number }

/** How far a thing's middle is above its lowest point, turned as it is. */
export function reach({ com, half, size, spin }: Thing, kind: Body['kind']): number {
  if (kind === 'ball') return com * size;
  const a = spin / DEG;
  return size * (com * Math.abs(Math.cos(a)) + half * Math.abs(Math.sin(a)));
}
/** The upward speed that takes something to a height, and the speeds that take it from one place to another in a set time. */
export const lift = (height: number): number => Math.sqrt(2 * GRAVITY * height);
export const lob = (dx: number, dz: number, seconds: number): { vx: number; vz: number } => ({ vx: dx / seconds, vz: dz / seconds + (GRAVITY * seconds) / 2 });

export class World {
  private bodies = new Map<Thing, Body>();
  private trips = new Map<Thing, Trip>();
  private springs = new Map<Thing, number>();
  private left = 0;
  private land: (x: number, y: number) => boolean;
  constructor(land: (x: number, y: number) => boolean) { this.land = land; }

  /** Sets something moving on its own. */
  push(thing: Thing, how: Push): Body {
    this.trips.delete(thing);
    const b = this.bodies.get(thing) ?? new Body(thing);
    b.lost = false;
    this.bodies.set(thing, Object.assign(b, { ax: 0, pull: 1, lean: 0, ghost: false, onLand: undefined, past: undefined }, how));
    return b;
  }
  /** Sends something along the ground, speeding up and slowing down on the way. */
  run(thing: Thing, trip: Run): void { this.bodies.delete(thing); thing.hop = 0; this.trips.set(thing, { ...trip, thing, v: this.trips.get(thing)?.v ?? 0 }); }
  /** A jump on the spot, landing on its feet. */
  jump(thing: Thing, height: number): void { if (!this.trips.has(thing)) this.push(thing, { kind: 'feet', vx: 0, vy: 0, w: 0, vz: lift(height), bounce: 0, grip: 1 }); }
  /** Squashes something, to spring back by itself. */
  squash(thing: Thing, by: number): void { this.springs.set(thing, (this.springs.get(thing) ?? 0) - by * 24); }
  body(thing: Thing): Body | undefined { return this.bodies.get(thing); }
  stop(thing: Thing): void { this.bodies.delete(thing); this.trips.delete(thing); }
  clear(): void { this.bodies.clear(); this.trips.clear(); this.springs.clear(); }

  step(ms: number): void {
    // After a long pause it carries on from where it was.
    this.left += Math.min(ms, 60) / 1000;
    for (; this.left >= STEP; this.left -= STEP) {
      for (const [thing, v] of this.springs) {
        const next = v + (-560 * thing.give - 26 * v) * STEP;
        thing.give = Math.max(-0.4, thing.give + next * STEP);
        if (Math.abs(next) < 0.01 && Math.abs(thing.give) < 0.001) { thing.give = 0; this.springs.delete(thing); } else this.springs.set(thing, next);
      }
      for (const t of [...this.trips.values()]) this.travel(t);
      for (const b of [...this.bodies.values()]) this.fall(b);
    }
  }

  private travel(t: Trip): void {
    const { thing, top = 7, push = 30, brake = 24 } = t, dx = t.x - thing.x, dy = t.y - thing.y, far = Math.hypot(dx, dy);
    const free = Math.min(top, t.v + push * STEP), v = Math.min(free, Math.sqrt(2 * brake * far) + 0.2);
    // Leaning into the start, and back against the stop.
    const lean = Math.sign(dx) * (v < free - 0.01 ? -11 : v < top - 0.01 ? 9 : 3) * Math.min(1, Math.abs(dx) / (far + 0.01));
    thing.spin += (lean - thing.spin) * Math.min(1, 14 * STEP);
    t.v = v; t.pace?.(v);
    if (far <= v * STEP + 0.001) { thing.x = t.x; thing.y = t.y; this.trips.delete(thing); this.settle(thing); t.done?.(); return; }
    thing.x += (dx / far) * v * STEP; thing.y += (dy / far) * v * STEP;
  }
  /** Back upright after a stop. */
  private settle(thing: Thing): void { this.push(thing, { kind: 'feet', vx: 0, vy: 0, vz: 0, w: 0, bounce: 0, grip: 1 }); }

  private fall(b: Body): void {
    const { thing } = b, r = reach(thing, b.kind);
    b.vz -= GRAVITY * b.pull * STEP; b.vx += b.ax * STEP;
    thing.x += b.vx * STEP; thing.y += b.vy * STEP; thing.hop += b.vz * STEP; thing.spin += b.w * STEP;
    if (b.past && b.vz < 0 && thing.hop <= b.past.hop) { const { hit } = b.past; b.past = undefined; hit(); }
    b.grounded = false;
    if (b.lost || b.ghost) return;
    // The height at which it touches, which is below 0 for something tall lying on its side.
    const touch = reach(thing, b.kind) - thing.com * thing.size;
    if (thing.hop > touch) return;
    if (!this.land(thing.x, thing.y)) {
      // Nothing under its middle: the edge tips it over as it goes.
      if (b.kind === 'box') b.w += Math.sign(b.vx || 1) * (GRAVITY / (r + 0.5)) * DEG * 0.55 * STEP;
      if (thing.hop < touch - LOST) b.lost = true;
      return;
    }
    thing.hop = touch; b.grounded = true;
    const speed = -b.vz, slide = Math.hypot(b.vx, b.vy);
    let rub = b.grip * GRAVITY * STEP;
    if (speed > REST) {
      b.vz = speed * b.bounce; rub += b.grip * speed * 0.35;
      this.squash(thing, Math.min(0.16, speed * 0.012));
      b.onLand?.(speed);
    } else b.vz = 0;
    if (b.kind === 'ball') {
      // Rolling takes over from sliding, and hardly slows.
      b.w += ((b.vx / r) * DEG - b.w) * Math.min(1, (speed > REST ? 60 : 14) * STEP); b.vx *= 1 - 0.18 * STEP;
      return;
    }
    if (slide > 0) { const k = Math.max(0, 1 - rub / slide); b.vx *= k; b.vy *= k; }
    if (b.kind === 'feet') { thing.spin += (b.lean - thing.spin) * 11 * STEP; b.w = 0; return; }
    // The ground catches whichever part is lowest, which turns sliding into tumbling...
    b.w += ((b.vx / r) * DEG * 0.8 - b.w) * Math.min(1, (speed > REST ? 0.45 : 3 * STEP) * Math.min(1, b.grip / 0.4));
    // ...and the weight brings it down on its nearest side.
    const a = thing.spin / DEG, { com, half, size } = thing, slope = size * (-com * Math.sign(Math.cos(a)) * Math.sin(a) + half * Math.sign(Math.sin(a)) * Math.cos(a));
    b.w -= ((GRAVITY * slope) / (size * size * (com * com + half * half) * 1.3)) * DEG * STEP; b.w *= 1 - 5 * STEP;
  }
}
