"""Turns a score into sound: notes, chords, drum patterns, panning, room and final level."""
import numpy as np
from instruments import *

QUAL = {'': [0, 4, 7], 'm': [0, 3, 7], '7': [0, 4, 7, 10], 'm7': [0, 3, 7, 10], 'maj7': [0, 4, 7, 11], 'maj9': [0, 4, 7, 11, 14],
        'm9': [0, 3, 7, 10, 14], '9': [0, 4, 7, 10, 14], 'sus': [0, 5, 7, 10], 'dim': [0, 3, 6, 9], 'm7b5': [0, 3, 6, 10], 'add9': [0, 4, 7, 14], '6': [0, 4, 7, 9]}


def chord(name):
    """'Am7' or 'G/B' -> (bass pitch class, root, intervals)"""
    name, _, low = name.partition('/')
    k = 2 if len(name) > 1 and name[1] in '#b' else 1
    root = midi(name[:k] + '4') % 12
    return (midi(low + '4') % 12 if low else root, root, QUAL[name[k:]])


def near(pcs, centre):
    """Each chord note in the octave closest to `centre`, lowest first."""
    return sorted({min((p + 12 * o for o in range(11)), key=lambda m: abs(m - centre)) for p in pcs})


# How far forward each player sits, measured the way a phone speaker carries sound
LEVEL = {'guitar': 2, 'pizz': 2, 'strings': 2.7, 'choir': 2.2, 'epiano': 1.4, 'bass': .95, 'celesta': 1.15, 'flute': .95,
         'shaker': 3, 'shaker_long': 3.2, 'sleigh': 2.6, 'brush': 2.3, 'brush_long': 2.4, 'hat': 3, 'tamb': 2.2, 'clave': 1.9, 'bell': 1.5,
         'conga_hi': 1.6, 'conga_lo': 1.6, 'djembe': 1.4, 'djembe_hi': 1.5, 'tom': 1.25, 'kick': 1.3, 'block_hi': 1.4, 'block_lo': 1.3,
         'rain': 1.8, 'bubbles': 2.6, 'triangle': 1.5}


class Song:
    def __init__(self, bpm, beats=4, swing=0.0, room=(1.7, 4200), wet=.2, seed=1):
        self.spb, self.beats, self.swing, self.room, self.wet = 60 / bpm, beats, swing, room, wet
        self.r = np.random.default_rng(seed)
        self.ev = []  # when (beats), instrument, pitch, length, loudness, pan, send
        self.tune = []  # the melody, kept for checking against the chords
        self.end = 0
        self.slow = None

    def when(self, b):
        whole = np.floor(b)
        f = b - whole
        if self.swing:
            s = .5 + self.swing * .167
            f = f / .5 * s if f < .5 else s + (f - .5) / .5 * (1 - s)
        b = whole + f
        if self.slow and b > self.slow[0]:  # a gentle slowing at the close
            x = b - self.slow[0]
            b += self.slow[1] * x * x
        return b * self.spb

    def note(self, at, inst, m, dur, v=.7, pan=0., send=1.):
        self.ev.append((at, inst, m, dur, v, pan, send))
        self.end = max(self.end, at + dur)

    def melody(self, bar, inst, text, v=.75, pan=0., send=1., shift=0, lead=True, gap=.92):
        """'D5/.5 B4/.5 r/1 | ...' : pitch/length in beats, bars split by |"""
        for i, part in enumerate(text.split('|')):
            at = (bar + i) * self.beats
            total = 0
            for tok in part.split():
                p, _, d = tok.partition('/')
                d = float(d or 1)
                if p != 'r':
                    accent = 1.08 if (total % 1 == 0) else .94
                    self.note(at + total, inst, midi(p) + shift, d * gap, v * accent, pan, send)
                    if lead:
                        self.tune.append((at + total, midi(p) + shift, d))
                total += d
            assert abs(total - self.beats) < 1e-6, (inst, bar + i, part, total)
        return self

    def chords(self, bar, names):
        """'G | C | Am7 D7' -> [(start beat, length, chord)]"""
        out = []
        for i, part in enumerate(names.split('|')):
            cs = part.split()
            n = self.beats / len(cs)
            out += [((bar + i) * self.beats + j * n, n, chord(c)) for j, c in enumerate(cs)]
        self.harmony = getattr(self, 'harmony', []) + out
        return out

    def pads(self, prog, inst, centre=62, v=.4, pan=0., send=1.2):
        for at, n, (_, root, q) in prog:
            for m in near([(root + i) % 12 for i in q], centre):
                self.note(at, inst, m, n * .98, v, pan, send)

    def pattern(self, prog, inst, steps, centre=62, v=.5, pan=0., send=1., length=None):
        """steps: [(beat, which, loudness)] where which is a chord note number, 'all' or 'top'"""
        for at, n, (_, root, q) in prog:
            ns = near([(root + i) % 12 for i in q], centre)
            for b, w, a in steps:
                if b >= n:
                    continue
                d = length or .9
                pick = ns if w == 'all' else ns[1:] if w == 'top' else [ns[w % len(ns)] + 12 * (w // len(ns))]
                for k, m in enumerate(pick):
                    self.note(at + b + .012 * k, inst, m, min(d, n - b), v * a, pan, send)

    def low(self, prog, steps, centre=40, v=.7, inst='bass'):
        """steps: [(beat, 'r' root / '5' fifth / '8' octave / '3' / 'up' lead-in to the next chord, length)]"""
        for i, (at, n, (b0, root, q)) in enumerate(prog):
            r = near([b0], centre)[0]
            nxt = near([prog[(i + 1) % len(prog)][2][0]], centre)[0]
            tone = {'r': r, '5': r + 7 if r + 7 < centre + 9 else r - 5, '8': r + 12, '3': near([(root + q[1]) % 12], r + 4)[0], 'up': nxt - 1 if nxt > r else nxt + 1}
            for b, w, d in steps:
                if b < n:
                    self.note(at + b, inst, tone[w], min(d, n - b) * .95, v, 0, .25)

    def beat(self, bar, bars_, inst, text, v=.5, pan=0., send=.6, skip=()):
        """One character per step through a bar: X loud, x normal, o soft, . silent"""
        text = text.replace(' ', '')
        step = self.beats / len(text)
        for b in range(bars_):
            if b in skip:
                continue
            for i, c in enumerate(text):
                if c != '.':
                    self.ev.append(((bar + b) * self.beats + i * step, inst, None, 0, v * {'X': 1.25, 'x': .9, 'o': .5}[c], pan, send))

    def hit(self, bar, beat, inst, v=.5, pan=0., send=1.):
        self.ev.append((bar * self.beats + beat, inst, None, 0, v, pan, send))

    def render(self, tail=3.0):
        n = int((self.when(self.end) + tail) * SR)
        dry, wet = np.zeros((2, n)), np.zeros((2, n))
        cache = {}
        for at, inst, m, d, v, pan, send in self.ev:
            v = v * self.r.uniform(.9, 1.08)
            sec = self.when(at + d) - self.when(at) if d else 0
            loose = inst not in ('bass',)
            start = int(max(0, self.when(at) + self.r.normal(0, .005 if loose else .002)) * SR)
            key = (inst, m, round(sec, 2), round(v, 1), int(self.r.integers(3)))
            if key not in cache:
                cache[key] = DRUMS[inst](key[3]) if m is None else TUNED[inst](m, max(sec, .05), min(1, max(.2, key[3])))
            y = cache[key] * v * LEVEL.get(inst, 1)
            if y.ndim == 1:
                a = (pan + 1) * np.pi / 4
                y = np.stack([y * np.cos(a), y * np.sin(a)]) * 1.2
            k = min(y.shape[1], n - start)
            if k > 0:
                dry[:, start:start + k] += y[:, :k]
                wet[:, start:start + k] += y[:, :k] * send
        mix = dry + reverb(wet, *self.room) * self.wet * 2.2
        mix = hp(mix, 38)
        # Ease down the loudest moments, then bring the whole piece to one level
        level = np.sqrt(lp(np.maximum((mix ** 2).mean(axis=0), 0), 6, 1).clip(1e-9))
        ref = np.percentile(level, 70)
        mix = mix * np.minimum(1, (ref / level.clip(1e-5)) ** .35)
        mix /= np.percentile(np.abs(mix), 99.9) / .6
        mix = np.tanh(mix * 1.02) / 1.02
        f = int(1.2 * SR)
        mix[:, -f:] *= np.cos(np.linspace(0, np.pi / 2, f)) ** 2
        return mix.astype(np.float32)

    def clashes(self):
        """Long or on-the-beat melody notes that rub against the chord under them."""
        bad = []
        for at, m, d in self.tune:
            for s, n, (_, root, q) in self.harmony:
                if s <= at < s + n:
                    pcs = {(root + i) % 12 for i in q}
                    if m % 12 not in pcs and d >= 1 and any((m - p) % 12 == 1 for p in pcs):
                        bad.append((round(at / self.beats, 2), m, d))
        return bad
