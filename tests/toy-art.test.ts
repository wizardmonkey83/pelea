import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ANIMALS } from '../src/core/animals.ts';
import { BIOMES } from '../src/core/map.ts';

const has = (file: string) => existsSync(new URL(`../public/toy/${file}`, import.meta.url));
const json = (file: string) => JSON.parse(readFileSync(new URL(`../public/toy/${file}`, import.meta.url), 'utf8'));
const steps = Array.from({ length: 10 }, (_, k) => k);

describe('toy art', () => {
  it.each(ANIMALS.map((a) => a.id))('has every view of the %s', (id) => {
    expect(['', '-near', '-far', '-map', '-tug', '-grip'].map((v) => `${id}${v}.webp`).filter((f) => !has(f))).toEqual([]);
  });
  it.each(BIOMES)('has every picture of $id', ({ id, patches }) => {
    const cast = ANIMALS.map((a) => a.id);
    const files = [
      'board.webp', 'menu.webp', 'tug.webp', 'intro.webm', 'intro.ogg',
      ...patches.flatMap((_, i) => [...cast, 'bare'].map((a) => `land-${i}-${a}.webp`)),
      ...steps.flatMap((k) => [`join-${k}.webp`, ...cast.flatMap((a) => [`near-${a}-${k}.webp`, `far-${a}-${k}.webp`])]),
    ];
    expect(files.filter((f) => !has(`${id}/${f}`))).toEqual([]);
    expect(json(`${id}/land.json`)).toHaveLength(patches.length);
    const { near, far, boxes } = json(`${id}/join.json`);
    for (const list of [near, far, boxes.near, boxes.far]) expect(list).toHaveLength(steps.length);
  });
});
