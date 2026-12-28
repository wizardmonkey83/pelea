/** Where everyone stands in a battle. Kept apart from the drawing so that tests can check there is always land underfoot. */
export interface Spot { x: number; y: number; size: number }
/** What art/toy.py says about a battle's land: how far each half has slid at every step, where they touch, and the ground inside each rim before sliding. */
export interface Join {
  boxes: Record<'near' | 'far', number[][]>; near: [number, number][]; far: [number, number][]; meet: [number, number];
  ground: Record<'near' | 'far', [number, number][]>;
}
/** The middle of each squad before the land closes up, clear of its edges. */
export const SPOTS = { near: [3.7, -3], far: [-6.4, 11.7] } as const;
/** How wide the coloured rim is. It can be stood on, but nobody is placed there. */
const RIM = 0.5;

/** Rows of up to four, the shorter one behind. */
function rows(n: number, size: number, [cx, cy]: readonly [number, number]): Spot[] {
  const rear = n > 3 ? Math.floor(n / 2) : 0;
  return Array.from({ length: n }, (_, k) => {
    const back = k < rear, count = back ? rear : n - rear, at = back ? k : k - rear;
    return { x: cx + ((at - (count - 1) / 2) * 1.1 + (back ? 0.28 : 0)) * size, y: cy + (rear ? (back ? 0.75 : -0.65) : 0) * size, size };
  });
}
export const squadSpots = (n: number, near: boolean): Spot[] => rows(n, near ? 0.86 : 1.2, near ? SPOTS.near : SPOTS.far);
/** The winners' place on the joined land, clear of the result card. */
export const podium = (n: number, { far }: Pick<Join, 'far'>): Spot[] => { const [dx, dy] = far[far.length - 1]; return rows(n, 1.1, [SPOTS.far[0] + dx, SPOTS.far[1] + dy]); };

/** Two sides facing each other across the seam. `dir` is the losers' side: 1 for right, -1 for left. */
export function faceOff(crowd: number, losers: number, recruits: number, dir: 1 | -1, [mx, meetY]: readonly [number, number]): { y: number; there: number; star: Spot; crowd: Spot[]; losers: Spot[]; joiners: Spot[]; joined: Spot[] } {
  const y = meetY - 0.2, there = mx + dir * 2.9;
  const line = (n: number, out: number, middle: number): Spot[] => Array.from({ length: n }, (_, k) => {
    const row = Math.floor(k / 4), wide = Math.min(4, n - row * 4);
    return { x: middle + ((k % 4) - (wide - 1) / 2) * 0.8 + out * row * 0.2, y: y + row * 0.95, size: 1 };
  });
  return {
    y, there, star: { x: mx - dir * 2.2, y: y - 0.2, size: 1 }, crowd: line(crowd, -dir, mx - dir * 4.7), losers: line(losers, dir, there),
    joiners: Array.from({ length: recruits }, (_, k) => ({ x: mx + dir * (0.5 + k * 0.7), y: y + 1.7, size: 1 })),
    joined: Array.from({ length: recruits }, (_, k) => ({ x: mx - dir * (3.5 + k * 0.8), y: y + 1.5, size: 1 })),
  };
}

type Point = readonly [number, number];
/** How far a point is inside a loop, or outside it as a negative number. */
function depthIn(loop: readonly Point[], x: number, y: number): number {
  let inside = false, near = Infinity;
  loop.forEach(([ax, ay], i) => {
    const [bx, by] = loop[(i + 1) % loop.length], dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    near = Math.min(near, Math.hypot(ax + dx * t - x, ay + dy * t - y));
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside ? near : -near;
}
/** How far a point is inside the solid ground, rims included, once the halves have slid this many steps. */
export function footing({ ground, near, far }: Join, step: number, x: number, y: number): number {
  return RIM + Math.max(depthIn(ground.near, x - near[step][0], y - near[step][1]), depthIn(ground.far, x - far[step][0], y - far[step][1]));
}
/** A quick test for land under a point when the halves are together. */
export function landMap(join: Join): (x: number, y: number) => boolean {
  const cell = 0.1, w = 220, h = 180, x0 = -11, y0 = -5, map = new Uint8Array(w * h), last = join.near.length - 1;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) map[j * w + i] = footing(join, last, x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell) > 0 ? 1 : 0;
  return (x, y) => { const i = Math.floor((x - x0) / cell), j = Math.floor((y - y0) / cell); return i >= 0 && j >= 0 && i < w && j < h && map[j * w + i] === 1; };
}
