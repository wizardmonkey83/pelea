import { describe, expect, it } from 'vitest';
import { PadSeats } from '../src/game/controllers.ts';

const match = (duo: boolean, connected: number[], last: number | null = null) => {
  const s = new PadSeats();
  s.use(last); s.begin(duo, connected);
  return s;
};

describe('controllers', () => {
  it('gives two players a controller each, one controller to player 2, or a shared keyboard', () => {
    const two = match(true, [0, 1]), one = match(true, [0]), none = match(true, []);
    expect([two.device(0), two.device(1), two.bothPads]).toEqual(['pad', 'pad', true]);
    expect([one.device(0), one.device(1), one.typist]).toEqual(['keys', 'pad', 0]);
    expect([none.device(0), none.device(1), none.split]).toEqual(['left', 'right', true]);
  });
  it('lets only the right person make each player\'s choices', () => {
    const two = match(true, [0, 1]), one = match(true, [0]), none = match(true, []), solo = match(false, [0]);
    expect([two.may(0, 0), two.may(0, 1), two.may(1, 1), two.may(1, -1)]).toEqual([true, false, true, true]);
    expect([one.may(0, -1), one.may(0, 0), one.may(1, 0), one.may(1, -1)]).toEqual([true, false, true, false]);
    expect([none.may(0, -1), none.may(1, -1)]).toEqual([true, true]);
    expect([solo.may(0, 0), solo.may(0, -1)]).toEqual([true, true]);
  });
  it('keeps the other player on their own controller when one drops out', () => {
    const s = match(true, [0, 1]);
    expect(s.lost([1])).toEqual([0]);
    s.release(0);
    expect(s.playerOf(1)).toBe(1);
    expect(s.claim(0, 1)).toBe(false);
    expect(s.claim(0, 4)).toBe(true);
    expect([s.playerOf(4), s.playerOf(1)]).toEqual([0, 1]);
  });
  it('lets controllers come back in any order', () => {
    const s = match(true, [0, 1]);
    expect(s.lost([])).toEqual([0, 1]);
    s.release(0); s.release(1);
    s.claim(0, 1); s.claim(1, 0);
    expect([s.playerOf(1), s.playerOf(0)]).toEqual([0, 1]);
    s.begin(true, [0, 1]);
    expect(s.playerOf(1), 'a rematch keeps seats').toBe(0);
  });
  it('hands the keyboard to whoever lost their controller', () => {
    const s = match(true, [0, 1]);
    s.release(1);
    expect([s.typist, s.device(1), s.split]).toEqual([1, 'keys', false]);
  });
  it('lets a spare controller join only where a player is on the keyboard', () => {
    const s = match(true, []);
    expect([s.join(3), s.playerOf(3)]).toEqual([true, 1]);
    expect(s.join(3)).toBe(false);
    expect([s.join(5), s.playerOf(5)]).toEqual([true, 0]);
    expect([s.join(6), s.playerOf(6)]).toEqual([false, -1]);
  });
  it('only pauses a solo player who is using the controller', () => {
    expect(match(false, [0], 0).lost([])).toEqual([0]);
    expect(match(false, [0]).lost([])).toEqual([]);
    const s = match(false, [0], 0);
    s.use(null);
    expect([s.lost([]), s.device(0)]).toEqual([[], 'keys']);
  });
  it('keeps two players on the devices they joined with', () => {
    const s = new PadSeats();
    s.pair(1, 0); s.begin(true, [0, 1]);
    expect([s.playerOf(1), s.playerOf(0)]).toEqual([0, 1]);
    s.end(); s.pair(null, null); s.begin(true, [0, 1]);
    expect(s.split).toBe(true);
    s.end(); s.pair(0, null);
    expect([s.may(0, 0), s.may(0, -1), s.may(1, -1), s.typist]).toEqual([true, false, true, 1]);
    s.end();
    expect(s.may(0, 3), 'menus answer to anyone').toBe(true);
  });
  it('forgets everyone between matches', () => {
    const s = match(true, [0, 1]);
    s.end();
    expect(s.lost([])).toEqual([]);
  });
});
