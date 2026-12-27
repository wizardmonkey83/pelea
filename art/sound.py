"""Composes each map's opening soundtrack, in step with its film, from nothing but sums.

python art/sound.py <savanna|tundra|jungle|desert> <out.wav>
blender -b --factory-startup -P art/toy.py -- song public/toy/<biome> <out.wav>

Seconds into the scene: 0 the first light, 1.5 the camera lifts, 2.7-4.7 the land ripples,
5.4 the film settles on the map, 5.95-7.4 twelve squads land, 7.9 play begins.
"""
import sys, wave
import numpy as np

BIOME, PATH = sys.argv[1:3]
SR, LENGTH = 44100, 10.0
rng = np.random.default_rng(7); N = int(SR * LENGTH); t = np.arange(N) / SR
dry, wet = np.zeros((2, N)), np.zeros((2, N))
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
C2, G2, C3, F3, G3, A3, C4, D4, E4, F4, G4, A4, C5, D5, E5, G5, A5, C6 = 36, 43, 48, 53, 55, 57, 60, 62, 64, 65, 67, 69, 72, 74, 76, 79, 81, 84


def put(sound, at, gain=1., pan=0., send=.3):
    i = int(at * SR); s = sound[:max(0, N - i)] * gain; a = (pan + 1) * np.pi / 4
    for ch, g in enumerate((np.cos(a), np.sin(a))): dry[ch, i:i + len(s)] += s * g; wet[ch, i:i + len(s)] += s * g * send


def band(x, lo, hi):
    """Keeps the part of a sound between two pitches, with soft edges."""
    f = np.fft.rfftfreq(len(x), 1 / SR); g = 1 / (1 + (f / hi) ** 6) * (1 - 1 / (1 + (f / max(lo, 1)) ** 4)); return np.fft.irfft(np.fft.rfft(x) * g, len(x))


def curve(*points):
    """A volume line through (second, level) points."""
    x, y = zip(*points); return np.interp(t, x, y)


def kalimba(m, length=1.6):
    s = np.arange(int(SR * length)) / SR; f = hz(m)
    return (np.sin(2 * np.pi * f * s) * np.exp(-s * 3.4) + .35 * np.sin(2 * np.pi * f * 2.76 * s) * np.exp(-s * 11) + .16 * np.sin(2 * np.pi * f * 5.4 * s) * np.exp(-s * 26)) * np.minimum(1, s * 900)


def drum(low, length=.5, bend=1.7, slap=0.):
    s = np.arange(int(SR * length)) / SR; f = low * (1 + (bend - 1) * np.exp(-s * 34)); body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-s * (9 if low < 90 else 15))
    skin = band(rng.normal(size=len(s)), 700, 4200) * np.exp(-s * 70); return body + skin * (.35 + slap)


def voices(m, length, breath=.25):
    """A small choir singing "ah"."""
    s = np.arange(int(SR * length)) / SR; out = np.zeros(len(s))
    for d in (-.11, -.04, .03, .1):
        f = hz(m + d) * (1 + .006 * np.sin(2 * np.pi * (5.1 + d * 4) * s + d * 40)); ph = 2 * np.pi * np.cumsum(f) / SR
        for k in range(1, 13):
            p = k * hz(m); shape = np.exp(-((p - 720) / 260) ** 2) + .55 * np.exp(-((p - 1150) / 260) ** 2) + .16 * np.exp(-((p - 2700) / 420) ** 2) + .3 / k
            out += np.sin(ph * k + k * d * 9) * shape / k ** .4
    out += band(rng.normal(size=len(s)), 800, 3000) * breath * .5
    return out * np.minimum(1, s / .12) * np.minimum(1, np.maximum(0, (length - s) / .3)) / 5


def whistle(points, length, wobble=0, rate=0):
    s = np.arange(int(SR * length)) / SR; x, y = zip(*points); f = np.interp(s / length, x, y) * (1 + wobble * np.sin(2 * np.pi * rate * s))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * np.minimum(1, s / length)) ** .6


def bell(m, length=2.6):
    """Struck glass."""
    s = np.arange(int(SR * length)) / SR; f = hz(m)
    return sum(g * np.sin(2 * np.pi * f * k * s) * np.exp(-s * d) for k, g, d in ((1, 1, 2), (2.01, .5, 3), (3.02, .25, 5), (5.43, .2, 9), (8.1, .1, 16))) * np.minimum(1, s * 1500) * .7


def marimba(m, length=.9):
    s = np.arange(int(SR * length)) / SR; f = hz(m)
    return (np.sin(2 * np.pi * f * s) * np.exp(-s * 7) + .4 * np.sin(2 * np.pi * f * 3.93 * s) * np.exp(-s * 22) + .12 * np.sin(2 * np.pi * f * 9.6 * s) * np.exp(-s * 60)) * np.minimum(1, s * 900) * 1.3


def oud(m, length=1.5):
    """A plucked string: a burst of noise going round a loop that dulls it a little each time."""
    n = int(SR / hz(m)); ring = rng.uniform(-1, 1, n); ring = (ring + np.roll(ring, 1) + np.roll(ring, 2)) / 3; rounds = int(SR * length / n) + 1; out = []
    for _ in range(rounds): out.append(ring); ring = .996 * (.55 * ring + .45 * np.roll(ring, 1))
    out = np.concatenate(out)[:int(SR * length)]; k = np.arange(len(out)); return out * np.minimum(1, k / 40) * np.minimum(1, (len(out) - k) / 2000) * 2.2


def pipe(m, length, breath=.12, bend=0., wobble=.012):
    """A wooden flute; `bend` slides it up into the note, in semitones."""
    s = np.arange(int(SR * length)) / SR; f = hz(m) * 2 ** (-bend / 12 * np.exp(-s * 14)) * (1 + wobble * np.sin(2 * np.pi * 5.4 * s) * np.minimum(1, s * 2.5)); ph = 2 * np.pi * np.cumsum(f) / SR
    tone = np.sin(ph) + .28 * np.sin(2 * ph) + .16 * np.sin(3 * ph) + .05 * np.sin(5 * ph); air = band(rng.normal(size=len(s)), hz(m) * .9, hz(m) * 3) * breath * 4
    return (tone + air) * np.minimum(1, s / .05) * np.minimum(1, np.maximum(0, (length - s) / .16)) * .8


def drone(notes, level):
    for m, g in notes:
        saw = sum(np.sin(2 * np.pi * hz(m + d) * k * t) / k ** 1.5 for d in (-.05, .06) for k in range(1, 9)); put(saw * curve((0, 0), (1.2, .5), (3.5, .75), (5.4, 1), (7.6, .7), (9.4, 0), (10, 0)), 0, level * g, 0, .5)


def gusts(lo, hi, level):
    gust = band(rng.normal(size=N), lo, hi) * curve((0, .3), (1, .8), (2, .5), (3.4, 1.3), (5.2, .8), (7, .25), (10, 0)) * (1 + .4 * np.sin(2 * np.pi * .7 * t)); put(gust, 0, level, -.3, .1); put(np.roll(gust, 9000), 0, level * .8, .4, .1)


def answer(chords, level, sing=voices):
    """Full chords at the moments the picture turns."""
    for (at, length), chord in zip(((2.95, .95), (3.85, .8), (4.6, .85), (5.42, 1.9), (7.5, 1.9)), chords):
        for k, m in enumerate(chord): put(sing(m, length + .3), at, level, (k / len(chord) - .4) * 1.2, .8)


def landing(pluck, scale, low, last, gain=.17):
    """The film settles, the squads drop in one by one, and a last stroke starts the match."""
    swell = band(rng.normal(size=N), 2500, 11000) * np.where(t < 5.42, np.maximum(0, (t - 3.9) / 1.52) ** 2.5, np.exp(-(t - 5.42) * 3.2)); put(swell, 0, .13, 0, .5)
    put(drum(low, 1.5, 2.6, .4), 5.42, .95, 0, .5); put(drum(low * 2, .7, 1.8, .6), 5.42, .5, -.2, .5)
    for i in range(12): put(drum(84 + i * 7, .36, 1.6, .5), 5.95 + i * .13, .34 + .012 * i, -.75 + i * .136, .3); put(pluck(scale[i % len(scale)] + 12 * (i // len(scale)) - 12), 5.95 + i * .13, gain, -.6 + i * .11, .6)
    put(drum(low * .94, 1.7, 2.8, .5), 7.55, 1.0, 0, .5); put(drum(low * 1.9, .8, 1.8, .8), 7.55, .5, .2, .5)
    for k, m in enumerate(last): put(pluck(m), 7.55 + k * .028, gain * 1.15, -.5 + k * .2, .8)


def hiss(length=.06, lo=5200, hi=13000):
    n = int(SR * length); return band(rng.normal(size=n), lo, hi) * np.exp(-np.arange(n) / n * 5)


def savanna():
    # Dawn: wind over grass, insects, and three birds as the flock crosses the sun.
    gust = band(rng.normal(size=N), 180, 900) * curve((0, .2), (1, .8), (2, .5), (3.4, 1.3), (5.2, .8), (7, .25), (10, 0)) * (1 + .3 * np.sin(2 * np.pi * .7 * t))
    put(gust, 0, .5, -.3, .1); put(np.roll(gust, 9000), 0, .4, .4, .1)
    insects = np.sin(2 * np.pi * 4650 * t) * (np.sin(2 * np.pi * 21 * t) > .2) * (np.sin(2 * np.pi * 1.9 * t) > -.1) * curve((0, .5), (1.4, 1), (3, .1), (4, 0), (10, 0)); put(insects, 0, .018, .6, .5)
    for at, pan, base in ((.35, -.5, 2100), (.95, .1, 2500), (1.55, .5, 1900), (2.35, .7, 2300)):
        put(whistle(((0, base), (.3, base * 1.35), (1, base * .85)), .34), at, .10, pan, .9); put(whistle(((0, base * 1.1), (1, base * 1.3)), .16, .05, 28), at + .4, .07, pan, .9)

    # A low, warm floor that opens as the sun comes up.
    for m, g in ((C2, 1), (G2, .7), (C3, .5), (E4 - 12, .28)):
        saw = sum(np.sin(2 * np.pi * hz(m + d) * k * t) / k ** 1.5 for d in (-.05, .06) for k in range(1, 9)); put(saw * curve((0, 0), (1.2, .5), (3.5, .75), (5.4, 1), (7.6, .7), (9.4, 0), (10, 0)), 0, .055 * g, 0, .5)

    # A lone call, then everyone answers.
    for at, m, length, g in ((1.15, G3, .42, .9), (1.52, C4, .42, 1), (1.9, E4, .95, 1.1)): put(voices(m, length + .25), at, .21 * g, -.15, .8)
    for at, chord, length in ((2.95, (F3, A3, C4, F4), .95), (3.85, (G3, C4, D4, G4), .8), (4.6, (G3, D4, G4, A4 + 2), .85), (5.42, (C3, G3, C4, E4, G4), 1.9), (7.5, (C3, C4, E4, G4, C5), 1.9)):
        for k, m in enumerate(chord): put(voices(m, length + .3), at, .125, (k / len(chord) - .4) * 1.2, .8)

    # Thumb piano, running underneath.
    step = .1716
    for k, m in enumerate([C5, G4, E5, C5, G5, E5, C5, G4, A4, C5, F4 + 12, C5, A5, F4 + 12, C5, A4, G4, D5, G5, D5, A4 + 2, D5, G5, D5]):
        put(kalimba(m), 1.3 + k * step, .15 + .003 * k, .5 * np.sin(k * 1.3), .55)

    # Hand drums wake with the land, one for each ripple, over a gathering roll.
    for i in range(12): put(drum(98 + 7 * (i % 5), slap=.3), 2.71 + i * .0922 + .44, .16 + .015 * i, -.8 + i * .145, .3)
    beat = .1355
    for k in range(20):
        accent = k % 5 in (0, 3); put(drum(150 if k % 2 else 118, .28, 1.4, .5), 2.71 + k * beat, (.09 + .012 * k) * (1.5 if accent else .8), .35 * (-1) ** k, .25)
        put(band(rng.normal(size=2600), 5200, 13000) * np.exp(-np.arange(2600) / 520), 2.71 + k * beat, .03 + .003 * k, -.4, .2)
    swell = band(rng.normal(size=N), 2500, 11000) * np.where(t < 5.42, np.maximum(0, (t - 3.9) / 1.52) ** 2.5, np.exp(-(t - 5.42) * 3.2)); put(swell, 0, .16, 0, .5)

    # The film lands on the map, the squads drop in one by one, and a last stroke starts the match.
    put(drum(46, 1.5, 2.6, .4), 5.42, .95, 0, .5); put(drum(92, .7, 1.8, .6), 5.42, .5, -.2, .5)
    for i in range(12):
        at = 5.35 + .35 + i * .13 + .25; put(drum(84 + i * 7, .36, 1.6, .5), at, .36 + .012 * i, -.75 + i * .136, .3)
        put(kalimba([C5, D5, E5, G5, A5, C6][i % 6] + 12 * (i // 6) - 12), at, .17, -.6 + i * .11, .6)
    put(drum(43, 1.7, 2.8, .5), 7.55, 1.0, 0, .5); put(drum(88, .8, 1.8, .8), 7.55, .5, .2, .5)
    for k, m in enumerate((C4, G4, C5, E5, G5, C6)): put(kalimba(m, 2.4), 7.55 + k * .028, .2, -.5 + k * .2, .8)


def tundra():
    """Night wind, ice and glass bells in A minor, a distant choir, and sleigh bells as the snow clears."""
    gusts(260, 1500, .4); howl = np.sin(2 * np.pi * np.cumsum(520 + 160 * np.sin(2 * np.pi * .23 * t) + 60 * np.sin(2 * np.pi * .61 * t)) / SR) * curve((0, .3), (1.2, 1), (2.6, .4), (4, .8), (5.4, 0), (10, 0)); put(howl, 0, .02, .3, 1)
    for k in range(9): put(hiss(.02, 3000, 12000), .3 + k * .37 + rng.uniform(0, .2), .16, rng.uniform(-.8, .8), 1.2)
    drone(((33, 1), (40, .7), (45, .5), (52, .3)), .055)
    for at, m in ((.5, 76), (.95, 81), (1.4, 83), (1.85, 88), (2.4, 84)): put(bell(m, 3), at, .15, .4 * np.sin(m), 1)
    for at, m, length in ((1.2, 64, .7), (1.9, 69, 1.2)): put(voices(m, length + .3, .4), at, .13, -.2, 1)
    answer(((53, 60, 65, 69), (55, 59, 62, 67), (52, 59, 64, 71), (57, 60, 64, 69, 76), (57, 64, 69, 72, 81)), .12)
    for k, m in enumerate([81, 76, 72, 76, 84, 76, 81, 77, 84, 81, 77, 72, 79, 74, 83, 79, 86, 83, 80, 76, 83, 88, 83, 80]): put(bell(m, 1.8), 1.35 + k * .1716, .075 + .002 * k, .6 * np.sin(k * 1.3), .8)
    for k in range(22):
        # Sleigh bells.
        put(sum(np.sin(2 * np.pi * f * np.arange(4400) / SR) for f in (4200, 5130, 6370, 7450)) * np.exp(-np.arange(4400) / 800), 2.71 + k * .1229, (.012 + .0012 * k) * (1.7 if k % 2 == 0 else 1), .3 * (-1) ** k, .3)
        if k % 4 == 0: put(drum(62, .7, 1.7, .2), 2.71 + k * .1229, .34 + .01 * k, 0, .5)
    landing(lambda m: bell(m, 2), [81, 83, 84, 88, 91, 93], 41, (69, 76, 81, 84, 88, 93), .13)


def jungle():
    """Insects, frogs and parrots, then marimba, log drums and pan pipes in G."""
    buzz = np.sin(2 * np.pi * 5200 * t) * (np.sin(2 * np.pi * 31 * t) > 0) * (.6 + .4 * np.sin(2 * np.pi * 1.1 * t)) * curve((0, 1), (1.6, .8), (3, .2), (5, 0), (10, 0)); put(buzz, 0, .022, -.6, .5); gusts(400, 2200, .12)
    for k, at in enumerate((.15, .5, .62, 1.3, 1.42, 2.1)): put(whistle(((0, 260 + 40 * (k % 2)), (.4, 520), (1, 300)), .13, .3, 60), at, .16, (-.7, .6)[k % 2], .7)
    for at, pan in ((.8, .5), (1.05, .6), (1.75, .1), (2.3, -.5)): put(whistle(((0, 1500), (.2, 2600), (.6, 1700), (1, 2300)), .24, .16, 95) + hiss(.24, 1500, 5000) * .5, at, .13, pan, .9)
    for k in range(7): put(whistle(((0, 900), (1, 1900)), .05), .4 + k * .43, .1, .8 * np.sin(k * 2), 1.2)
    drone(((31, 1), (38, .7), (43, .5), (50, .25)), .045)
    for at, m, length in ((1.1, 74, .25), (1.36, 79, .25), (1.62, 77, .25), (1.88, 74, .7), (2.62, 71, .3), (5.42, 79, .5), (5.95, 83, 1.1)): put(pipe(m, length + .1, .2, 1), at, .17, -.2, .8)
    answer(((55, 60, 64, 67), (53, 57, 60, 65), (50, 57, 62, 66), (55, 59, 62, 67, 71), (55, 62, 67, 71, 79)), .1)
    for k, m in enumerate([67, 71, 74, 71, 77, 74, 71, 74, 72, 76, 79, 76, 69, 72, 77, 72, 74, 78, 81, 78, 74, 78, 81, 86, 83, 79, 74, 79, 83, 86, 83, 79]): put(marimba(m), 1.3 + k * .1287, .15 + .002 * k, .5 * np.sin(k * 1.3), .4)
    beat = .1355
    for k in range(20):
        put(marimba((43, 50, 46, 50, 55)[k % 5], .4) + drum((130, 175, 150)[k % 3], .4, 1.25, .3), 2.71 + k * beat, (.13 + .009 * k) * (1.4 if k % 5 in (0, 3) else .85), .5 * (-1) ** k, .25); put(hiss(.05), 2.71 + k * beat + beat / 2, .06, .5, .2)
    landing(marimba, [79, 81, 83, 86, 88, 91], 49, (67, 74, 79, 83, 86, 91), .2)


def desert():
    """Hot wind, a reed flute and a plucked lute on a D scale with a flat second, over a frame drum."""
    gusts(120, 700, .55); grit = band(rng.normal(size=N), 5000, 12000) * curve((0, .3), (1, 1), (2.4, .5), (4, 1), (5.4, .1), (10, 0)) * (.6 + .4 * np.sin(2 * np.pi * .9 * t)); put(grit, 0, .045, .3, .1)
    for at, pan in ((.7, .4), (2.2, -.4)): put(whistle(((0, 2300), (.25, 2700), (1, 1500)), .8, .02, 14), at, .05, pan, 1.3)
    drone(((38, 1), (45, .8), (50, .5)), .06)
    for at, m, length, bend in ((.55, 69, .55, 2), (1.05, 70, .2, 0), (1.22, 69, .2, 0), (1.4, 66, .3, 0), (1.68, 67, .2, 0), (1.86, 66, .2, 0), (2.04, 63, .22, 0), (2.24, 62, .75, 1), (5.42, 74, .35, 2), (5.8, 75, .2, 0), (5.98, 74, 1.2, 0)): put(pipe(m, length + .1, .28, bend, .02), at, .19, -.15, .9)
    answer(((50, 57, 62, 66), (51, 58, 63, 67), (48, 55, 60, 63), (50, 57, 62, 66, 69), (50, 57, 62, 69, 74)), .1)
    for k, m in enumerate([62, 69, 66, 67, 69, 70, 69, 66, 67, 66, 63, 62, 63, 66, 67, 69, 70, 72, 70, 69, 67, 69, 70, 74, 75, 74, 72, 70]): put(oud(m), 1.7 + k * .1355, .13 + .003 * k, .4 * np.sin(k * 1.1), .4)
    beat = .1355
    for k in range(20):
        # Doum, tek-a-tek, doum, tek.
        hit = 'D.TKD.T.'[k % 8]
        if hit == 'D': put(drum(78, .6, 1.5, .1), 2.71 + k * beat, .42 + .01 * k, -.1, .35)
        elif hit != '.': put(drum(330, .12, 1.2, 1.4), 2.71 + k * beat, .15 + .008 * k, .3, .35)
        put(hiss(.045, 6500, 14000), 2.71 + k * beat, .05 + .003 * k, -.5, .2)
    landing(oud, [74, 75, 78, 79, 81, 82], 44, (62, 69, 74, 78, 81, 86), .17)


dict(savanna=savanna, tundra=tundra, jungle=jungle, desert=desert)[BIOME]()

# An open-air echo.
n = int(SR * 1.9); tail = rng.normal(size=(2, n)) * np.exp(-np.arange(n) / SR * 3.6)
echo = np.stack([band(np.fft.irfft(np.fft.rfft(wet[c], N + n) * np.fft.rfft(tail[c], N + n))[:N], 160, 6500) for c in (0, 1)])
mix = dry + echo * .017
mix = np.tanh(mix / np.percentile(np.abs(mix), 99.7) * .8) * curve((0, 0), (.25, 1), (8.9, 1), (10, 0)); mix *= .89 / np.abs(mix).max()
with wave.open(PATH, 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((mix.T * 32767).astype('<i2').tobytes())
print('loudness each half second:', ' '.join(f'{np.sqrt((mix[:, i:i + SR // 2] ** 2).mean()):.2f}' for i in range(0, N, SR // 2)))
print('share of energy echo/dry', round(float((echo * .017).std() / dry.std()), 2), 'clipped', int((np.abs(mix) > .999).sum()))
