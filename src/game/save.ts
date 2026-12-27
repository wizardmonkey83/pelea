export interface Options { sound: boolean; music: boolean }
const KEY = 'pelea-save';

function read(): Options {
  try {
    const { options } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { options?: Partial<Options> };
    return { sound: options?.sound !== false, music: options?.music !== false };
  } catch { return { sound: true, music: true }; }
}
const saved = read();

export const options = (): Options => saved;
export function setOption(name: keyof Options, on: boolean): void {
  saved[name] = on;
  try { localStorage.setItem(KEY, JSON.stringify({ options: saved })); } catch { /* Private browsing: choices last for this visit only. */ }
}
