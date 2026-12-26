let ctx: AudioContext | null = null;
let muted = false;

export const toggleMute = (): boolean => (muted = !muted);
export const isMuted = (): boolean => muted;

type Note = [freq: number, at: number, length: number];
const SOUNDS: Record<string, Note[]> = {
  tick: [[520, 0, 0.04]],
  pick: [[660, 0, 0.05]],
  undo: [[330, 0, 0.05]],
  bad: [[170, 0, 0.12], [120, 0.1, 0.16]],
  good: [[523, 0, 0.07], [784, 0.07, 0.12]],
  win: [[392, 0, 0.1], [523, 0.1, 0.1], [659, 0.2, 0.1], [784, 0.3, 0.25]],
  lose: [[330, 0, 0.14], [262, 0.14, 0.14], [196, 0.28, 0.3]],
  hurry: [[880, 0, 0.05]],
};

export function play(name: keyof typeof SOUNDS): void {
  if (muted) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    for (const [freq, at, length] of SOUNDS[name]) {
      const osc = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime + at;
      osc.type = 'square'; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.05, t); gain.gain.exponentialRampToValueAtTime(0.001, t + length);
      osc.connect(gain).connect(ctx.destination); osc.start(t); osc.stop(t + length);
    }
  } catch { /* Sound is optional. */ }
}
