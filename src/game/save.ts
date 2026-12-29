import type { Language } from '../core/definitions.ts';
import { languageOf } from './languages.ts';

export interface Options { sound: boolean; music: boolean; language: Language }
const KEY = 'pelea-save';

function read(): Options {
  let was: Partial<Options> = {};
  try { was = (JSON.parse(localStorage.getItem(KEY) ?? '{}') as { options?: Partial<Options> }).options ?? {}; } catch { /* Nothing kept, or nothing readable. */ }
  return { sound: was.sound !== false, music: was.music !== false, language: languageOf(was.language).id };
}
const saved = read();

export const options = (): Options => saved;
export function setOption<K extends keyof Options>(name: K, value: Options[K]): void {
  saved[name] = value;
  try { localStorage.setItem(KEY, JSON.stringify({ options: saved })); } catch { /* Private browsing: choices last for this visit only. */ }
}
