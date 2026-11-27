"""Suggests the music settings for config.js: tempo and loop points.

Same method as the page's "Make it yours" panel: an onset envelope, the tempo
from its autocorrelation, the beat phase, and the ending placed so the
track's big hit (strongest onset in the second half) lands on beat 4 of the
ending, where the logo pops. The loop is the 4 beats before the ending.

Needs Python 3 and ffmpeg only.  Run:  python3 tools/find_cuts.py my-song.mp3
Always check the result by ear in the page (Make it yours -> Hear the seam).
"""
import array
import math
import subprocess
import sys

RATE = 22050
HOP = RATE // 100  # 100 frames a second

raw = subprocess.run(
    ['ffmpeg', '-loglevel', 'error', '-i', sys.argv[1], '-ac', '1', '-ar', str(RATE), '-f', 's16le', '-'],
    check=True, capture_output=True,
).stdout
pcm = array.array('h', raw)
n = len(pcm) // HOP
env, prev = [], 0.0
for i in range(n):
    chunk = pcm[i * HOP:(i + 1) * HOP]
    e = math.sqrt(sum(v * v for v in chunk) / HOP) / 32768
    env.append(max(0.0, e - prev))
    prev = e

best_lag, best_score = 67, -1.0
for lag in range(33, 101):
    s = sum(env[i] * env[i - lag] for i in range(lag, n))
    s *= math.exp(-0.5 * ((6000 / lag - 105) / 40) ** 2)
    if s > best_score:
        best_lag, best_score = lag, s
bpm = round(6000 / best_lag)  # the lag is coarser than 1 BPM; music sits on a whole BPM
beat = 60 / bpm
phase = max(range(best_lag), key=lambda ph: sum(env[ph::best_lag])) / 100
hit = max(range(n // 2, max(n // 2 + 1, n - 50)), key=lambda i: env[i]) / 100


def snap(t):
    return max(0.0, phase + round((t - phase) / beat) * beat)


loop_end = snap(max(4 * beat, hit - 3 * beat))
loop_start = snap(loop_end - 4 * beat)
print(f'length {n / 100:.2f} s, big hit at {hit:.2f} s')
print('music: {')
print(f"  url: 'assets/{sys.argv[1].split('/')[-1]}',")
print(f'  bpm: {bpm},')
print(f'  loopStart: {loop_start:.3f},')
print(f'  loopEnd: {loop_end:.3f},')
print(f'  reveal: {hit:.3f},')
print('},')
