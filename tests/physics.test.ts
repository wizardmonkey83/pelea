import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAX_SQUAD } from '../src/core/conquest.ts';
import { BIOMES } from '../src/core/map.ts';
import { GRAVITY, World, lift, lob, type Thing } from '../src/game/physics.ts';
import { faceOff, footing, landMap, podium, squadSpots, type Join } from '../src/game/staging.ts';

const thing = (x = 0, y = 0): Thing => ({ x, y, hop: 0, spin: 0, give: 0, size: 1, com: 0.95, half: 0.5 });
const play = (world: World, seconds: number, each?: () => void) => { for (let t = 0; t < seconds; t += 1 / 60) { world.step(1000 / 60); each?.(); } };

describe('physics', () => {
  it('jumps as high as asked, and lands where it left', () => {
    const world = new World(() => true), t = thing(); let top = 0;
    world.jump(t, 1.2); play(world, 1.5, () => { top = Math.max(top, t.hop); });
    expect(top).toBeCloseTo(1.2, 1); expect(t.hop).toBeCloseTo(0, 2); expect(t.x).toBe(0); expect(t.spin).toBeCloseTo(0, 1);
  });
  it('lands a throw on its mark, on time', () => {
    const world = new World(() => true), t = thing(); let landed = 0, clock = 0;
    world.push(t, { kind: 'feet', ...lob(5, 0, 0.8), grip: 9, bounce: 0, onLand: () => { landed ||= clock; } });
    play(world, 1.5, () => { clock += 1 / 60; });
    expect(landed).toBeCloseTo(0.8, 1); expect(Math.abs(t.x - 5)).toBeLessThan(0.15);
  });
  it('loses energy with every bounce, and comes to rest on the ground', () => {
    const world = new World(() => true), t = thing(), hits: number[] = [];
    world.push(t, { kind: 'ball', vz: lift(4), bounce: 0.5, onLand: (v) => { hits.push(v); } }); play(world, 6);
    expect(hits.length).toBeGreaterThan(2); hits.reduce((a, b) => { expect(b).toBeLessThan(a); return b; });
    expect(hits[0]).toBeCloseTo(Math.sqrt(2 * GRAVITY * 4), 0); expect(t.hop).toBeCloseTo(0, 2);
  });
  it('settles a tumbling box on its feet or its side', () => {
    for (let k = 0; k < 12; k++) {
      const world = new World(() => true), t = thing(); world.push(t, { kind: 'box', vx: 2 + k * 0.4, vz: 5, w: 200 + k * 40 }); play(world, 9);
      const turn = ((t.spin % 90) + 90) % 90; expect(Math.min(turn, 90 - turn)).toBeLessThan(8); expect(Math.abs(t.hop)).toBeLessThan(0.6);
    }
  });
  it('runs to a spot and stops exactly there', () => {
    const world = new World(() => true), t = thing(); let done = 0; world.run(t, { x: 4, y: -2, done: () => { done++; } }); play(world, 2);
    expect([t.x, t.y, done]).toEqual([4, -2, 1]); expect(t.spin).toBeCloseTo(0, 1);
  });
  it('does the same whatever the frame rate', () => {
    const end = (fps: number) => { const world = new World(() => true), t = thing(); world.push(t, { kind: 'box', vx: 5, vz: 6, w: 100 }); for (let k = 0; k < fps * 2; k++) world.step(1000 / fps); return t.x; };
    expect(Math.abs(end(30) - end(144))).toBeLessThan(0.1);
  });
});

describe.each(BIOMES.map((b) => b.id))('footing in %s', (id) => {
  const join = JSON.parse(readFileSync(new URL(`../public/toy/${id}/join.json`, import.meta.url), 'utf8')) as Join, land = landMap(join);
  /** Land all round, wider than a pair of feet. The seam between the halves counts. */
  const stands = ({ x, y }: { x: number; y: number }) => [0, 1, 2, 3, 4, 5, 6, 7].every((k) => land(x + Math.cos((k * Math.PI) / 4) * 0.55, y + Math.sin((k * Math.PI) / 4) * 0.55));
  const crowds = Array.from({ length: MAX_SQUAD }, (_, k) => k + 1);
  it('puts every squad on its own land', () => { for (const n of crowds) for (const near of [true, false]) for (const { x, y } of squadSpots(n, near)) expect(footing(join, 0, x, y)).toBeGreaterThan(0.5); });
  it('puts everyone facing off on the joined land', () => {
    for (const a of crowds) for (const b of crowds) for (const dir of [1, -1] as const) {
      const { star, crowd, losers, joiners, joined } = faceOff(a - 1, b, 3, dir, join.meet);
      for (const spot of [star, ...crowd, ...losers, ...joiners, ...joined]) expect(stands(spot), JSON.stringify(spot)).toBe(true);
    }
  });
  it('puts the winners on the joined land', () => { for (const n of crowds) for (const spot of podium(n, join)) expect(stands(spot)).toBe(true); });
  it('throws the losers clear over the edge', () => {
    for (const dir of [1, -1] as const) for (const { x, y } of faceOff(1, MAX_SQUAD, 0, dir, join.meet).losers) for (const [vx, vz] of [[6.2, 8.5], [7, 6.5], [7.5, 8]]) for (const w of [200, 460]) {
      const world = new World(land), t = thing(x, y); let gone = 0, clock = 0;
      world.push(t, { kind: 'box', vx: dir * vx, vz, w: dir * w, bounce: 0.34, grip: 0.16 });
      play(world, 2.6, () => { clock += 1 / 60; if (t.hop < -3) gone ||= clock; }); expect(gone, `${dir} ${x} ${vx} ${w}`).toBeGreaterThan(0);
    }
  });
});
