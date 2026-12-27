import { expect, test } from 'vitest';
import { Lens } from '../src/game/lens.ts';

const lens = new Lens([0, -29.5, 24.5], [0, -1.5, 0.9], 36, 1920, 1080);

test('the point the camera aims at is the middle of the screen', () => {
  const p = lens.at(0, -1.5, 0.9);
  expect(p.x).toBeCloseTo(960); expect(p.y).toBeCloseTo(540);
});
test('screen positions turn back into the same spot on the ground', () => {
  for (const [x, y, z] of [[-14, 6, 1.3], [9, -7, 2.8], [0, 0, 0]]) {
    const p = lens.at(x, y, z), g = lens.ground(p.x, p.y, z);
    expect(g.x).toBeCloseTo(x); expect(g.y).toBeCloseTo(y);
  }
});
test('higher ground is higher on screen, and further things are smaller', () => {
  expect(lens.at(0, 0, 3).y).toBeLessThan(lens.at(0, 0, 1).y);
  expect(lens.at(0, 8, 1).k).toBeLessThan(lens.at(0, -8, 1).k);
});
