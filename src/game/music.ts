import { options, setOption } from './save.ts';
import { audio, noise } from './sfx.ts';
import { TUNES, hertz, midi, triad, type Tune, type TuneName } from './tunes.ts';

const AHEAD_S = 0.3;
const CLIP_VOLUME = 0.5;
interface Player { id: string; tune: Tune; shift: number; bus: GainNode; step: number; next: number }

let wanted: { name: TuneName; shift: number } | null = null;
let player: Player | null = null;
let held = false;

/** Switches to a tune, or leaves it running if it is already on. `shift` moves it up or down in semitones. */
export function playMusic(name: TuneName, shift = 0): void { wanted = { name, shift }; held = false; tick(); }
export function holdMusic(on: boolean): void { held = on; tick(); }
export const musicOn = (): boolean => options().music;
export function toggleMusic(): void { setOption('music', !musicOn()); tick(); }
/** Makes room for a fanfare. */
export function duckMusic(ms: number): void {
  if (!player) return;
  const { gain } = player.bus, now = player.bus.context.currentTime;
  gain.cancelScheduledValues(now); gain.setTargetAtTime(0.25, now, 0.04); gain.setTargetAtTime(1, now + ms / 1000, 0.4);
}

/** Plays a recording in place of the music. Returns a function that fades it out early. */
export function playClip(data: ArrayBuffer): () => void {
  const ctx = audio();
  if (!ctx || !musicOn()) return () => undefined;
  const gain = ctx.createGain(), src = ctx.createBufferSource(), began = ctx.currentTime;
  let over = false;
  gain.gain.value = CLIP_VOLUME; src.connect(gain).connect(ctx.destination);
  // Decoding takes a moment, so join the recording where the picture has got to.
  void ctx.decodeAudioData(data.slice(0)).then((buffer) => { if (!over) { src.buffer = buffer; src.start(0, Math.max(0, ctx.currentTime - began)); } }).catch(() => undefined);
  return () => { if (over) return; over = true; gain.gain.setTargetAtTime(0, ctx.currentTime, 0.1); setTimeout(() => gain.disconnect(), 900); };
}

function stop(): void {
  if (!player) return;
  const { bus } = player, now = bus.context.currentTime;
  bus.gain.cancelScheduledValues(now); bus.gain.setTargetAtTime(0, now, 0.12);
  setTimeout(() => bus.disconnect(), 1500);
  player = null;
}

function tone(p: Player, type: OscillatorType, note: number, at: number, length: number, volume: number): void {
  const ctx = p.bus.context, osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type; osc.frequency.value = hertz(note + p.shift);
  gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(volume, at + 0.012); gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
  osc.connect(gain).connect(p.bus); osc.start(at); osc.stop(at + length + 0.02);
}

function schedule(p: Player, eighth: number): void {
  const { tune, step, next: at } = p, bars = tune.lead.length;
  const bar = Math.floor(step / 8) % bars, beat = step % 8, loop = Math.floor(step / (8 * bars));
  const row = tune.lead[bar].split(' '), [root, third, fifth] = triad(tune.chords[bar]);
  const calm = !tune.drums;
  // Every third time round the melody rests, so a long match does not grate.
  if (loop % 3 !== 2 && row[beat] !== '.' && row[beat] !== '-') {
    let held = 1;
    while (row[beat + held] === '-') held++;
    tone(p, tune.wave, midi(row[beat]), at, eighth * held * 0.95, calm ? 0.07 : 0.026);
  }
  tone(p, 'triangle', [root, fifth, root + 12, fifth][beat % 4] + 12, at, eighth * 0.8, loop % 3 === 2 ? 0.04 : 0.02);
  if (calm ? beat % 4 === 0 : beat % 2 === 0 || beat === 7) tone(p, 'triangle', root - 12, at, eighth * (calm ? 3.5 : 0.9), 0.085);
  if (beat === 4) tone(p, 'triangle', third + 12, at, eighth * 3, 0.022);
  if (tune.drums) {
    if (beat % 4 === 0) tone(p, 'sine', 33 - p.shift, at, 0.13, 0.14);
    noise(p.bus, at, beat % 4 === 2 ? 0.1 : 0.03, beat % 4 === 2 ? 0.035 : 0.012, 5000);
  }
}

function tick(): void {
  if (!wanted || held || !musicOn()) { stop(); return; }
  const ctx = audio();
  // Browsers keep sound off until the first click or key press.
  if (!ctx || ctx.state !== 'running') return;
  const id = `${wanted.name}${wanted.shift}`;
  if (player?.id !== id) {
    stop();
    const bus = ctx.createGain();
    bus.connect(ctx.destination);
    player = { id, tune: TUNES[wanted.name], shift: wanted.shift, bus, step: 0, next: ctx.currentTime + 0.15 };
  }
  const eighth = 30 / player.tune.bpm;
  if (player.next < ctx.currentTime) player.next = ctx.currentTime + 0.05;
  while (player.next < ctx.currentTime + AHEAD_S) { schedule(player, eighth); player.step++; player.next += eighth; }
}

export function startMusic(): void {
  setInterval(tick, 80);
  const wake = () => { const ctx = audio(); if (ctx?.state === 'suspended' && !document.hidden) void ctx.resume(); };
  window.addEventListener('keydown', wake); window.addEventListener('pointerdown', wake);
  // Silence while the tab is in the background or the window is minimised.
  document.addEventListener('visibilitychange', () => { if (document.hidden) void audio()?.suspend(); else wake(); });
}
