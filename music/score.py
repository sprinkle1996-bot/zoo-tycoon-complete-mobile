"""The soundtrack: eight original pieces. Most of them hide the same little tune,
down a third, back, up to the top and a step beyond, first heard in 'Front Gates'."""
from player import Song

# ---------------------------------------------------------------- 1. Main theme
THEME = 'D5/.5 B4/.5 D5/.5 G5/1 E5/.5 D5/1 | E5/.5 D5/.5 C5/.5 E5/1.5 r/1 | D5/.5 B4/.5 D5/.5 G5/1 A5/.5 B5/1 | A5/1.5 F#5/.5 D5/1 r/1 |' \
        'G5/.5 F#5/.5 G5/.5 B5/1 G5/.5 E5/1 | G5/.5 E5/.5 G5/.5 C6/1 B5/.5 G5/1 | A5/.5 B5/.5 A5/.5 G5/.5 F#5/.5 E5/.5 F#5/.5 D5/.5 | G5/1.5 D5/.5 G5/1 r/1'
THEME_CH = 'G | C | G | D | Em | C | Am7 D7 | G'
MID = 'E5/2 G5/1 E5/1 | Eb5/2 G5/1 Eb5/1 | D5/1.5 E5/.5 D5/1 B4/1 | G#4/1 B4/1 D5/1 E5/1 | C5/1.5 D5/.5 E5/1 A5/1 | G5/.5 F#5/1 E5/.5 D5/1 C5/1 | B4/1 D5/1 G5/2 | A5/1 F#5/.5 D5/.5 r/2'
MID_CH = 'C | Cm | G | E7 | Am | D7 | G | D7'


def front_gates():
    s = Song(116, room=(1.5, 4800), seed=11)
    up = [(.5, 'top', 1), (1, 'top', .6), (1.5, 'top', .9), (2.5, 'top', 1), (3, 'top', .6), (3.5, 'top', .9)]
    lo = [(0, 'r', 1.4), (1.5, '5', .5), (2, 'r', .9), (3, '5', .5), (3.5, 'up', .5)]

    def groove(bar, n, full=True):
        s.beat(bar, n, 'shaker', 'XoxoXoxoXoxoXoxo', .2, .35)
        s.beat(bar, n, 'conga_lo', '......x...x..... ', .36, -.25)
        s.beat(bar, n, 'conga_hi', 'x..x..........xo', .32, -.3)
        if full:
            s.beat(bar, n, 'kick', 'x.......x.......', .5, 0, .2)
            s.beat(bar, n, 'clave', 'x..x..x...x.x...', .12, .45)
            s.beat(bar, n, 'tamb', '....x.......x...', .22, .2)

    p = s.chords(0, 'G | C | G | D7')
    s.pattern(p, 'guitar', up, 64, .36, -.35)
    s.melody(0, 'marimba', 'G4/.5 D4/.5 G4/.5 B4/1 G4/.5 B4/1 | C5/.5 G4/.5 C5/.5 E5/1 C5/.5 G4/1 | G4/.5 D4/.5 G4/.5 B4/1 G4/.5 B4/1 | A4/.5 F#4/.5 A4/.5 C5/.5 D5/.5 E5/.5 F#5/1', .5, .2, lead=False)
    groove(0, 4, False)
    s.low(p[2:], lo)
    for bar, lead2 in ((4, False), (12, True), (28, True)):
        p = s.chords(bar, THEME_CH)
        groove(bar, 8)
        s.low(p, lo)
        s.pattern(p, 'guitar', up, 64, .34, -.35)
        s.melody(bar, 'marimba', THEME, .78, .1)
        if lead2:
            s.melody(bar, 'flute', THEME, .27, -.1, 1.3, lead=False)
            s.melody(bar, 'strings', 'B4/4 | C5/4 | B4/2 D5/2 | D5/2 C5/2 | B4/4 | E5/4 | C5/2 C5/2 | B4/4', .2, .3, 1.3, lead=False)
    p = s.chords(20, MID_CH)
    groove(20, 7)
    s.low(p, [(0, 'r', 1.9), (2, '5', 1), (3, '3', .9)])
    s.pattern(p, 'guitar', up, 64, .34, -.35)
    s.pads(p, 'strings', 60, .13)
    s.melody(20, 'flute', MID, .45, -.1, 1.3)
    s.melody(20, 'marimba', 'r/3 G4/.5 C5/.5 | r/3 G4/.5 C5/.5 | r/3 D5/.5 B4/.5 | r/3 B4/.5 G#4/.5 | r/3 C5/.5 E5/.5 | r/3 A4/.5 C5/.5 | r/3 B4/.5 D5/.5 | r/2 D4/.5 F#4/.5 A4/.5 C5/.5', .5, .25, lead=False)
    for i, d in enumerate(('conga_hi', 'conga_hi', 'conga_lo', 'conga_hi', 'conga_lo', 'conga_lo', 'slap', 'slap')):
        s.hit(27, 2 + i * .25, d, .3 + .03 * i, -.2)
    p = s.chords(36, 'C | D | G C | G')
    groove(36, 3)
    s.low(p[:4], [(0, 'r', 1.4), (1.5, '5', .5)])
    s.pattern(p[:4], 'guitar', up, 64, .34, -.35)
    s.melody(36, 'marimba', 'E5/.5 D5/.5 E5/.5 G5/1 E5/.5 C5/1 | D5/.5 C5/.5 D5/.5 F#5/1 A5/.5 C6/1 | B5/.5 G5/.5 D5/.5 B4/.5 C5/.5 E5/.5 G5/.5 A5/.5 | G5/4', .78, .1)
    s.melody(36, 'flute', 'r/4 | r/4 | B5/.5 G5/.5 D5/.5 B4/.5 C5/.5 E5/.5 G5/.5 A5/.5 | G5/3 r/1', .32, -.1, 1.3, lead=False)
    for m in (43, 55, 59, 62, 67):
        s.note(39 * 4, 'guitar', m, 4, .42, -.2)
    s.hit(39, 0, 'kick', .5)
    s.hit(39, 0, 'triangle', .1, .4)
    return s


# ---------------------------------------------------------------- 2. Keeper's round
def morning_rounds():
    s = Song(104, swing=.85, room=(1.2, 4200), wet=.16, seed=12)
    tune = 'C5/1 A4/.5 C5/.5 F5/1 D5/1 | C5/.5 A4/.5 F4/1 A4/2 | Bb4/1 G4/.5 Bb4/.5 D5/1 C5/1 | Bb4/.5 G4/.5 E4/1 G4/2 | C5/1 A4/.5 C5/.5 F5/1 G5/1 | A5/1.5 G5/.5 F5/1 Eb5/1 | D5/1 F5/1 D5/1 F5/1 |'
    ch = 'F | Dm7 | Gm7 | C7 | F | F7 | Bb Bdim |'
    mid = 'D5/1 D5/.5 Eb5/.5 F5/2 | F5/.5 D5/.5 Bb4/1 r/2 | C5/1 C5/.5 D5/.5 F5/2 | F5/.5 C5/.5 A4/1 r/2 | B4/1 B4/.5 C5/.5 D5/2 | G5/1 F5/1 D5/1 B4/1 | C5/1.5 D5/.5 E5/1 G5/1 | Bb5/1 G5/1 E5/1 r/1'
    walk = [(0, 'r', 1), (1, '3', 1), (2, '5', 1), (3, 'up', 1)]
    chop = [(1, 'all', .9), (3, 'all', .9), (3.5, 'top', .4)]

    def groove(bar, n):
        s.beat(bar, n, 'brush', '..x...x.', .3, .2)
        s.beat(bar, n, 'brush_long', 'x...x...', .22, .25)
        s.beat(bar, n, 'kick', 'x...o...', .34, 0, .2)
        s.beat(bar, n, 'hat', 'o.xo.ox.', .1, .35)

    def back(bar, names, two=False):
        p = s.chords(bar, names)
        s.low(p, [(0, 'r', 1.9), (2, '5', 1.9)] if two else walk)
        s.pattern(p, 'guitar', chop, 60, .33, -.35, length=.32)
        groove(bar, names.count('|') + 1)

    back(0, 'F | Dm7 | Gm7 | C7', True)
    s.melody(0, 'pizz', 'F4/.5 A4/.5 C5/.5 A4/.5 r/2 | F4/.5 A4/.5 D5/.5 A4/.5 r/2 | G4/.5 Bb4/.5 D5/.5 Bb4/.5 r/2 | G4/.5 Bb4/.5 C5/.5 E5/.5 r/2', .5, .3, lead=False)
    s.hit(1, 3, 'block_hi', .24, .4); s.hit(1, 3.5, 'block_lo', .24, .4)
    s.hit(3, 3, 'block_hi', .24, .4); s.hit(3, 3.5, 'block_lo', .24, .4)
    back(4, ch + 'F C7', True)
    s.melody(4, 'clarinet', tune + 'C5/1 A4/1 G4/1 C5/1', .5, .1)
    back(12, ch + 'F')
    s.melody(12, 'clarinet', tune + 'C5/1 A4/.5 G4/.5 F4/2', .5, .1)
    s.melody(12, 'pizz', 'r/2 F5/.5 C5/.5 A4/1 | r/2 C5/.5 D5/.5 F5/1 | r/2 G4/.5 Bb4/.5 D5/1 | r/2 C5/.5 Bb4/.5 G4/1 | r/2 C5/.5 D5/.5 C5/1 | r/2 A4/.5 C5/.5 Eb5/1 | r/2 D5/1 D5/1 | r/2 A4/.5 C5/.5 F5/1', .36, .4, lead=False)
    back(20, 'Bb | Bb | F | F | G7 | G7 | C7 | C7')
    s.melody(20, 'clarinet', mid, .48, .1)
    s.melody(20, 'glock', 'r/4 | r/2 Bb5/.5 D6/.5 F6/1 | r/4 | r/2 A5/.5 C6/.5 F6/1 | r/4 | r/4 | r/4 | r/2 r/1 G6/.5 E6/.5', .16, .35, 1.4, lead=False)
    s.melody(20, 'marimba', 'r/4 | r/2 Bb4/.5 D5/.5 F5/1 | r/4 | r/2 A4/.5 C5/.5 F5/1 | r/4 | r/4 | r/4 | r/3 G4/.5 E4/.5', .5, .35, lead=False)
    back(28, ch + 'F')
    s.melody(28, 'clarinet', tune + 'C5/1 A4/.5 G4/.5 F4/2', .5, .1)
    s.melody(28, 'flute', tune + 'C5/1 A4/.5 G4/.5 F4/2', .2, -.15, 1.2, shift=12, lead=False)
    s.chords(36, 'Gm7 | C7 | F')
    back(36, 'Gm7 | C7', True)
    s.melody(36, 'clarinet', 'Bb4/1 G4/.5 Bb4/.5 D5/1 F5/1 | E5/1 G5/.5 E5/.5 C5/2 | F5/.5 C5/.5 A4/.5 C5/.5 F4/2', .5, .1)
    for m in (41, 53, 57, 60, 65):
        s.note(38 * 4 + 2, 'guitar', m, 2.5, .4, -.2)
    s.hit(38, 3, 'block_hi', .24, .4); s.hit(38, 3.5, 'block_lo', .24, .4)
    return s


# ---------------------------------------------------------------- 3. Savanna (twelve quick beats to a bar)
def savanna_sun():
    s = Song(276, beats=12, room=(2.0, 3800), wet=.24, seed=13)
    a = 'A4/3 B4/1 D5/2 F#5/3 D5/3 | B4/6 D5/3 B4/3 | A4/3 B4/1 C#5/2 E5/3 C#5/3 | D5/3 B4/3 G4/3 A4/3 | F#5/3 E5/1 D5/2 A5/3 F#5/3 | F#5/2 E5/1 D5/6 B4/3 | G5/3 F#5/1 E5/2 D5/3 B4/3 | C#5/3 E5/3 A4/6'
    ach = 'D | G | A | G | D | Bm | G | A'
    b = 'D5/3 E5/1 F#5/2 B5/6 | A5/3 F#5/3 D5/6 | B4/3 D5/1 E5/2 G5/6 | F#5/3 E5/3 C#5/6 | D5/3 E5/1 F#5/2 B5/3 A5/3 | G5/3 F#5/1 G5/2 B5/6 | A5/3 G5/1 F#5/2 E5/3 C#5/3 | D5/9 r/3'
    bch = 'Bm | D | Em | A | Bm | G | A | D'
    low = [(0, 'r', 2.8), (3, 'r', .9), (5, '5', .9), (6, 'r', 2.5), (9, '5', .9), (11, 'up', .9)]

    def kal(p, v=.42):  # two thumb parts that fit in each other's gaps
        s.pattern(p, 'kalimba', [(0, 0, 1), (2, 2, .8), (4, 1, .8), (6, 3, 1), (8, 2, .8), (10, 1, .8)], 66, v, -.3, length=2)
        s.pattern(p, 'kalimba', [(1, 1, .7), (3, 2, .9), (5, 4, .7), (7, 2, .7), (9, 3, .9), (11, 2, .7)], 66, v * .85, .3, length=2)

    def drums(bar, n, full=True):
        s.beat(bar, n, 'djembe', 'X.....x..o..', .55, -.1)
        s.beat(bar, n, 'djembe_hi', '...x.o..x.xo', .34, -.2)
        s.beat(bar, n, 'shaker', 'XoxXoxXoxXox', .17, .4)
        if full:
            s.beat(bar, n, 'bell', 'x.x.xx.x.x.x', .13, .5)
            s.beat(bar, n, 'conga_lo', '..x..x...x..', .28, .25)

    p = s.chords(0, 'D | G | D | G')
    kal(p)
    drums(2, 2, False)
    s.low(p[2:], low)
    for bar, two in ((4, False), (12, True), (28, True)):
        p = s.chords(bar, ach)
        kal(p, .36)
        drums(bar, 8, two)
        s.low(p, low)
        s.melody(bar, 'flute', a, .46, 0, 1.3)
        if two:
            s.pads(p, 'choir', 60, .15)
    p = s.chords(20, bch)
    kal(p, .32)
    drums(20, 8)
    s.low(p, low)
    s.melody(20, 'choir', b, .34, .1, 1.4)
    s.melody(20, 'marimba', b, .42, -.15, lead=False)
    p = s.chords(36, 'G | A | D | D')
    kal(p[:3], .36)
    drums(36, 2)
    drums(38, 1, False)
    s.low(p[:3], low)
    s.melody(36, 'flute', 'B4/3 D5/1 E5/2 G5/6 | A5/3 G5/1 F#5/2 E5/3 C#5/3 | D5/12 | r/12', .46, 0, 1.3)
    s.pads(p, 'choir', 60, .15)
    for i, m in enumerate((50, 57, 62, 66, 69, 74)):
        s.note(39 * 12 + i * .5, 'kalimba', m, 6, .4, -.3 + .12 * i)
    s.hit(39, 0, 'djembe', .5)
    return s


# ---------------------------------------------------------------- 4. Rainforest (bossa)
def canopy_walk():
    s = Song(122, room=(1.9, 4000), wet=.24, seed=14)
    a = 'E5/1.5 D5/.5 C5/.5 A4/1 C5/.5 | D5/.5 E5/1 F#5/2.5 | G5/1.5 E5/.5 C5/.5 A4/1 C5/.5 | D5/1 C5/.5 A4/2.5 | A4/.5 C5/.5 E5/1 F5/.5 E5/1 C5/.5 | B4/.5 D5/.5 E5/1 G#5/2 | A5/1.5 G5/.5 E5/.5 C5/1.5 | B4/1 D5/.5 C5/.5 B4/2'
    ach = 'Am7 | D9 | Am7 | D9 | Fmaj7 | E7 | Am7 | E7'
    b = 'F5/1.5 E5/.5 D5/.5 A4/1.5 | B4/1 D5/.5 F5/2.5 | E5/1.5 D5/.5 C5/.5 G4/1.5 | A4/1 C5/.5 E5/2.5 | D5/1.5 C5/.5 B4/.5 F4/1.5 | G#4/1 B4/.5 D5/2.5 | C5/1 B4/.5 A4/2.5 | E4/.5 G#4/.5 B4/.5 D5/.5 E5/2'
    bch = 'Dm7 | G7 | Cmaj7 | Fmaj7 | Bm7b5 | E7 | Am7 | E7'
    low = [(0, 'r', 1.4), (1.5, '5', .5), (2, '5', 1.4), (3.5, 'up', .5)]
    gtr = [(0, 'all', .9), (1, 'top', .8), (1.5, 'top', .6), (2.5, 'top', .9), (3.5, 'top', .7)]

    def groove(bar, n, full=True):
        s.beat(bar, n, 'shaker', 'XoxoXoxoXoxoXoxo', .16, .4)
        s.beat(bar, n, 'clave', 'x..x..x...x..x..', .11, -.45)
        if full:
            s.beat(bar, n, 'kick', 'x.....xox.....xo', .32, 0, .2)
            s.beat(bar, n, 'conga_hi', '....x.......x.x.', .24, -.25)
            s.beat(bar, n, 'conga_lo', '..............ox', .28, -.25)

    def back(bar, names, full=True):
        p = s.chords(bar, names)
        s.low(p, low)
        s.pattern(p, 'guitar', gtr, 60, .34, -.3, length=.8)
        groove(bar, names.count('|') + 1, full)
        return p

    s.hit(0, 0, 'rain', .3, -.5, 1.5)
    back(0, 'Am7 | D9 | Am7 | E7', False)
    s.melody(0, 'marimba', 'r/2 A3/.5 C4/.5 E4/.5 G4/.5 | F#4/.5 D4/.5 A3/1 r/2 | r/2 A3/.5 C4/.5 E4/.5 A4/.5 | G#4/.5 E4/.5 B3/1 r/2', .5, .3, lead=False)
    for bar, more in ((4, False), (12, True), (28, True)):
        p = back(bar, ach)
        s.melody(bar, 'flute', a, .45, .05, 1.4)
        if more:
            s.melody(bar, 'marimba', 'r/2.5 E4/.5 A4/.5 C5/.5 | r/3 A4/.5 F#4/.5 | r/2.5 E4/.5 A4/.5 C5/.5 | r/2 F#4/.5 A4/.5 C5/.5 E5/.5 | r/3 A4/.5 C5/.5 | r/2 E5/.5 D5/.5 B4/.5 G#4/.5 | r/2.5 C5/.5 E5/.5 G5/.5 | r/2 E4/.5 G#4/.5 B4/.5 D5/.5', .42, .35, lead=False)
            s.pads(p, 'strings', 62, .09)
    s.hit(20, 0, 'rain', .28, .5, 1.5)
    p = back(20, bch)
    s.melody(20, 'vibes', b, .46, .1, 1.2)
    s.pads(p, 'strings', 60, .1)
    s.hit(36, 0, 'rain', .3, -.4, 1.5)
    p = back(36, 'Dm7 | E7 | Am7', False)
    s.melody(36, 'flute', 'F5/1.5 E5/.5 D5/1 A4/1 | G#4/.5 B4/.5 D5/1 E5/2 | A5/4', .43, .05, 1.4)
    s.melody(38, 'marimba', 'A3/.5 C4/.5 E4/.5 G4/.5 A4/.5 C5/.5 E5/.5 G5/.5', .45, .3, lead=False)
    for m in (45, 57, 60, 64, 71):
        s.note(39 * 4, 'guitar', m, 4, .36, -.2)
    s.note(39 * 4, 'vibes', 76, 3, .3, .2)
    return s


# ---------------------------------------------------------------- 5. Aquarium
def glass_and_tide():
    s = Song(78, room=(2.8, 3600), wet=.34, seed=15)
    a = 'A4/1.5 C5/.5 G5/2 | E5/1.5 G5/.5 C5/2 | D5/1.5 F5/.5 C6/2 | Bb5/1 G5/1 F5/1 D5/1 | C5/1.5 E5/.5 A5/2 | F5/1.5 E5/.5 D5/1 A4/1 | Bb4/1 D5/1 F5/1 A5/1 | G5/3 E5/1'
    ach = 'Fmaj9 | Am7 | Bbmaj9 | Csus | Fmaj9 | Dm9 | Gm9 | C7'
    b = 'F5/3 Ab5/1 | G5/3 Bb5/1 | A5/2 C6/1 A5/1 | F5/3 r/1 | C6/2 Ab5/1 F5/1 | Bb5/2 G5/1 Eb5/1 | F5/2 G5/2 | E5/3 r/1'
    bch = 'Dbmaj7 | Ebadd9 | F | F | Dbmaj7 | Ebadd9 | Csus | C7'
    rip = [(i * .5, n, v) for i, (n, v) in enumerate(((0, 1), (1, .7), (2, .8), (3, .7), (4, .9), (3, .6), (2, .7), (1, .6)))]
    low = [(0, 'r', 2.4), (2.5, '5', .5), (3, 'r', 1)]

    def back(bar, names, drums=True):
        p = s.chords(bar, names)
        s.pattern(p, 'epiano', rip, 62, .22, -.25, 1.2, length=1.4)
        s.pads(p, 'strings', 60, .11, 0, 1.4)
        s.low(p, low, v=.5)
        if drums:
            n = names.count('|') + 1
            s.beat(bar, n, 'shaker_long', '..x...x...x...x.', .11, .35)
            s.beat(bar, n, 'kick', 'x.........x.....', .26, 0, .3)
            s.beat(bar, n, 'conga_hi', '......x.......o.', .14, -.35, 1.2)
        return p

    s.hit(0, 0, 'bubbles', .12, -.4, 1.5)
    back(0, 'Fmaj9 | Bbmaj9 | Fmaj9 | Csus', False)
    s.melody(0, 'glock', 'r/2 C6/.5 E6/.5 G6/1 | r/4 | r/2 C6/.5 E6/.5 A6/1 | r/4', .1, .4, 1.8, lead=False)
    back(4, ach)
    s.melody(4, 'steelpan', a, .42, .1, 1.3)
    s.hit(11, 2, 'bubbles', .1, .5, 1.5)
    back(12, bch)
    s.melody(12, 'flute', b, .36, -.05, 1.6)
    s.melody(12, 'vibes', 'r/3 Ab4/.5 C5/.5 | r/3 Bb4/.5 Eb5/.5 | r/2 A4/.5 C5/.5 F5/1 | r/1 A4/.5 C5/.5 F5/.5 C5/.5 A4/1 | r/3 Ab4/.5 C5/.5 | r/3 G4/.5 Bb4/.5 | r/4 | r/2 G4/.5 Bb4/.5 C5/1', .28, .35, 1.4, lead=False)
    s.hit(19, 1, 'bubbles', .1, -.5, 1.5)
    back(20, ach)
    s.melody(20, 'steelpan', a, .42, .1, 1.3)
    s.melody(20, 'choir', 'E4/4 | G4/4 | F4/4 | F4/2 D4/2 | E4/4 | F4/4 | F4/4 | E4/4', .15, -.2, 1.6, lead=False)
    back(28, 'Bbmaj9 | Csus', False)
    s.melody(28, 'steelpan', 'D5/1.5 F5/.5 A5/2 | G5/2 F5/1 D5/1', .38, .1, 1.3)
    for i, m in enumerate((41, 53, 57, 60, 64, 67, 72)):
        s.note(120 + i * .25, 'epiano', m, 5, .24, -.3 + .1 * i, 1.4)
    s.note(122, 'glock', 88, 2, .09, .4, 1.8)
    s.hit(30, 0, 'bubbles', .1, .2, 1.5)
    return s


# ---------------------------------------------------------------- 6. Polar (a quick waltz)
def snow_paws():
    s = Song(136, beats=3, room=(2.2, 5200), wet=.27, seed=16)
    a = 'B4/1 G4/.5 B4/.5 E5/1 | D5/1 B4/2 | C5/1 G4/.5 C5/.5 E5/1 | G5/1 E5/2 | D5/1 B4/.5 D5/.5 G5/1 | F#5/1.5 E5/.5 D5/1 | E5/1 G5/1 B5/1 | A5/.5 F#5/.5 D#5/2 |' \
        'B5/1 G5/.5 B5/.5 E6/1 | D6/1 B5/2 | C6/1 A5/.5 C6/.5 E6/1 | C6/1 A5/2 | G5/1 A5/.5 G5/.5 E5/1 | F#5/1 A5/1 D#5/1 | E5/3 | r/3'
    ach = 'Em | Em7 | C | C | G | D | Em | B7 | Em | Em7 | Am | Am | C | B7 | Em | Em'
    b = 'D5/2 G5/1 | F#5/2 A5/1 | G5/2 B5/1 | F#5/3 | E5/2 G5/1 | D5/2 B4/1 | C5/1 E5/1 A5/1 | F#5/3'
    bch = 'G | D | Em | Bm | C | G | Am | D7'
    oom = [(1, 'top', .9), (2, 'top', .7)]

    def back(bar, names, full=True):
        p = s.chords(bar, names)
        n = names.count('|') + 1
        s.low(p, [(0, 'r', .9)], v=.55)
        s.pattern(p, 'pizz', oom, 62, .34, -.3, length=.4)
        if full:
            s.beat(bar, n, 'sleigh', 'x.oxo.', .1, .4)
            s.beat(bar, n, 'brush', '..x.o.', .14, .2)
        return p

    back(0, 'Em | C | Am | B7', False)
    s.hit(0, 0, 'triangle', .12, .4)
    s.melody(0, 'pizz', 'E4/.5 G4/.5 B4/1 r/1 | E4/.5 G4/.5 C5/1 r/1 | E4/.5 A4/.5 C5/1 r/1 | D#4/.5 F#4/.5 B4/1 r/1', .4, .2, lead=False)
    back(4, ach)
    s.melody(4, 'celesta', a, .5, .1, 1.2)
    p = back(20, bch + ' | ' + bch.replace('Am | D7', 'Am | B7'))
    s.melody(20, 'clarinet', b, .44, -.05, 1.2)
    s.melody(28, 'clarinet', b.replace('| F#5/3', '| F#5/3', 1).rsplit('|', 1)[0] + '| D#5/3', .44, -.05, 1.2)
    s.melody(28, 'celesta', 'r/1 B5/.5 D6/.5 B5/1 | r/1 A5/.5 D6/.5 A5/1 | r/1 B5/.5 E6/.5 B5/1 | r/1 F#5/.5 B5/.5 D6/1 | r/1 G5/.5 C6/.5 E6/1 | r/1 G5/.5 B5/.5 D6/1 | r/1 A5/.5 C6/.5 E6/1 | r/1 D#6/1 B5/1', .26, .35, 1.3, lead=False)
    s.pads(p, 'strings', 62, .11)
    p = back(36, ach)
    s.melody(36, 'celesta', a, .5, .1, 1.2)
    s.melody(36, 'flute', a, .2, -.1, 1.4, lead=False)
    s.pads(p, 'strings', 60, .09)
    back(52, bch)
    s.melody(52, 'flute', b, .4, -.05, 1.4)
    s.melody(52, 'clarinet', 'B4/2 B4/1 | A4/2 D5/1 | B4/2 E5/1 | D5/3 | C5/2 E5/1 | B4/2 G4/1 | A4/1 C5/1 E5/1 | C5/3', .28, .2, 1.2, lead=False)
    back(60, 'C | D | G | C | Am | B7', False)
    s.melody(60, 'celesta', 'E5/1 G5/.5 E5/.5 C5/1 | F#5/1 A5/.5 F#5/.5 D5/1 | G5/1 B5/.5 G5/.5 D5/1 | E5/1 G5/1 C6/1 | C6/1 A5/1 E5/1 | D#5/1 F#5/1 B5/1 | E6/3', .46, .1, 1.3)
    for i, m in enumerate((40, 52, 55, 59, 64, 71)):
        s.note(66 * 3 + i * .12, 'pizz', m, 2, .4, -.3 + .1 * i)
    s.note(66 * 3, 'glock', 88, 2, .14, .3, 1.6)
    s.chords(66, 'Em')
    return s


# ---------------------------------------------------------------- 7. Dinosaurs
def old_bones():
    s = Song(98, room=(2.1, 3400), wet=.24, seed=17)
    a = 'A3/.5 F3/.5 A3/.5 D4/1 Bb3/.5 A3/1 | A3/.5 G3/.5 F3/1 D3/2 | Bb3/.5 G3/.5 Bb3/.5 D4/1 C4/.5 Bb3/1 | A3/.5 G3/.5 E3/1 C#3/2 | D3/.5 E3/.5 F3/.5 A3/1 D4/.5 A3/1 | Bb3/.5 A3/.5 Bb3/.5 D4/1 F4/.5 D4/1 | Bb3/1 G3/1 A3/.5 G3/.5 E3/1 | D3/2 r/2'
    ach = 'Dm | Dm | Gm | A7 | Dm | Bb | Gm A7 | Dm'
    b = 'C4/1.5 A3/.5 C4/1 F4/1 | E4/1.5 D4/.5 C4/1 G3/1 | A3/1.5 F3/.5 A3/1 D4/1 | C#4/2 E4/2 | F4/1.5 C4/.5 F4/1 A4/1 | G4/1.5 E4/.5 C4/2 | D4/1 F4/1 Bb4/1 F4/1 | E4/1 G4/1 C#4/1 r/1'
    bch = 'F | C | Dm | A | F | C | Bb | A7'
    stomp = [(0, 'r', .8), (1, '5', .6), (2, 'r', .8), (3, '5', .6)]

    def drums(bar, n, full=True):
        s.beat(bar, n, 'tom', 'X...o...x...o.o.', .5, -.1, .9)
        s.beat(bar, n, 'block_lo', '..x...x...x...x.', .15, .4)
        s.beat(bar, n, 'block_hi', '......x.......x.', .13, .45)
        if full:
            s.beat(bar, n, 'djembe_hi', '....x..o....x...', .26, -.3)
            s.beat(bar, n, 'shaker', '..x...x...x...x.', .16, .3)

    def back(bar, names, full=True):
        p = s.chords(bar, names)
        s.low(p, stomp, v=.62)
        s.pattern(p, 'pizz', [(.5, 'top', .9), (1.5, 'top', .8), (2.5, 'top', .9), (3.5, 'top', .8)], 62, .32, -.3, length=.4)
        drums(bar, names.count('|') + 1, full)
        return p

    back(0, 'Dm | Dm | Gm | A7', False)
    s.melody(0, 'marimba', 'D3/.5 r/.5 F3/.5 r/.5 A3/.5 r/.5 F3/.5 r/.5 | D3/.5 r/.5 F3/.5 r/.5 A3/.5 D4/.5 A3/1 | G3/.5 r/.5 Bb3/.5 r/.5 D4/.5 r/.5 Bb3/.5 r/.5 | A3/.5 G3/.5 E3/.5 C#3/.5 A3/1 r/1', .6, .25, lead=False)
    for bar, more in ((4, False), (12, True), (28, True)):
        back(bar, ach, more)
        s.melody(bar, 'bassoon', a, .58, .05)
        if more:
            s.melody(bar, 'marimba', a, .36, .3, shift=12, lead=False)
            s.melody(bar, 'flute', 'r/4 | r/2 A5/.5 F5/.5 D5/1 | r/4 | r/2 E5/.5 G5/.5 A5/1 | r/4 | r/4 | r/4 | r/2 D5/.5 F5/.5 A5/1', .27, -.3, 1.3, lead=False)
    p = back(20, bch)
    s.melody(20, 'horn', b, .55, -.05, 1.3)
    s.pads(p, 'strings', 62, .14)
    s.pads(p, 'choir', 58, .1)
    s.hit(27, 0, 'swell', .2, 0, 1)
    back(36, 'Gm | A7', True)
    s.melody(36, 'bassoon', 'Bb3/.5 G3/.5 Bb3/.5 D4/1 C4/.5 Bb3/1 | A3/.5 G3/.5 E3/.5 C#3/.5 E3/.5 G3/.5 A3/1 | D3/1 r/1 D3/1 r/1', .6, .05)
    s.chords(38, 'Dm')
    for at, v in ((0, .5), (2, .62)):
        s.hit(38, at, 'tom', v)
        for m in (38, 50, 57, 62, 65):
            s.note(38 * 4 + at, 'pizz', m, 1, .42, -.1)
    return s


# ---------------------------------------------------------------- 8. Evening: the theme again, half asleep
def closing_time():
    s = Song(84, room=(2.3, 3800), wet=.27, seed=18)
    a = 'D5/1 B4/1 D5/1 G5/1 | F#5/1.5 E5/.5 D5/2 | E5/1 B4/1 E5/1 G5/1 | G5/1.5 F#5/.5 E5/2 | D5/1 B4/1 D5/1 B5/1 | A5/1.5 G5/.5 E5/2 | C5/1 E5/1 G5/1 E5/1 | F#5/1 E5/1 D5/2'
    ach = 'G | D/F# | Em | Cmaj7 | G/B | C | Am7 | D7'
    pick = [(0, 0, 1), (.5, 1, .7), (1, 2, .8), (1.5, 3, .7), (2, 1, .9), (2.5, 2, .7), (3, 3, .8), (3.5, 2, .6)]

    def back(bar, names, v=.34):
        p = s.chords(bar, names)
        s.pattern(p, 'guitar', pick, 57, v, -.25, length=2)
        s.low(p, [(0, 'r', 2.9), (3, '5', .9)], v=.42)
        return p

    back(0, 'G | Cmaj7 | G | D7')
    back(4, ach)
    s.melody(4, 'flute', a, .36, .05, 1.5)
    p = back(12, MID_CH.replace('G | D7', 'G | D7'))
    s.melody(12, 'clarinet', MID.rsplit('|', 1)[0] + '| A4/1 C5/1 D5/2', .4, .1, 1.3)
    s.pads(p, 'strings', 60, .12)
    s.beat(12, 8, 'shaker_long', '....x.......x...', .08, .35)
    p = back(20, ach)
    s.melody(20, 'flute', a, .36, .05, 1.5)
    s.melody(20, 'celesta', 'r/3 B5/.5 D6/.5 | r/4 | r/3 G5/.5 B5/.5 | r/4 | r/3 D6/.5 B5/.5 | r/4 | r/3 C6/.5 A5/.5 | r/4', .16, .35, 1.6, lead=False)
    s.pads(p, 'strings', 60, .13)
    s.slow = (112, .012)
    back(28, 'Cmaj7 | D7')
    s.melody(28, 'flute', 'E5/1 D5/1 C5/1 E5/1 | D5/1.5 C5/.5 A4/2 | B4/1 D5/1 G5/2', .34, .05, 1.5)
    s.chords(30, 'G')
    for i, m in enumerate((43, 50, 55, 59, 62, 67)):
        s.note(120 + i * .18, 'guitar', m, 6, .36, -.25 + .08 * i)
    s.note(122, 'celesta', 83, 3, .14, .3, 1.6)
    s.note(122.5, 'celesta', 86, 3, .12, .3, 1.6)
    return s


PIECES = [('front-gates', 'Front Gates', front_gates), ('morning-rounds', 'Morning Rounds', morning_rounds),
          ('savanna-sun', 'Savanna Sun', savanna_sun), ('canopy-walk', 'Canopy Walk', canopy_walk),
          ('glass-and-tide', 'Glass and Tide', glass_and_tide), ('snow-paws', 'Snow Paws', snow_paws),
          ('old-bones', 'Old Bones', old_bones), ('closing-time', 'Closing Time', closing_time)]
