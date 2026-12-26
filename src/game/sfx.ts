import { options, setOption } from './save.ts';

let ctx: AudioContext | null = null;
let hiss: AudioBuffer | null = null;

export const isMuted = (): boolean => !options().sound;
export const toggleMute = (): void => setOption('sound', isMuted());

/** The one audio output, shared with the music; null where sound is not available. */
export function audio(): AudioContext | null {
  try { return (ctx ??= new AudioContext()); } catch { return null; }
}
/** A burst of filtered noise, for drums and thumps. */
export function noise(out: AudioNode, at: number, length: number, volume: number, cutoff: number): void {
  const c = out.context;
  if (!hiss) {
    hiss = c.createBuffer(1, c.sampleRate / 2, c.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
  src.buffer = hiss; filter.type = cutoff > 2000 ? 'highpass' : 'lowpass'; filter.frequency.value = cutoff;
  gain.gain.setValueAtTime(volume, at); gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
  src.connect(filter).connect(gain).connect(out); src.start(at); src.stop(at + length);
}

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
  charge: [[196, 0, 0.08], [262, 0.08, 0.08], [330, 0.16, 0.08], [392, 0.24, 0.12]],
  clash: [[90, 0, 0.18], [140, 0.05, 0.12]],
};

export function play(name: keyof typeof SOUNDS): void {
  const ctx = audio();
  if (isMuted() || !ctx) return;
  try {
    if (name === 'clash') noise(ctx.destination, ctx.currentTime, 0.35, 0.3, 900);
    if (ctx.state === 'suspended') void ctx.resume();
    for (const [freq, at, length] of SOUNDS[name]) {
      const osc = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime + at;
      osc.type = 'square'; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.05, t); gain.gain.exponentialRampToValueAtTime(0.001, t + length);
      osc.connect(gain).connect(ctx.destination); osc.start(t); osc.stop(t + length);
    }
  } catch { /* Sound is optional. */ }
}
