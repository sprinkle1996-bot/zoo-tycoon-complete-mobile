"""Plays the whole score into public/music.   python3 music/compose.py [piece ...]   (needs numpy, scipy and ffmpeg)"""
import os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from score import PIECES
from instruments import SR

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'music')


def make(i):
    slug, title, fn = PIECES[i]
    s = fn()
    y = s.render()
    wav = f'/tmp/{slug}.f32'
    y.T.tofile(wav)
    raw = ['-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', wav]
    meas = subprocess.run(['ffmpeg', '-hide_banner', *raw, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    loud = float(meas.split('Integrated loudness:')[1].split('I:')[1].split('LUFS')[0])
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', *raw, '-af', f'volume={-18 - loud}dB,alimiter=limit=0.84:level=0',
                    '-c:a', 'libmp3lame', '-b:a', '112k', '-metadata', f'title={title}', '-metadata', 'album=Zoo soundtrack', f'{OUT}/{slug}.mp3'], check=True)
    return f'{slug:16s} {y.shape[1] / SR:6.1f}s  {os.path.getsize(f"{OUT}/{slug}.mp3") / 1e6:.2f}MB  was {loud:.1f} LUFS  notes {len(s.ev)}  clashes {s.clashes()}'


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    want = [i for i, p in enumerate(PIECES) if len(sys.argv) < 2 or p[0] in sys.argv[1:]]
    with ProcessPoolExecutor(2) as ex:
        for line in ex.map(make, want):
            print(line, flush=True)
