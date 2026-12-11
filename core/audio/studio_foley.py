"""Render local Foley and continuous ambiences for Studio's story audio mode."""

import argparse
import json
import math
from collections import Counter
from functools import lru_cache
from pathlib import Path
import re

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

from core.audio import sfx

BANK = Path(__file__).with_name('foley-recordings')
SR = sfx.SR
IMPACTS = {'thump', 'thud', 'hit', 'impact', 'crash', 'knock', 'clack'}
FOOTFALLS = {'step', 'footstep'}
RECORDINGS = {
    'paper': 'paper', 'paper_flip': 'paper', 'paper_rustle': 'paper', 'page_wipe': 'paper',
    'latch': 'latch', 'crank': 'crank', 'metal_impact': 'metal_impact',
    'wood_knock': 'wood_knock',
    'ding': 'ding', 'chime': 'chime', 'bell': 'bell',
}
STYLIZED = {
    'whoosh': sfx.whoosh, 'swoosh': sfx.whoosh, 'riser': lambda: sfx.whoosh(.75, f0=180, f1=1900),
    'click': sfx.click, 'shutter': lambda: sfx.click(1800), 'clack': sfx.clack, 'snap': sfx.clack,
    'pop': sfx.pop, 'thump': sfx.thump, 'thud': sfx.thump, 'hit': sfx.thump, 'impact': sfx.thump,
    'boom': lambda: sfx.thump(1.0, 48), 'crash': sfx.crash, 'creak': sfx.creak,
    'beep': sfx.quindar, 'quindar': sfx.quindar, 'step': sfx.step, 'footstep': sfx.step,
    'ignite': sfx.ignite, 'fire': sfx.ignite, 'spark': sfx.ignite, 'rumble': sfx.rumble,
    'roar': lambda: sfx.roar(1.2), 'heartbeat': sfx.heartbeat,
}
ROOMS = {
    'rain': ('rain', .72, 0),
    'rain-inside': ('rain', .36, 950),
    'wind': ('wind', .55, 0),
    'night': ('night', .56, 0),
    'room': ('room', .44, 0),
}
DISTANCE = {
    'near': (1.0, 0, 1.0),
    'mid': (.76, 6700, .82),
    'far': (.43, 3100, .56),
}
AMBIENCE_PATTERNS = (
    ('rain', r'(?<![a-z])(?:rain|rainy|drizzle|storm|thunder)(?![a-z])|ฝน|พายุ'),
    ('room', r'\b(?:interior|indoors|room|hallway|workshop)\b|ภายใน|ในห้อง|ทางเดินอาคาร'),
    ('night', r'\b(?:night|dusk|midnight|crickets)\b|กลางคืน|ยามค่ำ|ราตรี|จิ้งหรีด'),
    ('wind', r'\b(?:wind|windy|breeze|forest|meadow|outdoors)\b|ลมพัด|สายลม|ป่า|ทุ่ง'),
)
MATERIAL_PATTERNS = (
    ('wood', r'\b(?:wooden floor|wooden board|wooden stair|wooden bridge|floorboards)\w*|พื้นไม้|สะพานไม้|บันไดไม้'),
    ('gravel', r'\bgravel\b|กรวด'),
    ('leaves', r'\b(?:dry leaves|leaf litter)\b|ใบไม้แห้ง'),
    ('stone', r'\b(?:stone floor|stone steps|cobblestone)\w*|พื้นหิน|บันไดหิน'),
    ('mud', r'\bmud(?:dy)?\b|โคลน'),
    ('metal', r'\b(?:metal (?:stairs|door|floor)|steel (?:stairs|door|floor))\w*|บันไดเหล็ก|ประตูเหล็ก|พื้นเหล็ก'),
)


def value(raw, default=0):
    try:
        number = float(raw)
    except (ValueError, TypeError):
        return default
    return number if math.isfinite(number) else default


@lru_cache(maxsize=48)
def recording(file):
    clip, rate = sf.read(BANK / file, dtype='float32', always_2d=True)
    if rate != SR or clip.shape[1] not in (1, 2) or not clip.size:
        raise ValueError(f'invalid bank recording: {file}')
    return clip


def lowpass(clip, hz):
    return sosfilt(butter(2, hz, 'low', fs=SR, output='sos'), clip, axis=0).astype(np.float32)


def clip_name(kind, material):
    if kind in FOOTFALLS and material:
        return f'step_{material}'
    if material == 'paper' and kind in ('flip', 'rustle', 'swish'):
        return 'paper'
    if kind in IMPACTS:
        return {'wood': 'wood_knock', 'metal': 'metal_impact'}.get(material, RECORDINGS.get(kind))
    return RECORDINGS.get(kind)


def infer_ambience(shot, previous):
    explicit = shot.get('ambience', '')
    if explicit == 'silence':
        return ''
    if explicit in ROOMS:
        return explicit
    if shot.get('visualType') == 'video' and shot.get('clipAudioMode') == 'keep':
        return ''
    description = str(shot.get('visual', '')).lower()
    room = next((key for key, pattern in AMBIENCE_PATTERNS if re.search(pattern, description)), '')
    if room == 'rain' and re.search(AMBIENCE_PATTERNS[1][1], description):
        return 'rain-inside'
    return room or previous


def ambience_spans(shots, duration):
    spans = []
    previous = ''
    for shot in shots:
        start = max(0, round(value(shot.get('start')) * SR))
        end = min(round(duration * SR), round(value(shot.get('end'), value(shot.get('start')) + value(shot.get('seconds'))) * SR))
        if end <= start:
            continue
        if spans and start > spans[-1][1] + round(.02 * SR):
            previous = ''
        room = infer_ambience(shot, previous)
        previous = room
        if spans and spans[-1][2] == room and abs(spans[-1][1] - start) <= round(.02 * SR):
            spans[-1] = (spans[-1][0], end, room)
        else:
            spans.append((start, end, room))
    return spans


@lru_cache(maxsize=8)
def ambience_loop(file, cutoff):
    clip = recording(file)
    if cutoff:
        clip = lowpass(clip, cutoff)
    # Rotate the loop so it starts at the crossfade and joins the unchanged body continuously.
    n = min(round(.75 * SR), len(clip) // 4)
    x = np.linspace(0, 1, n, dtype=np.float32)[:, None]
    return np.concatenate((clip[-n:] * (1 - x) + clip[:n] * x, clip[n:-n]))


def lay_ambiences(buf, shots, duration, bank):
    count = 0
    prior_source = ''
    prior_end = -SR
    origin = 0
    spans = ambience_spans(shots, duration)
    for i, (start, end, room) in enumerate(spans):
        if not room:
            prior_source = ''
            continue
        source, gain, cutoff = ROOMS[room]
        loop = ambience_loop(bank[source][0]['file'], cutoff)
        if source != prior_source or abs(prior_end - start) > round(.02 * SR):
            origin = start
        prior_source, prior_end = source, end
        fade = min(round(.60 * SR), max(1, (end - start) // 2))
        left = spans[i - 1] if i else None
        right = spans[i + 1] if i + 1 < len(spans) else None
        join_left = min(fade, (left[1] - left[0]) // 2) if left and left[2] and left[1] == start else 0
        join_right = min(fade, (right[1] - right[0]) // 2) if right and right[2] and right[0] == end else 0
        lo, hi = start - join_left, end + join_right
        attack = np.linspace(0, 1, max(1, 2 * join_left or fade), dtype=np.float32)[:, None]
        release = np.linspace(1, 0, max(1, 2 * join_right or fade), dtype=np.float32)[:, None]
        cursor = lo
        while cursor < hi:
            offset = (cursor - origin) % len(loop)
            length = min(len(loop) - offset, hi - cursor)
            part = loop[offset:offset + length] * gain
            fade_in_length = min(length, len(attack) - (cursor - lo))
            if fade_in_length > 0:
                part[:fade_in_length] *= attack[cursor - lo:cursor - lo + fade_in_length]
            fade_out_start = max(cursor, hi - len(release))
            fade_out_length = cursor + length - fade_out_start
            if fade_out_length > 0:
                part[-fade_out_length:] *= release[fade_out_start - hi + len(release):fade_out_start - hi + len(release) + fade_out_length]
            buf[cursor:cursor + length] += part
            cursor += length
        count += 1
    return count


def render(payload, duration):
    manifest = json.loads((BANK / 'bank.json').read_text(encoding='utf-8'))
    bank = manifest['groups']
    units = int(round(duration * SR))
    buf = np.zeros((units, 2), dtype=np.float32)
    key = None
    variants = Counter()
    unsupported = Counter()
    counts = Counter()
    shots = payload.get('shots', [])
    events = sorted((ev for ev in payload.get('events', []) if isinstance(ev, dict)),
                    key=lambda ev: value(ev.get('t'), -1))

    for event in events:
        at = value(event.get('t'), -1)
        if not 0 <= at < duration or event.get('autoTransition') is True or event.get('autoCue') is True:
            continue
        kind = str(event.get('type') or '').lower().strip().replace('-', '_')
        if kind in ('silence', 'silence_start', 'silence_end'):
            continue
        material = str(event.get('material') or '').lower()
        if not material and kind in FOOTFALLS | IMPACTS:
            shot = next((sh for sh in reversed(shots) if value(sh.get('start')) <= at), {})
            text = str(shot.get('visual', '')).lower()
            material = next((key for key, pattern in MATERIAL_PATTERNS if re.search(pattern, text)), '')
        group = clip_name(kind, material)
        takes = bank.get(group)
        if takes:
            take = takes[variants[group] % len(takes)]
            variants[group] += 1
            clip = recording(take['file'])
            anchor = float(take['anchor'])
            counts['recorded'] += 1
        elif kind in STYLIZED and not group and not material:
            clip = np.asarray(STYLIZED[kind](), dtype=np.float32).reshape(-1, 1)
            anchor = 0
            counts['designed'] += 1
        else:
            unsupported[f'{kind or "unnamed"}/{material}' if material else (kind or 'unnamed')] += 1
            continue

        distance = str(event.get('distance') or 'near').lower()
        factor, cutoff, width = DISTANCE.get(distance, DISTANCE['near'])
        gain = float(np.clip(value(event.get('gain'), .32), 0, 1.0)) * factor
        pan = float(np.clip(value(event.get('pan')), -.95, .95))
        processed = lowpass(clip, cutoff) if cutoff else clip
        if processed.shape[1] == 2 and width < 1:
            center = processed.mean(axis=1, keepdims=True)
            processed = center + (processed - center) * width
        if processed.shape[1] == 2:
            processed = processed * np.array([min(1.0, (1 - pan)**.5), min(1.0, (1 + pan)**.5)], dtype=np.float32)
        sfx.add(buf, processed, at - anchor, gain=gain, pan=pan)
        if event.get('accent') is True and gain > 0:
            if key is None:
                key = np.zeros_like(buf)
            sfx.add(key, processed, at - anchor, gain=gain, pan=pan)

    counts['ambience'] = lay_ambiences(buf, shots, duration, bank)
    # Keep the spatial balance even when several events overlap at the same frame.
    peak = float(np.max(np.abs(buf), initial=0))
    if peak > .85:
        buf *= .85 / peak
    return buf, key, counts, unsupported


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('payload')
    parser.add_argument('duration', type=float)
    parser.add_argument('out')
    parser.add_argument('--key')
    args = parser.parse_args()
    if not math.isfinite(args.duration) or not 0 < args.duration <= 650:
        parser.error('duration outside Studio range')
    payload = json.loads(Path(args.payload).read_text(encoding='utf-8'))
    buf, key, counts, unsupported = render(payload, args.duration)
    print(f'Foley: {counts["recorded"]} recorded cues, {counts["designed"]} designed cues, {counts["ambience"]} continuous ambience spans')
    if unsupported:
        print('Foley: no matching recording or designed effect for ' + ', '.join(
            f'{name} ({count})' for name, count in unsupported.most_common(16)))
    if not np.any(buf):
        return
    sf.write(args.out, buf, SR, subtype='FLOAT')
    if args.key and key is not None and np.any(key):
        sf.write(args.key, key, SR, subtype='FLOAT')


if __name__ == '__main__':
    main()
