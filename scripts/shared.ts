// What the English and Spanish builders have in common.

/** What a word means: its own meaning, or how it relates to its base (a code from src/core/definitions.ts) and what that means. */
export interface Meaning { word: string; base: string; how: string; text: string }

/** One line for each meaning, "meaning|base|words", listing every word that shares it. Words keep their accents, and those that are forms of the base end in "/" and a code. */
export function group(all: Meaning[]): string {
  const lines = new Map<string, string[]>();
  for (const { word, base, how, text } of all) {
    const key = `${text}|${base}`, entry = how ? `${word}/${how}` : word, list = lines.get(key);
    if (list) list.push(entry); else lines.set(key, [entry]);
  }
  return [...lines].map(([key, list]) => `${key}|${list.join(' ')}`).join('\n');
}

/** Letter values: 1 for the commonest letters up to 15 for the rarest, by how many familiar words use each. */
export function letterValues(familiar: string[], letters: string): Record<string, number> {
  const shares = [...letters].map((c) => [c, familiar.filter((w) => w.includes(c)).length / familiar.length] as const);
  const max = Math.max(...shares.map(([, s]) => s));
  return Object.fromEntries(shares.map(([c, s]) => [c, s ? Math.min(15, Math.max(1, Math.round(1 + 0.85 * Math.log(max / s) ** 2))) : 15]));
}
