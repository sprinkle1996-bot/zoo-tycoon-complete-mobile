"""Every instrument in the soundtrack, built from sine waves, noise and filters. No samples are used."""
import numpy as np
from functools import lru_cache
from scipy.signal import lfilter, butter, sosfilt, fftconvolve

SR = 44100
rng = np.random.default_rng(7)
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(name):
    n = NAMES[name[0]] + name.count('#') - name[1:].count('b')
    return n + 12 * (int(name[-1]) + 1)


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def t_(sec):
    return np.arange(int(sec * SR)) / SR


def lp(x, f, order=2):
    return sosfilt(butter(order, min(f, SR * .45), 'low', fs=SR, output='sos'), x)


def hp(x, f, order=2):
    return sosfilt(butter(order, f, 'high', fs=SR, output='sos'), x)


def bp(x, a, b, order=2):
    return sosfilt(butter(order, [a, b], 'band', fs=SR, output='sos'), x)


def noise(n):
    return rng.standard_normal(n)


def env(n, a, r, hold=1.0):
    """Soft start, held level, soft end."""
    e = np.full(n, hold)
    a = min(int(a * SR), n // 2)
    r = min(int(r * SR), n - a)
    e[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    e[n - r:] *= np.cos(np.linspace(0, np.pi / 2, r)) ** 2
    return e


def bars(f, ratios, amps, decays, sec):
    """Struck wood or metal: a few ringing partials, the high ones gone first."""
    t = t_(sec)
    y = np.zeros_like(t)
    for r, a, d in zip(ratios, amps, decays):
        if f * r < SR * .42:
            y += a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / d)
    y[-400:] *= np.linspace(1, 0, 400)
    return y


def marimba(m, dur, v):
    f = hz(m)
    d = .62 * (220 / f) ** .55
    y = bars(f, [1, 3.94, 9.3], [1, .26 * v, .09 * v], [d, d * .28, d * .1], max(.5, d * 5))
    k = int(.012 * SR)
    y[:k] += bp(noise(k), 500, 2600) * np.linspace(1, 0, k) ** 2 * .5 * v
    return y


def kalimba(m, dur, v):
    f = hz(m)
    d = .75 * (330 / f) ** .5
    y = bars(f, [1, 2.0, 5.42, 8.9], [1, .12, .2 * v, .07 * v], [d, d * .6, d * .16, d * .07], max(.6, d * 4.5))
    k = int(.006 * SR)
    y[:k] += hp(noise(k), 1500) * np.linspace(1, 0, k) * .22 * v
    return y


def celesta(m, dur, v):
    f = hz(m)
    d = 1.0 * (523 / f) ** .5
    return bars(f, [1, 2, 4.02, 6.8], [1, .28, .2 * v, .05 * v], [d, d * .6, d * .28, d * .1], max(.8, d * 4))


def glock(m, dur, v):
    f = hz(m)
    return bars(f, [1, 2.76, 5.4], [1, .3 * v, .12 * v], [1.1, .4, .15], 3.2)


def vibes(m, dur, v):
    f = hz(m)
    sec = max(1.2, dur + 1.2)
    y = bars(f, [1, 4.0, 10], [1, .16 * v, .03 * v], [1.5, .35, .06], sec)
    t = t_(sec)[:len(y)]
    return y * (1 - .22 * (1 + np.sin(2 * np.pi * 4.6 * t)) / 2)


def steelpan(m, dur, v):
    f = hz(m)
    sec = max(.9, dur + .7)
    t = t_(sec)
    wob = 1 + .004 * np.exp(-t / .05)
    y = np.zeros_like(t)
    for r, a, d, sw in [(1, 1, .7, .004), (2.003, .55, .45, .02), (3.01, .24, .25, .03), (4.02, .1, .14, .01), (5.9, .05 * v, .06, .002)]:
        if f * r < SR * .42:
            y += a * np.sin(2 * np.pi * f * r * np.cumsum(wob) / SR) * np.exp(-t / d) * (1 - np.exp(-t / sw))
    return y * env(len(t), .001, .1)


def epiano(m, dur, v):
    f = hz(m)
    sec = dur + .5
    t = t_(sec)
    mod = (.9 * v) * np.exp(-t / .5) * np.sin(2 * np.pi * f * t) + .25 * v * np.exp(-t / .08) * np.sin(2 * np.pi * 13.9 * f * t) * (f < 800)
    return np.sin(2 * np.pi * f * t + mod) * np.exp(-t / 1.6) * env(len(t), .003, .45)


def string_(f, sec, bright, damp, pick=.16):
    """Plucked string: a burst of noise going round a loop that dulls it a little each time."""
    n = int(sec * SR)
    period = SR / f - .5
    N = int(period)
    frac = period - N
    b = lp(noise(N), bright, 1)
    c = max(1, int(N * pick))
    b = b - np.roll(b, c)
    b /= np.abs(b).max() + 1e-9
    x = np.zeros(n)
    x[:N] = b
    g = 10 ** (-3 * (1 / f) / damp)
    # Loop filter: half a sample of averaging, plus the fraction of a sample that keeps it in tune
    a = np.zeros(N + 3)
    a[0] = 1
    h = np.convolve([.5, .5], [1 - frac, frac]) * g
    a[N:N + 3] = -h
    return lfilter([1], a, x)


def guitar(m, dur, v):
    f = hz(m)
    sec = min(dur + .35, 4)
    y = string_(f, sec, 1700 + 2600 * v, 3.0 * (196 / f) ** .35)
    body = y + .5 * bp(y, 90, 130) + .35 * bp(y, 190, 260)
    return lp(body, 5200) * env(len(y), .0008, min(.3, sec * .4))


def pizz(m, dur, v):
    f = hz(m)
    y = string_(f, .55, 1500 + 1200 * v, .55 * (196 / f) ** .3, .3)
    return (y + .6 * bp(y, 240, 420)) * env(len(y), .001, .2)


def bass(m, dur, v):
    f = hz(m)
    sec = dur + .12
    t = t_(sec)
    y = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / d) for r, a, d in
            [(1, 1, 1.0), (2, .62, .7), (3, .36, .4), (4, .16, .25), (5, .08, .15)])
    k = min(len(t), int(.02 * SR))
    y[:k] += lp(noise(k), 900) * np.linspace(1, 0, k) ** 2 * .5 * v
    return y * env(len(t), .005, .1)


def blown(f, sec, harm, vib, depth, breath, a, r, v):
    t = t_(sec)
    grow = np.clip((t - .18) / .35, 0, 1)
    ph = 2 * np.pi * np.cumsum(f * (1 + depth * grow * np.sin(2 * np.pi * vib * t + rng.uniform(0, 6))
                                    - .012 * np.exp(-t / .025))) / SR
    y = np.zeros_like(t)
    for i, h in enumerate(harm, 1):
        if h and f * i < SR * .4:
            y += h * np.sin(i * ph + i) * (1 - np.exp(-t / (.012 + .006 * i)))
    air = bp(noise(len(t)), f * .9, min(f * 3.2, 15000)) * breath * (.6 + 1.4 * np.exp(-t / .05))
    return (y * (1 - .12 * grow * np.sin(2 * np.pi * vib * t)) + air) * env(len(t), a, r)


def flute(m, dur, v):
    return blown(hz(m), dur + .09, [1, .42 * v, .16 * v, .05], 5.1, .006, .05, .045, .1, v)


def clarinet(m, dur, v):
    return blown(hz(m), dur + .06, [1, .05, .52, .07, .28 * v, .06, .13 * v, .03, .05 * v], 4.6, .0025, .012, .03, .07, v) * .72


def bassoon(m, dur, v):
    f = hz(m)
    h = [.55, .9, 1, .62, .35 * v, .2 * v, .14 * v, .08, .05, .03]
    return blown(f, dur + .05, h, 4.9, .004, .01, .025, .07, v) * .5


def horn(m, dur, v):
    h = [1, .7, .45 * v, .24 * v, .12 * v, .05 * v]
    return blown(hz(m), dur + .12, h, 4.7, .003, .008, .06, .14, v) * .62


def _saws(f, sec, voices, spread):
    t = t_(sec)
    y = np.zeros((2, len(t)))
    for i in range(voices):
        d = 2 ** ((i - (voices - 1) / 2) * spread / 1200)
        p = f * d * (t + .0009 * np.sin(2 * np.pi * (.25 + .09 * i) * t + i * 1.7)) + rng.uniform()
        y[i % 2] += 2 * (p % 1) - 1
    return y / voices


def strings(m, dur, v):
    f = hz(m)
    y = _saws(f, dur + .5, 6, 7)
    y = lp(y, 900 + 1500 * v + f, 2)
    return hp(y, 110) * env(y.shape[1], .22, .48) * 1.25


def choir(m, dur, v):
    """People humming an 'ooh': two throat resonances over a soft buzz."""
    f = hz(m)
    y = _saws(f, dur + .5, 6, 11)
    y = bp(y, 250, 480) * 1.5 + bp(y, 700, 950) * .5 + lp(y, f * 1.5) * .6
    return y * env(y.shape[1], .16, .42) * 1.5


TUNED = {k: globals()[k] for k in
         'marimba kalimba celesta glock vibes steelpan epiano guitar pizz bass flute clarinet bassoon horn strings choir'.split()}


# ---- drums and shakers ----
def skin(f0, f1, drop, decay, sec, slap, v, tone=.25):
    t = t_(sec)
    f = f1 + (f0 - f1) * np.exp(-t / drop)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) * np.exp(-t / decay) + tone * np.sin(1.6 * ph) * np.exp(-t / (decay * .4))
    y += slap * bp(noise(len(t)), 900, 5200) * np.exp(-t / .012)
    return y * env(len(t), .0006, .03)


def grain(lo, hi, a, d, sec):
    t = t_(sec)
    return bp(noise(len(t)), lo, hi) * (1 - np.exp(-t / a)) * np.exp(-t / d)


def block(f, d=.035):
    return bars(f, [1, 1.52, 2.7], [1, .5, .2], [d, d * .6, d * .3], .25)


def jingle(sec, d, v):
    t = t_(sec)
    y = hp(noise(len(t)), 6000) * .5
    for f in (5200, 6900, 8300, 9700, 11100):
        y += .22 * np.sin(2 * np.pi * f * t + f)
    return y * np.exp(-t / d)


DRUMS = {
    'conga_hi': lambda v: skin(345, 312, .02, .15, .5, .18 * v, v),
    'conga_lo': lambda v: skin(232, 205, .025, .22, .7, .12 * v, v),
    'slap': lambda v: skin(420, 360, .01, .05, .25, .75 * v, v),
    'djembe': lambda v: skin(150, 82, .03, .26, .8, .1 * v, v, .15),
    'djembe_hi': lambda v: skin(400, 330, .012, .09, .35, .4 * v, v),
    'tom': lambda v: skin(140, 92, .04, .36, 1.1, .08 * v, v, .3),
    'kick': lambda v: skin(125, 58, .03, .16, .5, .05, v, .2),
    'shaker': lambda v: grain(4200, 11000, .012, .03, .14) * .8,
    'shaker_long': lambda v: grain(3800, 10000, .03, .06, .25) * .8,
    'brush': lambda v: grain(1400, 7800, .006, .07, .3) * .7,
    'brush_long': lambda v: grain(2000, 8500, .07, .13, .6) * .5,
    'hat': lambda v: grain(7000, 14000, .001, .03, .12) * .7,
    'ride': lambda v: jingle(.7, .16, v) * .35,
    'tamb': lambda v: jingle(.3, .055, v) * .6,
    'triangle': lambda v: bars(4100, [1, 1.41, 2.1], [1, .6, .4], [.7, .5, .3], 2) * .5,
    'block_hi': lambda v: block(1180),
    'block_lo': lambda v: block(790),
    'clave': lambda v: block(2250, .045),
    'bell': lambda v: bars(845, [1, 1.504, 2.9, 4.1], [1, .75, .3, .2], [.11, .09, .05, .03], .6),
    'sleigh': lambda v: jingle(.35, .08, v) * .5,
    'swell': lambda v: hp(noise(int(2.4 * SR)), 3000) * np.linspace(0, 1, int(2.4 * SR)) ** 3 * np.r_[np.ones(int(2.2 * SR)), np.linspace(1, 0, int(2.4 * SR) - int(2.2 * SR))] * .3,
}


@lru_cache(maxsize=None)
def rain():
    """Rainstick: many tiny clicks sliding past."""
    n = int(3.2 * SR)
    y = np.zeros(n)
    shape = np.sin(np.linspace(0, np.pi, 420)) ** .7
    for i, a in enumerate(shape):
        at = int((i + rng.uniform()) / 420 * (n - 3000))
        y[at:at + 1400] += bars(rng.uniform(1700, 5200), [1], [a * rng.uniform(.2, 1)], [.006], 1400 / SR)[:1400]
    return y * .5


@lru_cache(maxsize=None)
def bubbles():
    n = int(2 * SR)
    y = np.zeros(n)
    for _ in range(9):
        at, f = rng.integers(0, n - 7000), rng.uniform(420, 1100)
        t = t_(6000 / SR)
        y[at:at + 6000] += np.sin(2 * np.pi * (f * t + f * 3.2 * t * t)) * np.exp(-t / .035) * rng.uniform(.3, 1)
    return y * .5


DRUMS['rain'] = lambda v: rain()
DRUMS['bubbles'] = lambda v: bubbles()


def room(sec=1.7, dark=4200):
    """A made-up hall: fading noise, different in each ear."""
    n = int(sec * SR)
    t = np.arange(n) / SR
    ir = rng.standard_normal((2, n)) * np.exp(-t * 6.9 / sec)
    ir = hp(lp(ir, dark), 180)
    ir[:, :int(.012 * SR)] = 0
    return ir / np.sqrt((ir ** 2).sum(axis=1, keepdims=True))


def reverb(x, sec, dark):
    ir = room(sec, dark)
    return np.stack([fftconvolve(x[c], ir[c])[:x.shape[1]] for c in (0, 1)])
