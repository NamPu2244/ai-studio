"""Netflix Documentary Cinema SFX Cue Synthesizer (zero external downloads).
Usage: .venv/bin/python core/doc/doc_sound.py cues.json out.wav
Synthesizes synced sub-bass booms, tension risers, whooshes, chat pings, thuds, and CCTV hum
at 48 kHz mono WAV to layer cleanly into Lemo Studio's 3-layer audio mix.
"""
import json
import sys
import wave

import numpy as np


def main():
    c = json.load(open(sys.argv[1], encoding='utf-8'))
    sr = 48000
    D = max(0.5, float(c.get('duration', 5.0)))
    n = int(sr * D)
    rng = np.random.default_rng(42)
    x = np.zeros(n, dtype=np.float64)

    def add(sig, at, gain):
        i = int(round(float(at) * sr))
        if i >= n or i < 0:
            return
        e = min(n, i + len(sig))
        x[i:e] += gain * sig[:e - i]

    # Sub-bass boom
    bt = np.arange(int(1.6 * sr)) / sr
    boom = np.sin(2 * np.pi * (82 * np.exp(-bt * 4.5) + 32) * bt) * np.exp(-bt * 3.4)
    for ts in c.get('boom', []):
        add(boom, ts, 0.52)

    # Tension risers
    for a, b in c.get('riser', []):
        L = max(1, int((float(b) - float(a)) * sr))
        rt = np.arange(L) / sr
        prog = rt / max(1e-3, float(b) - float(a))
        riser = np.sin(2 * np.pi * (55 + 210 * prog ** 2) * rt) * (prog ** 2)
        riser += 0.22 * rng.normal(0, 1, L) * (prog ** 2)
        add(riser, a, 0.22)

    # Smooth filtered whoosh
    d_w = int(0.48 * sr)
    r = rng.normal(0, 1, d_w)
    env = np.sin(np.linspace(0, np.pi, d_w)) ** 2
    y = np.zeros(d_w)
    acc = 0.0
    for k in range(d_w):
        acc += (0.02 + 0.22 * env[k]) * (r[k] - acc)
        y[k] = acc
    whoosh = y * env / (np.abs(y).max() + 1e-9)
    for ts in c.get('whoosh', []):
        add(whoosh, ts, 0.26)

    # Chat bubble pop ping
    ct = np.arange(int(0.16 * sr)) / sr
    ping = (np.sin(2 * np.pi * 980 * ct) + 0.45 * np.sin(2 * np.pi * 1470 * ct)) * np.exp(-ct * 28)
    for ts in c.get('chat', []):
        add(ping, ts, 0.24)

    # Deep evidence thud
    tt = np.arange(int(0.75 * sr)) / sr
    thud = np.sin(2 * np.pi * (76 * np.exp(-tt * 7.5) + 36) * tt) * np.exp(-tt * 8.5)
    for ts in c.get('thud', []):
        add(thud, ts, 0.40)

    # Subtle CCTV hum / static
    for a, b in c.get('cctv', []):
        L = max(1, int((float(b) - float(a)) * sr))
        ct2 = np.arange(L) / sr
        hum = 0.35 * np.sin(2 * np.pi * 60 * ct2) + 0.65 * rng.normal(0, 0.30, L)
        add(hum, a, 0.09)

    peak = float(np.abs(x).max()) if len(x) else 0.0
    if peak > 0.94:
        x *= 0.92 / peak
    pcm16 = (np.clip(x, -0.98, 0.98) * 32767.0).astype(np.int16)
    with wave.open(sys.argv[2], 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm16.tobytes())
    print(f'DOC_SOUND_OK {sys.argv[2]} ({D:.2f}s)', flush=True)


if __name__ == '__main__':
    main()
