"""Shot-synced real acoustic studio BGM composer for Lemo Studio (12 style palettes).
Uses CC0/CC-BY real sampled instruments (core.audio.sampler: Salamander Grand Piano,
VSCO2 Chamber Orchestra, Karoryfer Jazz Bass/Erhu/Sax, FreePats Drums/Electric/Ukulele,
VCSL Percussion/Marimba/World) + physically-modeled strings (core.audio.pluck)
+ Spotify Pedalboard studio mastering + convolution room reverb + CC-BY CREDITS export.

Usage:
    .venv/bin/python core/audio/studio_score.py meta.json out.wav [--style impasto] [--palette cinematic] [--credits CREDITS]
"""
import argparse
import hashlib
import json
import os
import sys
from functools import lru_cache

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

from core.audio.sfx import SR, add, hp, lp, limit
from core.audio import pluck as P
from core.audio import sampler as S
from core.audio import story_score


@lru_cache(maxsize=128)
def has_sample(inst_name):
    """Check cleanly whether an instrument's real sample library is already installed locally."""
    try:
        nm = S.ALIASES.get(inst_name, inst_name)
        spec = S.REG.get(nm)
        if not spec:
            return False
        src = spec['src'][0] if isinstance(spec['src'], tuple) else spec['src']
        d = os.path.join(S.ROOT, src)
        return os.path.isdir(d) and any(
            fn.lower().endswith(('.wav', '.flac'))
            for _, _, files in os.walk(d)
            for fn in files
        )
    except Exception:
        return False


def first_sample(*names):
    for n in names:
        if has_sample(n):
            return n
    return None


_USED_INSTS = set()


def safe_note(inst, pitch, dur, vel=0.5, **kw):
    try:
        out = S.note(inst, pitch, dur, vel=vel, **kw)
        _USED_INSTS.add(inst)
        return out
    except Exception:
        return np.zeros(int(max(0.05, dur) * SR), dtype=np.float32)


def safe_hit(inst, vel=0.5, **kw):
    try:
        out = S.hit(inst, vel=vel, **kw) if hasattr(S, 'hit') else S.note(inst, 'C4', 0.4, vel=vel)
        _USED_INSTS.add(inst)
        return out
    except Exception:
        return np.zeros(int(0.1 * SR), dtype=np.float32)


def safe_pluck(preset, pitch, dur, vel=0.5):
    try:
        return P.pluck(preset, pitch, dur, vel=vel)
    except Exception:
        return np.zeros(int(max(0.05, dur) * SR), dtype=np.float32)


def pick_palette(style_slug, explicit=''):
    norm_exp = str(explicit or '').strip().lower().replace('-', '_').replace(' ', '_')
    if norm_exp and norm_exp in PALETTES:
        return norm_exp
    s = (style_slug or '').lower()
    if any(k in s for k in ('ink-wash', 'chinese-ink', 'ukiyo', 'shadow', 'paper-cut', 'lightbox')) or s == 'ink':
        return 'eastern'
    if any(k in s for k in ('manga', 'cel-anime', 'telestrator', 'text-flash', 'kino', 'constructivist', 'silhouette')):
        return 'action'
    if any(k in s for k in ('caption-news', 'news-package', 'countdown', 'visual-investigation', 'briefing', 'satellite', 'archive', 'dataviz', 'data-')):
        return 'news'
    if any(k in s for k in ('rubber-hose', 'mid-century', 'spy', 'silent', 'newsreel', 'comic-history', 'art-deco', 'pop-art')):
        return 'vintage_jazz'
    if any(k in s for k in ('liminal', 'thermal', 'xray', 'scratch-film', 'scratchboard', 'halftone', 'radar', 'double-exposure')):
        return 'suspense'
    if any(k in s for k in ('crayon', 'popup', 'brick-toy', 'memphis', 'lowpoly', 'isometric-people', 'blob')):
        return 'whimsical'
    if any(k in s for k in ('pixel', 'rpg', 'hd-2d', 'microgame', 'rhythm', 'mascot', 'dither', 'ascii')):
        return 'retro_game'
    if any(k in s for k in ('woodcut', 'copperplate', 'gilded', 'stained', 'vintage-collage')):
        return 'baroque'
    if any(k in s for k in ('watercolor', 'pen-wash', 'colored-pencil', 'tabletop', 'tilt-shift', 'risograph', 'silkscreen')):
        return 'lofi_warm'
    if any(k in s for k in ('impasto', 'city-symphony', 'firefly', 'flow-field', 'glass-product', 'white-model')):
        return 'cinematic'
    if any(k in s for k in ('neon', 'hud', 'dark-keynote', 'circuit', 'lidar', 'oscilloscope', 'swiss', 'bauhaus', 'blueprint', 'exploded', 'teardown', 'cutaway', 'mechanism', 'transit', 'spreadsheet')):
        return 'modern'
    return 'explainer'


def apply_fade(x, fi, fo):
    y = x.copy()
    ni = min(len(y), int(fi * SR))
    no = min(len(y), int(fo * SR))
    if ni > 1:
        r = np.linspace(0.0, 1.0, ni, dtype=np.float32) ** 1.4
        y[:ni] *= (r[:, None] if y.ndim == 2 else r)
    if no > 1:
        r = np.linspace(0.0, 1.0, no, dtype=np.float32)[::-1] ** 1.5
        y[-no:] *= (r[:, None] if y.ndim == 2 else r)
    return y


def extract_story_arc(dur, shots):
    """Read shot cuts and detect climax/turn moment so the score breathes with the film."""
    cuts = []
    climax_t = dur * 0.68
    for idx, sh in enumerate(shots or []):
        st = float(sh.get('start', 0.0))
        if idx > 0 and 1.0 < st < dur - 1.8:
            cuts.append(st)
        mood = str(sh.get('mood', '')).lower()
        if any(k in mood for k in ('climax', 'turn', 'reveal', 'twist', 'dramatic', 'peak', 'epic')):
            climax_t = st
    if len(cuts) >= 3 and climax_t == dur * 0.68:
        climax_t = cuts[-2]
    # Dramatic breath right before climax on films >= 18s
    silence_window = (climax_t - 0.52, climax_t - 0.04) if dur >= 18.0 and 4.0 < climax_t < dur - 3.5 else None
    return cuts, climax_t, silence_window


def energy_at(t, dur, climax_t):
    """Musical energy curve: gentle intro -> steady build -> climax lift -> graceful outro settle."""
    if t < 2.2:
        return 0.72 + 0.28 * (t / 2.2)
    if t > dur - 2.4:
        return max(0.58, 1.0 - 0.35 * ((t - (dur - 2.4)) / 2.4))
    if abs(t - climax_t) < 4.5:
        return 1.12
    return 0.96


def felt_piano_note(inst_name, pitch, dur, vel, attack=0.012):
    x = safe_note(inst_name, pitch, dur, vel=vel, attack=attack, release=0.45)
    return lp(x, 2600.0 + 1800.0 * vel).astype(np.float32)


def add_shot_accents(buf, cuts, climax_t, style_family):
    """Place subtle, authentic acoustic accents at shot transitions & climax reveal."""
    cym = first_sample('sus_cymbal', 'crash')
    timp = first_sample('timpani', 'bass_drum')
    wb = first_sample('woodblock', 'claves', 'shaker')
    harp = first_sample('harp')
    gong = first_sample('gong', 'gong2')

    selected_cuts = list(cuts[:12])
    if climax_t and not any(abs(t - climax_t) < 0.8 for t in selected_cuts):
        selected_cuts.append(climax_t)
    for i, t in enumerate(selected_cuts):
        is_climax = abs(t - climax_t) < 0.8
        if is_climax:
            if style_family == 'eastern' and gong:
                add(buf, lp(safe_hit(gong, vel=0.35), 2400), max(0.0, t - 0.08), gain=0.22, pan=0.0)
            elif cym:
                add(buf, apply_fade(safe_hit(cym, vel=0.32), 0.35, 0.8), max(0.0, t - 0.35), gain=0.14, pan=0.15)
            if timp:
                add(buf, safe_note(timp, 'D2', 1.4, vel=0.42), t, gain=0.22, pan=-0.1)
        else:
            if style_family in ('news', 'modern', 'explainer', 'retro_game') and wb:
                add(buf, safe_hit(wb, vel=0.26), t, gain=0.11, pan=0.22 if i % 2 else -0.22)
            elif style_family in ('cinematic', 'whimsical', 'lofi_warm') and harp:
                add(buf, safe_note(harp, 'A4' if i % 2 else 'D5', 1.2, vel=0.25), t, gain=0.12, pan=0.25 if i % 2 else -0.25)


def apply_dramatic_breath(buf, silence_window):
    """Create a brief, musical dip right before the turn/climax so the reveal hits with weight."""
    if not silence_window:
        return
    a, b = silence_window
    ia, ib = int(max(0, a) * SR), int(min(len(buf) / SR, b) * SR)
    if ib - ia < int(0.18 * SR):
        return
    n = ib - ia
    env = np.ones(n, dtype=np.float32)
    fi = min(n // 3, int(0.12 * SR))
    fo = min(n // 3, int(0.08 * SR))
    env[:fi] = np.linspace(1.0, 0.16, fi)
    env[fi:n - fo] = 0.16
    env[n - fo:] = np.linspace(0.16, 1.0, fo)
    buf[ia:ib] *= env[:, None]


def master_bgm(stereo, palette):
    """Sculpt BGM with Spotify Pedalboard (if available) or scipy voice-pocket EQ + room warmth."""
    out = stereo.astype(np.float32)
    bright_palettes = {'action', 'retro_game', 'news', 'whimsical', 'vintage_jazz'}
    lp_hz = 8600.0 if palette in bright_palettes else 6400.0

    try:
        from pedalboard import Pedalboard, HighpassFilter, LowpassFilter, PeakFilter, Compressor, Limiter
        board = Pedalboard([
            HighpassFilter(cutoff_frequency_hz=38.0),
            LowpassFilter(cutoff_frequency_hz=lp_hz),
            # Gentle 2.4 kHz vocal pocket so Thai voice sits effortlessly on top
            PeakFilter(cutoff_frequency_hz=2400.0, gain_db=-3.2, q=1.1),
            PeakFilter(cutoff_frequency_hz=180.0, gain_db=1.2, q=0.9),
            Compressor(threshold_db=-20.0, ratio=2.0, attack_ms=25.0, release_ms=220.0),
            Limiter(threshold_db=-1.2),
        ])
        out = board(out.T, SR).T.astype(np.float32)
    except Exception:
        sos_hp = butter(2, 40.0, 'high', fs=SR, output='sos')
        sos_lp = butter(2, lp_hz, 'low', fs=SR, output='sos')
        sos_mid = butter(1, [1600.0, 3400.0], 'band', fs=SR, output='sos')
        for c in range(2):
            ch = sosfilt(sos_hp, out[:, c])
            ch = sosfilt(sos_lp, ch)
            mid = sosfilt(sos_mid, ch)
            out[:, c] = (ch - 0.28 * mid).astype(np.float32)
    return out


# ==================== 12 STYLE-AUTHENTIC ACOUSTIC COMPOSERS ====================
def compose_explainer(dur, shots, rng):
    piano = first_sample('piano', 'upright')
    bass = first_sample('jazz_bass', 'contrabass_pizz')
    cellos = first_sample('cellos')
    shaker = first_sample('shaker', 'hihat')
    cuts, climax_t, sw = extract_story_arc(dur, shots)

    n = int(round((dur + 2.5) * SR))
    buf = np.zeros((n, 2), dtype=np.float32)
    chords = [
        ('D2', ['D3', 'A3', 'C#4', 'F#4'], ['D4', 'F#4', 'A4', 'C#5']),
        ('B1', ['B2', 'F#3', 'A3', 'D4'],  ['B3', 'D4', 'F#4', 'A4']),
        ('G2', ['G3', 'B3', 'D4', 'F#4'],  ['G4', 'B4', 'D5', 'F#4']),
        ('A2', ['A3', 'C#4', 'E4', 'F#4'], ['A4', 'E4', 'C#5', 'A4']),
    ]
    beat = 60.0 / 88.0
    bar = beat * 4.0
    end_resolve = max(0.0, dur - 1.55)

    t, bar_idx = 0.08, 0
    patterns = [[0, 1, 2, 3, 2, 1, 2, 3], [0, 2, 1, 3, 2, 3, 1, 2]]
    while t < end_resolve:
        root_n, mid, arp = chords[bar_idx % len(chords)]
        en = energy_at(t, dur, climax_t)
        pat = patterns[bar_idx % len(patterns)]
        for step, idx in enumerate(pat):
            nt = t + step * (beat * 0.5)
            if nt >= end_resolve:
                break
            g = safe_pluck('acoustic_guitar', arp[idx], beat * 1.85, vel=min(0.65, (0.34 if step in (0, 4) else 0.25) * en))
            add(buf, g, nt, gain=0.22, pan=-0.28 + (idx * 0.06))
        if bass:
            add(buf, safe_note(bass, root_n, beat * 2.2, vel=0.52 * en, release=0.3), t, gain=0.26, pan=-0.06)
            if t + beat * 2.0 < end_resolve:
                add(buf, safe_note(bass, root_n, beat * 1.4, vel=0.38 * en, release=0.25), t + beat * 2.0, gain=0.19, pan=-0.06)
        else:
            add(buf, safe_pluck('upright_bass_pizz', root_n, beat * 2.5, vel=0.45), t, gain=0.28, pan=-0.05)
        if piano:
            for k, p in enumerate(mid):
                add(buf, felt_piano_note(piano, p, bar * 0.92, vel=0.25 * en), t + k * 0.045, gain=0.17, pan=0.26)
        if cellos and bar_idx % 2 == 0 and t + bar < dur - 0.6:
            add(buf, safe_note(cellos, mid[0], bar * 1.85, vel=0.28 * en, attack=0.65, release=0.8), t + 0.05, gain=0.13, pan=0.18)
        if shaker and bar_idx >= 1:
            for st in range(4):
                st_t = t + st * beat + beat * 0.5
                if st_t < end_resolve:
                    add(buf, safe_hit(shaker, vel=0.22 if st % 2 else 0.14), st_t, gain=0.07, pan=0.32)
        t += bar
        bar_idx += 1

    # Tonic resolution cadence
    for k, p in enumerate(['D3', 'A3', 'D4', 'F#4']):
        add(buf, safe_pluck('acoustic_guitar', p, 2.2, vel=0.32), end_resolve + k * 0.055, gain=0.20, pan=-0.2)
    if piano:
        for k, p in enumerate(['D3', 'A3', 'F#4']):
            add(buf, felt_piano_note(piano, p, 2.3, vel=0.26), end_resolve + 0.04 + k * 0.06, gain=0.18, pan=0.22)
    add_shot_accents(buf, cuts, climax_t, 'explainer')
    apply_dramatic_breath(buf, sw)
    return buf, 0.20, 0.9


def compose_cinematic(dur, shots, rng):
    piano = first_sample('piano', 'upright')
    cellos = first_sample('cellos')
    violins = first_sample('violins')
    flute = first_sample('flute', 'oboe')
    cuts, climax_t, sw = extract_story_arc(dur, shots)

    n = int(round((dur + 2.8) * SR))
    buf = np.zeros((n, 2), dtype=np.float32)
    chords = [
        ('E2', ['E3', 'B3', 'G4'], 'B4'),
        ('C2', ['C3', 'G3', 'E4'], 'G4'),
        ('G2', ['G3', 'D4', 'B4'], 'A4'),
        ('D2', ['D3', 'A3', 'F#4'], 'F#4'),
    ]
    beat = 60.0 / 72.0
    bar = beat * 4.0
    end_resolve = max(0.0, dur - 1.7)

    t, bar_idx = 0.08, 0
    while t < end_resolve:
        root_n, triad, mel = chords[bar_idx % len(chords)]
        en = energy_at(t, dur, climax_t)
        if piano:
            add(buf, felt_piano_note(piano, root_n, bar * 0.95, vel=0.32 * en), t, gain=0.24, pan=-0.18)
            for k, p in enumerate(triad):
                add(buf, felt_piano_note(piano, p, bar * 0.72, vel=0.25 * en), t + (k + 1) * (beat * 0.55), gain=0.20, pan=-0.1 + 0.1 * k)
        else:
            for k, p in enumerate(triad):
                add(buf, safe_pluck('harp', p, bar * 0.9, vel=0.35), t + k * 0.18, gain=0.22, pan=-0.2 + 0.2 * k)
        if cellos:
            add(buf, safe_note(cellos, root_n, bar * 1.05, vel=0.34 * en, attack=0.55, release=0.75), t, gain=0.21, pan=-0.25)
        if violins and (bar_idx >= 1 or t >= climax_t - 2.0):
            add(buf, safe_note(violins, triad[-1], bar * 0.95, vel=0.26 * en, attack=0.65, release=0.8), t + 0.25, gain=0.15, pan=0.30)
        if flute and bar_idx % 2 == 1 and t + beat * 2.5 < end_resolve:
            add(buf, safe_note(flute, mel, beat * 2.2, vel=0.28 * en, attack=0.22, release=0.45), t + beat * 1.5, gain=0.14, pan=0.22)
        t += bar
        bar_idx += 1

    if piano:
        for k, p in enumerate(['E2', 'E3', 'B3', 'G4']):
            add(buf, felt_piano_note(piano, p, 2.5, vel=0.26), end_resolve + k * 0.08, gain=0.20, pan=0.0)
    if cellos:
        add(buf, safe_note(cellos, 'E2', 2.4, vel=0.28, attack=0.4, release=0.9), end_resolve, gain=0.18, pan=-0.2)
    add_shot_accents(buf, cuts, climax_t, 'cinematic')
    apply_dramatic_breath(buf, sw)
    return buf, 0.30, 1.45


def compose_eastern(dur, shots, rng):
    erhu = first_sample('erhu')
    zither = first_sample('dan_tranh')
    flute = first_sample('flute')
    frame_d = first_sample('frame_drum', 'bass_drum')
    wb = first_sample('woodblock')
    cuts, climax_t, sw = extract_story_arc(dur, shots)

    n = int(round((dur + 2.8) * SR))
    buf = np.zeros((n, 2), dtype=np.float32)
    scale = ['D3', 'E3', 'F#3', 'A3', 'B3', 'D4', 'E4', 'F#4', 'A4', 'B4', 'D5']
    beat = 60.0 / 68.0
    end_resolve = max(0.0, dur - 1.8)

    t, step = 0.12, 0
    while t < end_resolve:
        en = energy_at(t, dur, climax_t)
        if step % 4 == 0:
            add(buf, safe_pluck('guqin', 'D2' if (step // 4) % 2 == 0 else 'A2', beat * 3.6, vel=0.45 * en), t, gain=0.27, pan=-0.22)
            if frame_d:
                add(buf, lp(safe_hit(frame_d, vel=0.30 * en), 900), t, gain=0.18, pan=-0.12)
        if wb and step % 4 == 2:
            add(buf, safe_hit(wb, vel=0.24), t, gain=0.10, pan=0.28)
        idx = int(rng.integers(3, len(scale)))
        if zither and step % 2 == 0:
            add(buf, safe_note(zither, scale[idx], beat * 1.9, vel=0.32 * en), t + 0.08, gain=0.20, pan=0.22)
        else:
            add(buf, safe_pluck('guqin', scale[idx], beat * 2.1, vel=0.35 * en), t + 0.10, gain=0.21, pan=0.20)
        if step % 8 == 3 and erhu and t + beat * 2.2 < end_resolve:
            add(buf, safe_note(erhu, scale[min(len(scale) - 2, idx)], beat * 2.4, vel=0.32 * en, attack=0.25, release=0.45), t, gain=0.18, pan=-0.15)
        elif step % 8 == 5 and flute and t + beat * 2.2 < end_resolve:
            add(buf, safe_note(flute, scale[min(len(scale) - 1, idx + 1)], beat * 2.0, vel=0.26 * en, attack=0.2, release=0.4), t, gain=0.14, pan=0.25)
        t += beat * (1.0 if step % 3 else 1.5)
        step += 1

    add(buf, safe_pluck('guqin', 'D2', 2.5, vel=0.40), end_resolve, gain=0.26, pan=-0.1)
    add(buf, safe_pluck('guqin', 'D4', 2.4, vel=0.34), end_resolve + 0.12, gain=0.22, pan=0.15)
    add_shot_accents(buf, cuts, climax_t, 'eastern')
    apply_dramatic_breath(buf, sw)
    return buf, 0.28, 1.35


def compose_modern(dur, shots, rng):
    piano = first_sample('piano', 'upright')
    marimba = first_sample('marimba', 'vibraphone')
    bass = first_sample('electric_bass', 'jazz_bass')
    hihat = first_sample('hihat', 'shaker')
    cuts, climax_t, sw = extract_story_arc(dur, shots)

    n = int(round((dur + 2.4) * SR))
    buf = np.zeros((n, 2), dtype=np.float32)
    chords = [
        ('A2', ['A3', 'E4', 'B4', 'C5']),
        ('F2', ['F3', 'C4', 'G4', 'A4']),
        ('C2', ['C3', 'G3', 'D4', 'E4']),
        ('G2', ['G3', 'D4', 'A4', 'B4']),
    ]
    beat = 60.0 / 96.0
    bar = beat * 4.0
    end_resolve = max(0.0, dur - 1.5)

    t, bar_idx = 0.06, 0
    while t < end_resolve:
        root_n, notes = chords[bar_idx % len(chords)]
        en = energy_at(t, dur, climax_t)
        for step in range(8):
            nt = t + step * (beat * 0.5)
            if nt >= end_resolve:
                break
            p = notes[step % len(notes)]
            if marimba and step % 2 == 1:
                add(buf, safe_note(marimba, p, beat * 0.85, vel=0.28 * en), nt, gain=0.16, pan=0.24)
            elif piano:
                add(buf, felt_piano_note(piano, p, beat * 1.2, vel=0.25 * en), nt, gain=0.18, pan=-0.2 + 0.12 * (step % 4))
            else:
                add(buf, safe_pluck('kalimba', p, beat * 1.1, vel=0.32 * en), nt, gain=0.18, pan=-0.15)
            if hihat and step % 2 == 1 and bar_idx >= 1:
                add(buf, safe_hit(hihat, vel=0.18 if step in (3, 7) else 0.11), nt, gain=0.07, pan=0.28)
        if bass:
            add(buf, safe_note(bass, root_n, bar * 0.85, vel=0.45 * en), t, gain=0.24, pan=-0.05)
        t += bar
        bar_idx += 1

    if piano:
        for k, p in enumerate(['A2', 'E3', 'A3', 'C4']):
            add(buf, felt_piano_note(piano, p, 2.2, vel=0.24), end_resolve + k * 0.05, gain=0.18, pan=0.0)
    add_shot_accents(buf, cuts, climax_t, 'modern')
    apply_dramatic_breath(buf, sw)
    return buf, 0.22, 1.0


def compose_action(dur, shots, rng):
    """Energetic 138 BPM action/anime/sports underscore: spiccato strings + drums + bass + brass stabs."""
    spic = first_sample('cellos_spic', 'violins_spic', 'cellos_pizz')
    bass = first_sample('electric_bass', 'contrabass_pizz', 'jazz_bass')
    kick = first_sample('bass_drum', 'gran_cassa')
    snare = first_sample('snare', 'snare2', 'cajon')
    hh = first_sample('hihat', 'shaker')
    horn = first_sample('horn_stac', 'horn', 'trumpet_stac')
    cuts, climax_t, sw = extract_story_arc(dur, shots)

    n = int(round((dur + 2.2) * SR))
    buf = np.zeros((n, 2), dtype=np.float32)
    chords = [
        ('D2', ['D3', 'A3', 'D4', 'F4']),
        ('Bb1', ['Bb2', 'F3', 'Bb3', 'D4']),
        ('C2', ['C3', 'G3', 'C4', 'E4']),
        ('A1', ['A2', 'E3', 'A3', 'C#4']),
    ]
    beat = 60.0 / 138.0
    bar = beat * 4.0
    end_resolve = max(0.0, dur - 1.4)

    t, bar_idx = 0.05, 0
    while t < end_resolve:
        root_n, chord = chords[bar_idx % len(chords)]
        en = energy_at(t, dur, climax_t)
        for st in range(8):
            nt = t + st * (beat * 0.5)
            if nt >= end_resolve:
                break
            if spic:
                p = chord[st % len(chord)]
                add(buf, safe_note(spic, p, beat * 0.45, vel=0.45 * en), nt, gain=0.22, pan=-0.25 if st % 2 == 0 else 0.25)
            else:
                p = chord[st % len(chord)]
                add(buf, safe_pluck('banjo', p, beat * 0.45, vel=0.42 * en), nt, gain=0.20, pan=-0.22 if st % 2 == 0 else 0.22)
            if hh:
                add(buf, safe_hit(hh, vel=0.24 if st % 2 == 0 else 0.14), nt, gain=0.08, pan=0.22)
        if kick:
            for kb in (0, 2, 2.5):
                if t + kb * beat < end_resolve:
                    add(buf, safe_hit(kick, vel=0.52 * en), t + kb * beat, gain=0.26, pan=0.0)
        if snare:
            for sb in (1, 3):
                if t + sb * beat < end_resolve:
                    add(buf, safe_hit(snare, vel=0.40 * en), t + sb * beat, gain=0.18, pan=0.05)
        if bass:
            add(buf, safe_note(bass, root_n, beat * 1.8, vel=0.55 * en), t, gain=0.26, pan=-0.04)
            if t + beat * 2 < end_resolve:
                add(buf, safe_note(bass, root_n, beat * 1.6, vel=0.48 * en), t + beat * 2, gain=0.23, pan=-0.04)
        else:
            add(buf, safe_pluck('upright_bass_pizz', root_n, beat * 1.8, vel=0.52 * en), t, gain=0.26, pan=-0.04)
        if horn and (bar_idx % 2 == 0 or t >= climax_t - 1.0):
            add(buf, safe_note(horn, chord[1], beat * 1.4, vel=0.42 * en), t, gain=0.20, pan=0.16)
        t += bar
        bar_idx += 1

    if kick:
        add(buf, safe_hit(kick, vel=0.55), end_resolve, gain=0.26, pan=0.0)
    if horn:
        add(buf, safe_note(horn, 'D3', 1.5, vel=0.45), end_resolve, gain=0.22, pan=0.0)
    add_shot_accents(buf, cuts, climax_t, 'action')
    apply_dramatic_breath(buf, sw)
    return buf, 0.18, 0.75


def compose_news(dur, shots, rng):
    """Crisp 116 BPM news/documentary investigation pulse: marimba + pizzicato + clockwork percussion + timpani."""
    marimba = first_sample('marimba', 'xylophone', 'vibraphone')
    pizz = first_sample('cellos_pizz', 'violins_pizz', 'jazz_bass')
    wb = first_sample('woodblock', 'claves', 'shaker')
    timp = first_sample('timpani', 'bass_drum')
    cuts, climax_t, sw = extract_story_arc(dur, shots)

    n = int(round((dur + 2.2) * SR))
    buf = np.zeros((n, 2), dtype=np.float32)
    chords = [
        ('C2', ['C4', 'G4', 'Eb4', 'G4']),
        ('Ab1', ['Ab3', 'Eb4', 'C4', 'Eb4']),
        ('Bb1', ['Bb3', 'F4', 'D4', 'F4']),
        ('G1', ['G3', 'D4', 'B3', 'D4']),
    ]
    beat = 60.0 / 116.0
    bar = beat * 4.0
    end_resolve = max(0.0, dur - 1.4)

    t, bar_idx = 0.05, 0
    while t < end_resolve:
        root_n, pat = chords[bar_idx % len(chords)]
        en = energy_at(t, dur, climax_t)
        for st in range(8):
            nt = t + st * (beat * 0.5)
            if nt >= end_resolve:
                break
            if marimba:
                add(buf, safe_note(marimba, pat[st % 4], beat * 0.45, vel=0.34 * en), nt, gain=0.22, pan=-0.18 if st % 2 else 0.18)
            else:
                add(buf, safe_pluck('kalimba', pat[st % 4], beat * 0.6, vel=0.35), nt, gain=0.20, pan=-0.15)
            if wb and st in (0, 2, 4, 6):
                add(buf, safe_hit(wb, vel=0.24 if st == 0 else 0.15), nt, gain=0.10, pan=0.26)
        if pizz:
            add(buf, safe_note(pizz, root_n, beat * 1.5, vel=0.48 * en), t, gain=0.25, pan=-0.08)
            if t + beat * 2 < end_resolve:
                add(buf, safe_note(pizz, root_n, beat * 1.2, vel=0.40 * en), t + beat * 2, gain=0.20, pan=-0.08)
        if timp and bar_idx % 2 == 0:
            add(buf, safe_note(timp, root_n, 1.1, vel=0.38 * en), t, gain=0.20, pan=0.0)
        t += bar
        bar_idx += 1

    if timp:
        add(buf, safe_note(timp, 'C2', 1.5, vel=0.44), end_resolve, gain=0.24, pan=0.0)
    add_shot_accents(buf, cuts, climax_t, 'news')
    apply_dramatic_breath(buf, sw)
    return buf, 0.16, 0.7


def compose_vintage_jazz(dur, shots, rng):
    """Swing 112 BPM jazz/cartoon/spy underscore: walking jazz bass + upright/honky-tonk piano + muted trumpet/sax."""
    piano = first_sample('honky_tonk', 'upright', 'piano')
    bass = first_sample('jazz_bass', 'contrabass_pizz')
    lead = first_sample('trumpet_mute', 'alto_sax', 'clarinet', 'tenor_sax')
    hh = first_sample('hihat', 'shaker')
    snare = first_sample('snare', 'snare2')
    cuts, climax_t, sw = extract_story_arc(dur, shots)

    n = int(round((dur + 2.2) * SR))
    buf = np.zeros((n, 2), dtype=np.float32)
    walk = [
        (['Bb1', 'D2', 'F2', 'G2'], ['Bb3', 'D4', 'G4'], 'F4'),
        (['G1', 'B1', 'D2', 'F2'],  ['G3', 'B3', 'F4'],  'D4'),
        (['C2', 'Eb2', 'G2', 'Bb2'], ['C4', 'Eb4', 'Bb4'], 'G4'),
        (['F1', 'A1', 'C2', 'Eb2'], ['F3', 'A3', 'Eb4'], 'A4'),
    ]
    beat = 60.0 / 112.0
    bar = beat * 4.0
    end_resolve = max(0.0, dur - 1.45)

    t, bar_idx = 0.06, 0
    while t < end_resolve:
        bass_line, comp, mel = walk[bar_idx % len(walk)]
        en = energy_at(t, dur, climax_t)
        for b in range(4):
            bt = t + b * beat
            if bt >= end_resolve:
                break
            if bass:
                add(buf, safe_note(bass, bass_line[b], beat * 0.92, vel=0.48 * en), bt, gain=0.27, pan=-0.08)
            else:
                add(buf, safe_pluck('upright_bass_pizz', bass_line[b], beat * 0.92, vel=0.46 * en), bt, gain=0.26, pan=-0.08)
            if hh:
                add(buf, safe_hit(hh, vel=0.22 if b in (1, 3) else 0.14), bt, gain=0.09, pan=0.24)
                if b in (1, 3) and bt + beat * 0.66 < end_resolve:
                    add(buf, safe_hit(hh, vel=0.14), bt + beat * 0.66, gain=0.07, pan=0.24)
        if piano:
            for off in (0.0, beat * 1.66, beat * 3.0):
                if t + off < end_resolve:
                    for p in comp:
                        add(buf, safe_note(piano, p, beat * 0.85, vel=0.26 * en), t + off, gain=0.15, pan=-0.22)
        else:
            for off in (0.0, beat * 1.66, beat * 3.0):
                if t + off < end_resolve:
                    for p in comp:
                        add(buf, safe_pluck('nylon_guitar', p, beat * 0.85, vel=0.28 * en), t + off, gain=0.14, pan=-0.20)
        if snare and t + beat * 3 < end_resolve:
            add(buf, safe_hit(snare, vel=0.22), t + beat * 3, gain=0.10, pan=0.1)
        if lead and bar_idx % 2 == 0 and t + beat * 2.2 < end_resolve:
            add(buf, safe_note(lead, mel, beat * 1.8, vel=0.34 * en, attack=0.08, release=0.25), t + beat * 0.5, gain=0.18, pan=0.24)
        t += bar
        bar_idx += 1

    if piano:
        for p in ['Bb2', 'D3', 'F3', 'Bb3']:
            add(buf, safe_note(piano, p, 1.8, vel=0.30), end_resolve, gain=0.16, pan=0.0)
    add_shot_accents(buf, cuts, climax_t, 'vintage_jazz')
    apply_dramatic_breath(buf, sw)
    return buf, 0.18, 0.8


def compose_suspense(dur, shots, rng):
    """Dark atmospheric 64 BPM suspense/horror/thermal underscore: tremolo strings + deep drone + glass/bowed vibes."""
    trem = first_sample('violins_trem', 'violins')
    drone = first_sample('organ_pedal', 'contrabass', 'cellos')
    bell = first_sample('vibraphone_bowed', 'glass', 'tubular_bells', 'vibraphone')
    kick = first_sample('bass_drum', 'gran_cassa')
    cuts, climax_t, sw = extract_story_arc(dur, shots)

    n = int(round((dur + 2.8) * SR))
    buf = np.zeros((n, 2), dtype=np.float32)
    beat = 60.0 / 64.0
    bar = beat * 4.0
    end_resolve = max(0.0, dur - 1.6)

    t, bar_idx = 0.08, 0
    roots = ['F1', 'F1', 'Db1', 'C1']
    highs = ['C5', 'Db5', 'G4', 'Ab4']
    while t < end_resolve:
        en = energy_at(t, dur, climax_t)
        r = roots[bar_idx % len(roots)]
        if drone:
            add(buf, lp(safe_note(drone, r, bar * 1.15, vel=0.36 * en, attack=0.8, release=0.9), 420), t, gain=0.28, pan=0.0)
        else:
            add(buf, lp(safe_pluck('upright_bass_pizz', r, bar * 1.1, vel=0.42 * en), 420), t, gain=0.26, pan=0.0)
        if trem:
            add(buf, safe_note(trem, highs[bar_idx % len(highs)], bar * 1.05, vel=0.24 * en, attack=0.9, release=0.9), t + 0.2, gain=0.15, pan=0.28 if bar_idx % 2 else -0.28)
        elif not bell:
            add(buf, safe_pluck('harp', highs[bar_idx % len(highs)], bar * 0.9, vel=0.24 * en), t + beat, gain=0.15, pan=0.24 if bar_idx % 2 else -0.24)
        if bell and bar_idx % 2 == 1:
            add(buf, safe_note(bell, highs[bar_idx % len(highs)], 2.4, vel=0.28 * en), t + beat * 1.5, gain=0.16, pan=-0.22)
        if kick:
            add(buf, lp(safe_hit(kick, vel=0.32 * en), 240), t, gain=0.22, pan=0.0)
            if t + 0.34 < end_resolve:
                add(buf, lp(safe_hit(kick, vel=0.22 * en), 220), t + 0.34, gain=0.16, pan=0.0)
        t += bar
        bar_idx += 1

    add_shot_accents(buf, cuts, climax_t, 'suspense')
    apply_dramatic_breath(buf, sw)
    return buf, 0.36, 1.9


def compose_whimsical(dur, shots, rng):
    """Playful 102 BPM storybook/toy/diorama underscore: ukulele + glockenspiel/kalimba + pizzicato cello."""
    uke = first_sample('ukulele', 'guitar_nylon')
    glock = first_sample('glockenspiel', 'kalimba', 'marimba')
    pizz = first_sample('cellos_pizz', 'jazz_bass')
    tri = first_sample('triangle', 'shaker')
    cuts, climax_t, sw = extract_story_arc(dur, shots)

    n = int(round((dur + 2.3) * SR))
    buf = np.zeros((n, 2), dtype=np.float32)
    chords = [
        ('G2', ['G3', 'B3', 'D4'], ['G4', 'B4', 'D5']),
        ('E2', ['E3', 'G3', 'B3'], ['E4', 'G4', 'B4']),
        ('C2', ['C3', 'E3', 'G3'], ['C4', 'E4', 'G4']),
        ('D2', ['D3', 'F#3', 'A3'], ['D4', 'F#4', 'A4']),
    ]
    beat = 60.0 / 102.0
    bar = beat * 4.0
    end_resolve = max(0.0, dur - 1.5)

    t, bar_idx = 0.06, 0
    while t < end_resolve:
        root_n, mid, hi = chords[bar_idx % len(chords)]
        en = energy_at(t, dur, climax_t)
        for b in range(4):
            bt = t + b * beat
            if bt >= end_resolve:
                break
            if uke:
                for k, p in enumerate(mid):
                    add(buf, safe_note(uke, p, beat * 0.9, vel=0.30 * en), bt + k * 0.02, gain=0.16, pan=-0.22)
            else:
                add(buf, safe_pluck('music_box', mid[b % 3], beat * 1.1, vel=0.35), bt, gain=0.18, pan=-0.18)
            if glock and b in (0, 2):
                add(buf, safe_note(glock, hi[(bar_idx + b) % 3], beat * 1.4, vel=0.28 * en), bt + beat * 0.5, gain=0.14, pan=0.26)
        if pizz:
            add(buf, safe_note(pizz, root_n, beat * 1.8, vel=0.45 * en), t, gain=0.24, pan=-0.06)
            if t + beat * 2 < end_resolve:
                add(buf, safe_note(pizz, root_n, beat * 1.4, vel=0.38 * en), t + beat * 2, gain=0.19, pan=-0.06)
        if tri and bar_idx % 2 == 1 and t + beat * 3 < end_resolve:
            add(buf, safe_hit(tri, vel=0.20), t + beat * 3, gain=0.09, pan=0.30)
        t += bar
        bar_idx += 1

    if glock:
        add(buf, safe_note(glock, 'G5', 1.8, vel=0.30), end_resolve, gain=0.16, pan=0.15)
    add_shot_accents(buf, cuts, climax_t, 'whimsical')
    apply_dramatic_breath(buf, sw)
    return buf, 0.22, 1.0


def compose_retro_game(dur, shots, rng):
    """Upbeat 124 BPM pixel/game underscore: xylophone/harpsichord arps + electric bass + crisp snare/claps."""
    lead = first_sample('xylophone', 'harpsichord', 'marimba')
    bass = first_sample('electric_bass', 'jazz_bass', 'cellos_pizz')
    kick = first_sample('bass_drum')
    snare = first_sample('snare', 'claps')
    cuts, climax_t, sw = extract_story_arc(dur, shots)

    n = int(round((dur + 2.2) * SR))
    buf = np.zeros((n, 2), dtype=np.float32)
    chords = [
        ('C2', ['C4', 'E4', 'G4', 'B4']),
        ('G1', ['G3', 'B3', 'D4', 'G4']),
        ('A1', ['A3', 'C4', 'E4', 'A4']),
        ('F1', ['F3', 'A3', 'C4', 'E4']),
    ]
    beat = 60.0 / 124.0
    bar = beat * 4.0
    end_resolve = max(0.0, dur - 1.4)

    t, bar_idx = 0.05, 0
    while t < end_resolve:
        root_n, arp = chords[bar_idx % len(chords)]
        en = energy_at(t, dur, climax_t)
        for st in range(8):
            nt = t + st * (beat * 0.5)
            if nt >= end_resolve:
                break
            if lead:
                add(buf, safe_note(lead, arp[st % 4], beat * 0.42, vel=0.34 * en), nt, gain=0.19, pan=-0.2 + 0.12 * (st % 4))
            else:
                add(buf, safe_pluck('banjo', arp[st % 4], beat * 0.5, vel=0.34), nt, gain=0.18, pan=0.0)
        if bass:
            for b in (0, 2):
                if t + b * beat < end_resolve:
                    add(buf, safe_note(bass, root_n, beat * 1.4, vel=0.50 * en), t + b * beat, gain=0.25, pan=0.0)
        if kick:
            for b in (0, 2):
                if t + b * beat < end_resolve:
                    add(buf, safe_hit(kick, vel=0.44 * en), t + b * beat, gain=0.22, pan=0.0)
        if snare:
            for b in (1, 3):
                if t + b * beat < end_resolve:
                    add(buf, safe_hit(snare, vel=0.32 * en), t + b * beat, gain=0.14, pan=0.08)
        t += bar
        bar_idx += 1

    add_shot_accents(buf, cuts, climax_t, 'retro_game')
    apply_dramatic_breath(buf, sw)
    return buf, 0.16, 0.65


def compose_baroque(dur, shots, rng):
    """Chamber 84 BPM engraving/gilded/stained-glass underscore: harpsichord + cellos/violins + oboe/organ."""
    harp_ch = first_sample('harpsichord', 'piano')
    cellos = first_sample('cellos')
    violins = first_sample('violins')
    oboe = first_sample('oboe', 'flute')
    cuts, climax_t, sw = extract_story_arc(dur, shots)

    n = int(round((dur + 2.5) * SR))
    buf = np.zeros((n, 2), dtype=np.float32)
    chords = [
        ('D2', ['D3', 'F3', 'A3', 'D4'], 'A4'),
        ('Bb1', ['Bb2', 'D3', 'F3', 'Bb3'], 'G4'),
        ('G2', ['G2', 'Bb2', 'D3', 'G3'], 'F4'),
        ('A1', ['A2', 'C#3', 'E3', 'A3'], 'E4'),
    ]
    beat = 60.0 / 84.0
    bar = beat * 4.0
    end_resolve = max(0.0, dur - 1.6)

    t, bar_idx = 0.08, 0
    while t < end_resolve:
        root_n, chord, mel = chords[bar_idx % len(chords)]
        en = energy_at(t, dur, climax_t)
        if harp_ch:
            for st in range(8):
                nt = t + st * (beat * 0.5)
                if nt >= end_resolve:
                    break
                add(buf, safe_note(harp_ch, chord[st % 4], beat * 0.75, vel=0.30 * en), nt, gain=0.17, pan=-0.22)
        else:
            for st in range(8):
                nt = t + st * (beat * 0.5)
                if nt >= end_resolve:
                    break
                add(buf, safe_pluck('harp', chord[st % 4], beat * 0.85, vel=0.30 * en), nt, gain=0.17, pan=-0.22)
        if cellos:
            add(buf, safe_note(cellos, root_n, bar * 1.0, vel=0.34 * en, attack=0.35, release=0.5), t, gain=0.22, pan=-0.16)
        else:
            add(buf, safe_pluck('upright_bass_pizz', root_n, bar * 0.9, vel=0.40 * en), t, gain=0.22, pan=-0.16)
        if violins:
            add(buf, safe_note(violins, chord[-1], bar * 0.9, vel=0.26 * en, attack=0.45, release=0.6), t + 0.1, gain=0.15, pan=0.26)
        if oboe and bar_idx % 2 == 0 and t + beat * 2.5 < end_resolve:
            add(buf, safe_note(oboe, mel, beat * 2.1, vel=0.28 * en, attack=0.15, release=0.35), t + beat, gain=0.15, pan=0.14)
        t += bar
        bar_idx += 1

    if cellos:
        add(buf, safe_note(cellos, 'D2', 2.2, vel=0.32, attack=0.3, release=0.8), end_resolve, gain=0.22, pan=0.0)
    add_shot_accents(buf, cuts, climax_t, 'baroque')
    apply_dramatic_breath(buf, sw)
    return buf, 0.28, 1.3


def compose_lofi_warm(dur, shots, rng):
    """Cozy 80 BPM watercolor/urban-sketch underscore: felt upright piano + vibraphone + nylon guitar + cajon."""
    piano = first_sample('upright', 'piano')
    vibes = first_sample('vibraphone', 'marimba')
    guitar = first_sample('guitar_nylon')
    bass = first_sample('jazz_bass', 'contrabass_pizz')
    cajon = first_sample('cajon', 'frame_drum')
    shaker = first_sample('shaker', 'hihat')
    cuts, climax_t, sw = extract_story_arc(dur, shots)

    n = int(round((dur + 2.4) * SR))
    buf = np.zeros((n, 2), dtype=np.float32)
    chords = [
        ('F2', ['F3', 'A3', 'C4', 'E4']),
        ('D2', ['D3', 'F3', 'A3', 'C4']),
        ('G2', ['G3', 'Bb3', 'D4', 'F4']),
        ('C2', ['C3', 'E3', 'G3', 'Bb3']),
    ]
    beat = 60.0 / 80.0
    bar = beat * 4.0
    end_resolve = max(0.0, dur - 1.55)

    t, bar_idx = 0.08, 0
    while t < end_resolve:
        root_n, chord = chords[bar_idx % len(chords)]
        en = energy_at(t, dur, climax_t)
        if piano:
            for k, p in enumerate(chord):
                add(buf, felt_piano_note(piano, p, bar * 0.92, vel=0.27 * en), t + k * 0.055, gain=0.18, pan=-0.22)
        if vibes and bar_idx % 2 == 1:
            add(buf, safe_note(vibes, chord[-1], beat * 2.2, vel=0.26 * en), t + beat * 1.5, gain=0.15, pan=0.26)
        if guitar:
            for st in (0, 1.5, 2.5, 3.5):
                if t + st * beat < end_resolve:
                    add(buf, safe_note(guitar, chord[int(st) % 4], beat * 1.3, vel=0.28 * en), t + st * beat, gain=0.17, pan=0.20)
        elif not piano:
            for st in (0, 1.5, 2.5, 3.5):
                if t + st * beat < end_resolve:
                    add(buf, safe_pluck('nylon_guitar', chord[int(st) % 4], beat * 1.4, vel=0.30 * en), t + st * beat, gain=0.19, pan=0.18)
        if bass:
            add(buf, safe_note(bass, root_n, bar * 0.85, vel=0.44 * en), t, gain=0.24, pan=-0.06)
        else:
            add(buf, safe_pluck('upright_bass_pizz', root_n, bar * 0.85, vel=0.42 * en), t, gain=0.24, pan=-0.06)
        if cajon and bar_idx >= 1:
            add(buf, lp(safe_hit(cajon, vel=0.28 * en), 750), t, gain=0.14, pan=0.0)
            if t + beat * 2 < end_resolve:
                add(buf, lp(safe_hit(cajon, vel=0.22 * en), 950), t + beat * 2, gain=0.12, pan=0.04)
        if shaker and bar_idx >= 1:
            for b in range(4):
                if t + (b + 0.5) * beat < end_resolve:
                    add(buf, safe_hit(shaker, vel=0.16), t + (b + 0.5) * beat, gain=0.06, pan=0.28)
        t += bar
        bar_idx += 1

    if piano:
        for k, p in enumerate(['F2', 'F3', 'A3', 'C4', 'E4']):
            add(buf, felt_piano_note(piano, p, 2.2, vel=0.24), end_resolve + k * 0.06, gain=0.17, pan=0.0)
    add_shot_accents(buf, cuts, climax_t, 'lofi_warm')
    apply_dramatic_breath(buf, sw)
    return buf, 0.24, 1.1


PALETTES = {
    'explainer': compose_explainer,
    'cinematic': compose_cinematic,
    'eastern': compose_eastern,
    'modern': compose_modern,
    'action': compose_action,
    'news': compose_news,
    'vintage_jazz': compose_vintage_jazz,
    'suspense': compose_suspense,
    'whimsical': compose_whimsical,
    'retro_game': compose_retro_game,
    'baroque': compose_baroque,
    'lofi_warm': compose_lofi_warm,
}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('meta_json')
    ap.add_argument('out_wav')
    ap.add_argument('--style', default='')
    ap.add_argument('--palette', default='')
    ap.add_argument('--credits', default='')
    ap.add_argument('--story', action='store_true', help='develop an original sampled phrase to the story beats')
    a = ap.parse_args()

    with open(a.meta_json, encoding='utf-8') as meta_file:
        meta = json.load(meta_file)
    dur = max(1.0, float(meta.get('totalDuration') or 20.0))
    shots = meta.get('shots') or []
    style = a.style or meta.get('style') or ''
    explicit_pal = a.palette or meta.get('musicPalette') or ''
    palette = pick_palette(style, explicit_pal)

    if a.story and not explicit_pal and 'cozy' in style.lower():
        palette = 'lofi_warm'
    seed_input = f'{style}:{palette}:{round(dur, 1)}:{len(shots)}'
    if a.story:
        seed_input = json.dumps([style, palette, meta.get('scoreSeed') or [s.get('title') or s.get('visual') for s in shots]], ensure_ascii=False)
    seed = int(hashlib.sha1(seed_input.encode()).hexdigest()[:8], 16)
    rng = np.random.default_rng(seed)

    sections = story_score.story_sections(dur, shots) if a.story else []
    silent_by_design = bool(sections) and not any(
        beat != 'mute' and end - start > (.22 if start == 0 else .15)
        for start, end, beat in sections
    )
    performance = None
    score_mode = 'legacy'
    if silent_by_design:
        performance = (np.zeros((int(round(dur * SR)), 2), dtype=np.float32), 0, 0)
        score_mode = 'mute'
    elif a.story:
        S.ensure(story_score.ARRANGEMENTS[palette].instruments())
        performance = story_score.compose(palette, dur, sections, rng, first_sample, safe_note, safe_hit)
        if performance is None:
            raise RuntimeError(f'Sampled performance unavailable for {palette}. Install the Studio instrument pack or choose another palette.')
        score_mode = 'story'
    buf, wet, rt60 = performance if performance is not None else PALETTES[palette](dur, shots, rng)
    if not a.story and float(np.sqrt(np.mean(buf ** 2))) <= 1e-6:
        print(f'studio_score: palette={palette} produced silence (missing samples), falling back to explainer pluck', file=sys.stderr, flush=True)
        buf, wet, rt60 = compose_explainer(dur, shots, rng)

    # Trim exact duration, add natural room convolution reverb, and master with Pedalboard / voice-pocket EQ
    n_out = int(round(dur * SR))
    buf = buf[:n_out]
    if len(buf) < n_out:
        buf = np.vstack([buf, np.zeros((n_out - len(buf), 2), dtype=np.float32)])

    try:
        room_size = float(np.clip((float(rt60) - 0.4) / 3.0, 0.0, 1.0))
        if wet:
            buf = S.room(buf, size=room_size, mix=float(wet), predelay=0.015)
    except Exception as e:
        print(f'studio_score: room reverb skipped: {e}', file=sys.stderr, flush=True)

    buf = master_bgm(buf, palette)

    # Normalize BEFORE fading with a safe max-gain cap so sparse/short tracks never clip
    rms = float(np.sqrt(np.mean(buf ** 2))) if len(buf) else 0.0
    if rms > 1e-6:
        buf = buf * min(6.0, 0.125 / rms)
    fi = min(0.45, dur * 0.18)
    fo = min(1.35, dur * 0.25)
    if a.story:
        story_score.apply_story_space(buf, sections)
        fi = min(.12, fi)
        fo = min(.4, fo)
    buf = apply_fade(buf, fi=fi, fo=fo)
    # Stereo-linked peak limiting so L/R stereo image never shifts
    mono_env = np.maximum(np.abs(buf[:, 0]), np.abs(buf[:, 1]))
    lim_mono = limit(mono_env, 0.88)
    gain_curve = np.where(mono_env > 1e-9, lim_mono / np.maximum(mono_env, 1e-9), 1.0).astype(np.float32)
    out = (buf * gain_curve[:, None]).astype(np.float32)

    os.makedirs(os.path.dirname(os.path.abspath(a.out_wav)), exist_ok=True)
    sf.write(a.out_wav, out, SR, subtype='FLOAT' if a.story else 'PCM_16')

    # Emit mandatory CC-BY attribution credits whenever sampled instruments were used
    if a.credits and hasattr(S, 'credits') and _USED_INSTS:
        try:
            cred = S.credits(sorted(_USED_INSTS))
            text = '\n'.join(cred) if isinstance(cred, (list, tuple)) else str(cred or '')
            if text.strip():
                with open(a.credits, 'w', encoding='utf-8') as cf:
                    cf.write(text.strip() + '\n')
        except Exception:
            pass

    print(
        f'studio_score: mode={score_mode} palette={palette} dur={dur:.2f}s shots={len(shots)} '
        f'(piano={has_sample("piano")} cellos={has_sample("cellos")} bass={has_sample("jazz_bass")} '
        f'marimba={has_sample("marimba")} drums={has_sample("bass_drum")})',
        flush=True,
    )
    if sections:
        print('studio_score: cues=' + ' '.join(f'{start:.2f}:{beat}' for start, _, beat in sections), flush=True)


if __name__ == '__main__':
    main()
