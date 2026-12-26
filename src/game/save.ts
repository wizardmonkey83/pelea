import { EXPEDITION } from '../core/expedition.ts';

interface Save { cleared: number; daily: { date: string; best: number }; options: Options }
export interface Options { sound: boolean; music: boolean }
const KEY = 'pelea-save';
const blank: Save = { cleared: 0, daily: { date: '', best: 0 }, options: { sound: true, music: true } };

function read(): Save {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>;
    return {
      cleared: Math.min(EXPEDITION.length, Math.max(0, Math.floor(Number(raw.cleared) || 0))),
      daily: { date: String(raw.daily?.date ?? ''), best: Number(raw.daily?.best) || 0 },
      options: { sound: raw.options?.sound !== false, music: raw.options?.music !== false },
    };
  } catch { return structuredClone(blank); }
}
function write(save: Save): void {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* Private browsing: progress lasts for this visit only. */ }
}

const save = read();

export const options = (): Options => save.options;
export function setOption(name: keyof Options, on: boolean): void { save.options[name] = on; write(save); }

/** Number of Expedition stops won, which is also the furthest one open. */
export const cleared = (): number => save.cleared;
export function clearStop(stop: number): void {
  if (stop + 1 > save.cleared) { save.cleared = stop + 1; write(save); }
}

export function today(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export const dailyBest = (date: string): number => (save.daily.date === date ? save.daily.best : 0);
export function recordDaily(date: string, score: number): boolean {
  if (score <= dailyBest(date)) return false;
  save.daily = { date, best: score }; write(save);
  return true;
}
