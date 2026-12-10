"""Original, sparse demo soundtrack. All cue times come from timeline.json."""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

LIB = Path(os.environ.get("LEMO_OPUSCAR_HOME", "D:/Orca/Ai-Studio/Ai-Studio"))
sys.path.insert(0, str(LIB))
from core.audio import sfx


HERE = Path(__file__).resolve().parent
OUT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HERE.parent.parent / "build" / "mix.wav"
TIMELINE = json.loads((HERE / "timeline.json").read_text(encoding="utf-8"))
SR = sfx.SR
DUR = float(TIMELINE["duration"])
N = round(DUR * SR)
mix = np.zeros((N, 2), dtype=np.float32)
rng = np.random.default_rng(19)


def note(frequency: float, duration: float, amplitude: float) -> np.ndarray:
    n = round(duration * SR)
    t = np.arange(n) / SR
    attack = np.minimum(1, t / .32)
    release = np.minimum(1, (duration - t) / .65)
    envelope = np.maximum(0, attack * release)
    wave = np.sin(2 * np.pi * frequency * t)
    wave += .22 * np.sin(2 * np.pi * 2 * frequency * t)
    return (wave * envelope * amplitude).astype(np.float32)


# Three quiet, sustained gestures. The 8–11 s location cut is nearly silent.
for at, tones, span, level in [
    (0, (196.0, 293.66), 7.75, .012),
    (11.1, (174.61, 261.63), 3.75, .011),
    (15.0, (196.0, 293.66, 392.0), 4.7, .013),
]:
    for frequency in tones:
        sfx.add(mix, note(frequency, span, level), at, pan=-.15 if frequency < 250 else .15)


def step() -> np.ndarray:
    duration = .11
    t = np.arange(round(duration * SR)) / SR
    body = np.sin(2 * np.pi * 92 * t) * np.exp(-t / .027)
    scuff = sfx.lp(rng.standard_normal(len(t)), 500) * np.exp(-t / .016)
    return ((body * .45 + scuff * .12) * .09).astype(np.float32)


for event in TIMELINE["events"]:
    kind = event["type"]
    at = float(event["t"])
    if kind == "step":
        sound = step()
        gain = 1
    elif kind == "curtain":
        duration = .35
        t = np.arange(round(duration * SR)) / SR
        sound = (sfx.hp(rng.standard_normal(len(t)), 850) * np.sin(np.pi * t / duration) ** 2 * .012).astype(np.float32)
        gain = 1
    elif kind == "paper":
        duration = .2
        t = np.arange(round(duration * SR)) / SR
        sound = (sfx.hp(rng.standard_normal(len(t)), 1000) * np.exp(-t / .045) * .018).astype(np.float32)
        gain = 1
    else:
        raise ValueError(f"Unknown event: {kind}")
    sfx.add(mix, sound, at, gain=gain)


# A little different air in the two locations, both held well under dialogue.
for start, end, cutoff, gain in [(0, 8, 260, .0028), (8, 20, 400, .0035)]:
    n = round((end - start) * SR)
    bed = sfx.lp(rng.standard_normal(n), cutoff).astype(np.float32)
    bed *= gain
    sfx.add(mix, bed, start)


for line in TIMELINE["dialogue"]:
    path = HERE / "vo" / f"{line['id']}.wav"
    voice, sample_rate = sf.read(path, dtype="float32")
    if voice.ndim > 1:
        voice = voice.mean(axis=1)
    if sample_rate != SR:
        voice = resample_poly(voice, SR, sample_rate).astype(np.float32)
    voice = sfx.compress(voice, thr=.22, ratio=2.4)
    sfx.add(mix, voice, float(line["start"]), gain=.77)


mix[:, 0] = sfx.limit(mix[:, 0], ceil=.9)
mix[:, 1] = sfx.limit(mix[:, 1], ceil=.9)
OUT.parent.mkdir(parents=True, exist_ok=True)
sf.write(OUT, mix, SR, subtype="PCM_24")
print(f"{OUT} {DUR:.2f}s peak={np.max(np.abs(mix)):.3f}")
