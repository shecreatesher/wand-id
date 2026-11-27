"""Writes assets/music.mp3: a short original track in the three parts the app
expects, at 90 BPM (one beat = 2/3 s):

  0.000 - 1.333  intro (2 beats)
  1.333 - 4.000  first half of the phrase (C, Am), played once
  4.000 - 6.667  second half (F, G): the loop held while drawing
  6.667 - end    the ending: a rising sweep, a sparkle on beat 3 (the shape
                 lands), a big chord on beat 4 (the logo pops)

Every note in the loop fades out before the next starts, so the seam is
silent and never clicks. Needs only Python and ffmpeg.
Run: python3 tools/make_default_music.py
"""
import math
import os
import struct
import subprocess
import tempfile
import wave

RATE = 44100
BEAT = 60 / 90
LENGTH = 6.667 + 4 * BEAT + 2.0
buf = [0.0] * int(LENGTH * RATE)


def midi(n):
    return 440 * 2 ** ((n - 69) / 12)


def note(t, freq, dur, vol, partials=((1, 1), (2, 0.35), (3, 0.15)), attack=0.005, decay=6.0):
    """A plucked/bell tone: quick attack, exponential decay, faded to zero at `dur`."""
    start = int(t * RATE)
    n = int(dur * RATE)
    for i in range(n):
        if start + i >= len(buf):
            break
        x = i / RATE
        env = min(1, x / attack) * math.exp(-decay * x)
        env *= min(1, (dur - x) / 0.02)  # fade to silence at the end
        s = sum(a * math.sin(2 * math.pi * freq * k * x) for k, a in partials)
        buf[start + i] += vol * env * s


def pad(t, freqs, dur, vol):
    """A soft chord that swells in and out within its own span."""
    start = int(t * RATE)
    n = int(dur * RATE)
    for i in range(n):
        if start + i >= len(buf):
            break
        x = i / RATE
        env = math.sin(math.pi * x / dur) ** 2
        buf[start + i] += vol * env * sum(math.sin(2 * math.pi * f * x) for f in freqs) / len(freqs)


EIGHTH = BEAT / 2
CHORDS = {'C': [60, 64, 67, 72], 'Am': [57, 60, 64, 69], 'F': [53, 57, 60, 65], 'G': [55, 59, 62, 67]}

# Intro: a rising arpeggio over two beats.
for i, m in enumerate([60, 64, 67, 72]):
    note(i * EIGHTH, midi(m + 12), EIGHTH * 0.95, 0.18, decay=5)

# The phrase: two beats per chord, six plucks and a bass note.
t0 = 2 * BEAT
for c, name in enumerate(['C', 'Am', 'F', 'G']):
    base = t0 + c * 2 * BEAT
    ch = CHORDS[name]
    pad(base, [midi(m) for m in ch], 2 * BEAT * 0.98, 0.05)
    note(base, midi(ch[0] - 12), 2 * BEAT * 0.96, 0.28, partials=((1, 1), (2, 0.2)), decay=2.5)
    step = 2 * BEAT / 6  # six plucks across the two beats
    for k, m in enumerate([0, 1, 2, 3, 2, 1]):
        note(base + k * step, midi(ch[m] + 12), step * 0.95, 0.13)

# The ending.
end = 6.667
start = int(end * RATE)
for i in range(int(2 * BEAT * RATE)):  # rising sweep over two beats
    x = i / RATE
    f = 300 * 2 ** (2.5 * x / (2 * BEAT))
    env = (x / (2 * BEAT)) ** 2 * min(1, (2 * BEAT - x) / 0.03)
    buf[start + i] += 0.12 * env * math.sin(2 * math.pi * f * x * 0.9)
for k in range(10):  # sparkle when the shape lands (beat 3)
    note(end + 2 * BEAT + k * 0.035, midi(84 + (k * 5) % 14), 0.6, 0.05, partials=((1, 1),), decay=7)
hit = end + 3 * BEAT + 0.06  # the logo pops (beat 4)
for m in [48, 60, 64, 67, 72, 76, 79]:
    note(hit, midi(m), 2.0, 0.1, partials=((1, 1), (2, 0.4), (3.01, 0.2), (4.2, 0.08)), attack=0.008, decay=1.6)

peak = max(abs(v) for v in buf) or 1
pcm = b''.join(struct.pack('<h', int(32000 * v / peak)) for v in buf)
out = os.path.join(os.path.dirname(__file__), '..', 'assets', 'music.mp3')
with tempfile.TemporaryDirectory() as tmp:
    wav = os.path.join(tmp, 'music.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-b:a', '128k', out], check=True)
print('wrote', os.path.normpath(out))
