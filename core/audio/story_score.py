"""Phrase-based automatic score for Studio, performed with the installed instrument samples."""

import re
from dataclasses import dataclass

import numpy as np

from core.audio.sfx import SR, add


@dataclass(frozen=True)
class Arrangement:
    bpm: int
    mode: str
    lead: tuple
    harmony: tuple
    bass: tuple
    motif: tuple
    rhythm: tuple
    progression: tuple
    wet: float = .22
    rt60: float = 1.2
    pulse: str = ''

    def instruments(self):
        return [part for part in (self.lead[0], self.harmony[0], self.bass[0], self.pulse) if part]


# Motifs are scale degrees. The response and the cadence develop the same four notes.
ARRANGEMENTS = {
    'explainer': Arrangement(104, 'major', ('marimba', 'piano'), ('guitar_nylon', 'upright'), ('cellos_pizz',), (0, 2, 4, 3), (0, .75, 1.5, 2.5), (0, 3, 1, 4)),
    'cinematic': Arrangement(76, 'minor', ('piano', 'upright'), ('cellos', 'violas'), ('contrabass', 'cellos'), (0, 2, 4, 6), (0, 1, 1.75, 3), (0, 5, 3, 4), .31, 1.9),
    'eastern': Arrangement(86, 'pentatonic', ('dan_tranh', 'harp'), ('erhu', 'flute'), ('cellos',), (0, 2, 3, 4), (0, .75, 2, 2.75), (0, 3, 1, 4), .24, 1.6),
    'modern': Arrangement(112, 'dorian', ('vibraphone', 'electric_guitar'), ('electric_guitar', 'piano'), ('electric_bass', 'jazz_bass'), (0, 3, 2, 4), (0, .5, 1.75, 2.5), (0, 3, 1, 4), .15, .9, 'cajon'),
    'action': Arrangement(132, 'minor', ('violins_spic', 'horn'), ('horn', 'violas'), ('cellos_spic', 'cellos'), (0, 4, 3, 6), (0, .5, 1.25, 2), (0, 5, 0, 4), .24, 1.5, 'bass_drum'),
    'news': Arrangement(118, 'dorian', ('marimba', 'vibraphone'), ('piano', 'guitar_nylon'), ('electric_bass',), (0, 4, 2, 3), (0, .5, 1.5, 2.75), (0, 1, 3, 4), .12, .8, 'woodblock'),
    'vintage_jazz': Arrangement(110, 'dorian', ('trumpet_mute', 'tenor_sax'), ('honky_tonk', 'upright'), ('jazz_bass',), (0, 2, 5, 4), (0, .67, 1.67, 2.67), (0, 3, 1, 4), .18, 1.1, 'hihat'),
    'suspense': Arrangement(64, 'minor', ('violin', 'vibraphone_bowed'), ('violins_trem', 'violas'), ('contrabass', 'cellos'), (0, 1, 4, 2), (0, .85, 2.15, 3), (0, 1, 5, 4), .29, 2.1),
    'whimsical': Arrangement(96, 'major', ('glockenspiel', 'kalimba'), ('ukulele', 'guitar_nylon'), ('cellos_pizz',), (0, 2, 5, 4), (0, .5, 1.25, 2.25), (0, 3, 5, 4), .20, 1.1),
    'retro_game': Arrangement(116, 'major', ('xylophone', 'marimba'), ('harpsichord', 'piano'), ('electric_bass',), (0, 4, 5, 2), (0, .5, 1, 2.25), (0, 5, 3, 4), .16, .9, 'cajon'),
    'baroque': Arrangement(88, 'minor', ('harpsichord', 'harp'), ('oboe', 'violas'), ('cellos',), (0, 4, 3, 2), (0, 1, 1.5, 2.75), (0, 3, 5, 4), .27, 1.6),
    'lofi_warm': Arrangement(80, 'major', ('upright', 'piano'), ('guitar_nylon', 'vibraphone'), ('cellos_pizz', 'jazz_bass'), (0, 2, 1, 4), (0, .75, 1.75, 2.75), (0, 5, 3, 4), .20, 1.0),
}
SCALES = {
    'major': (0, 2, 4, 5, 7, 9, 11),
    'minor': (0, 2, 3, 5, 7, 8, 10),
    'dorian': (0, 2, 3, 5, 7, 9, 10),
    'pentatonic': (0, 2, 4, 7, 9),
}
BEATS = ('open', 'build', 'hold', 'reveal', 'resolve', 'mute')
MOODS = (
    ('reveal', r'climax|reveal|twist|turning point|เฉลย|เปิดเผย|จุดพลิก|ไคลแมกซ์'),
    ('hold', r'hold|waiting|hesitant|uneasy|pause|ชะงัก|ลังเล|ลุ้น|หยุดนิ่ง'),
    ('resolve', r'resolve|resolution|relief|aftermath|outro|คลี่คลาย|โล่งใจ|บทส่งท้าย'),
    ('build', r'tense|rising|chase|urgent|action|tension|ไล่ล่า|เร่ง|กดดัน|ตึงเครียด'),
)
TEMPO = {'open': .94, 'build': 1.10, 'hold': .82, 'reveal': 1.0, 'resolve': .88}
ENERGY = {'open': .71, 'build': .92, 'hold': .54, 'reveal': 1.0, 'resolve': .70}


def story_sections(duration, shots):
    """Only marked story changes alter the arrangement. Ordinary picture cuts leave it running."""
    anchors = {0.0: 'open'}
    for shot in shots:
        try:
            start = float(shot.get('start', 0))
        except (ValueError, TypeError):
            continue
        if not 0 <= start < duration:
            continue
        beat = shot.get('scoreBeat')
        if beat not in BEATS:
            beat = next((name for name, pattern in MOODS if re.search(pattern, str(shot.get('mood', '')).lower())), '')
        if beat:
            anchors[start] = beat
        elif anchors[max(anchors)] == 'mute':
            anchors[start] = 'open'

    if duration >= 8 and not any(beat in ('resolve', 'mute') for beat in anchors.values()):
        last = max(anchors)
        if duration - last >= 3.4:
            anchors[max(last + 1.2, duration - min(3.9, duration * .24))] = 'resolve'

    changes = []
    for start, beat in sorted(anchors.items()):
        if not changes or changes[-1][1] != beat:
            changes.append((start, beat))
    return [(start, changes[i + 1][0] if i + 1 < len(changes) else duration, beat)
            for i, (start, beat) in enumerate(changes)]


def compose(palette, duration, sections, rng, first_sample, note, hit):
    """Return a stereo performance or None if the installation lacks usable samples."""
    arr = ARRANGEMENTS[palette]
    lead = first_sample(*arr.lead, 'piano', 'upright')
    backing = first_sample(*arr.harmony)
    bass = first_sample(*arr.bass)
    pulse = first_sample(arr.pulse) if arr.pulse else None
    if not lead:
        return None
    buf = np.zeros((round(duration * SR), 2), dtype=np.float32)
    if all(beat == 'mute' for _, _, beat in sections):
        return buf, arr.wet, arr.rt60

    scale = SCALES[arr.mode]
    tonic = int(rng.choice((57, 58, 60, 62))) + (12 if palette == 'whimsical' else 0)
    if palette == 'suspense':
        tonic -= 5

    def pitch(degree, octave=0):
        turns, index = divmod(degree, len(scale))
        return tonic + scale[index] + 12 * (turns + octave)

    def play(instrument, degree, at, held, velocity, gain, pan=0, octave=0, attack=.003):
        if instrument and held >= .06:
            add(buf, note(instrument, pitch(degree, octave), held, vel=velocity, attack=attack),
                at, gain=gain, pan=pan)

    phrase = 0
    for start, end, beat in sections:
        if beat == 'mute' or end - start < .16:
            continue
        unit = 60 / (arr.bpm * TEMPO[beat])
        first_phrase = True
        cursor = start + (.07 if start == 0 else 0)
        while cursor < end - .15:
            length = end - cursor
            cadence = beat == 'resolve' and length < 4.65 * unit
            root = 0 if cadence else arr.progression[phrase % len(arr.progression)]
            motif = arr.motif
            if cadence:
                motif = (motif[2], motif[1], motif[0])
            elif beat == 'hold':
                motif = (motif[0], motif[1])
            elif beat == 'reveal' and first_phrase:
                motif = (motif[0], motif[2], motif[3], motif[0] + len(scale))
            elif phrase % 2:
                motif = (motif[0], motif[1], motif[3], motif[2])
            energy = ENERGY[beat]
            # Fit a recognisable fragment into a short beat and keep a breath between phrases.
            offsets = arr.rhythm[:len(motif)]
            spacing = min(unit, max(.12, (length - .1) / (offsets[-1] + .75)))
            shifted = root if not cadence and beat != 'reveal' and phrase % 2 else 0
            for i, (degree, offset) in enumerate(zip(motif, offsets)):
                lag = float(rng.uniform(-.018, .024)) if i else 0.0
                at = cursor + offset * spacing + lag
                next_offset = (offsets[i + 1] - offset) if i + 1 < len(offsets) else 1.0
                held = min(end - at, next_offset * spacing * .82 if i + 1 < len(offsets) else spacing * (1.55 if cadence else .88))
                velocity = (0.64 - .038 * i + (.09 if beat == 'reveal' and i == 0 else 0)
                            + float(rng.uniform(-.035, .035))) * energy
                play(lead, degree + shifted, at, held, velocity, .82, pan=-.07)

            if beat != 'hold':
                support_notes = (root, root + (1 if len(scale) == 5 else 2), root + (3 if len(scale) == 5 else 4))
                for i, degree in enumerate(support_notes):
                    at = cursor + i * .043 + .05
                    play(backing, degree, at, min(end - at, unit * (2.3 if cadence else 1.8)),
                         .43 * energy, .27, pan=.19 - i * .07, octave=-1, attack=.018)
                play(bass, root, cursor, min(end - cursor, unit * 2.1), .53 * energy, .43, pan=-.06, octave=-2)
            elif palette in ('suspense', 'cinematic'):
                play(backing, root, cursor, min(length, unit * 1.7), .32, .26, octave=-1, attack=.075)

            if pulse and beat in ('build', 'reveal'):
                for offset in (0, 1.5, 2.5):
                    at = cursor + offset * unit
                    if end - at >= .20:
                        add(buf, hit(pulse, vel=.37 if offset else .53), at, gain=.19, pan=.16)
            cursor += unit * (3.5 if beat in ('hold', 'build') else 4)
            phrase += 1
            first_phrase = False
    if not np.any(np.abs(buf) > 1e-7):
        return None
    return buf, arr.wet, arr.rt60


def apply_story_space(buf, sections):
    """Keep acoustic tails through normal cuts and move or clear sound for directed rests."""
    for start, end, beat in sections:
        if beat == 'reveal' and start > .45:
            lo, hi = max(0, round((start - .38) * SR)), round(start * SR)
            part = buf[lo:hi]
            if len(part) > 1:
                dip = np.sin(np.linspace(0, np.pi, len(part), dtype=np.float32)) ** 2
                part *= (1.0 - .80 * dip)[:, None]
        if beat == 'mute':
            lo, hi = round(start * SR), round(end * SR)
            lead = buf[max(0, lo - round(.105 * SR)):lo]
            tail = buf[hi:hi + round(.1 * SR)]
            lead *= np.linspace(1, 0, len(lead), dtype=np.float32)[:, None]
            buf[lo:hi] = 0
            tail *= np.linspace(0, 1, len(tail), dtype=np.float32)[:, None]
