"""edge-tts voice (Microsoft neural voices; Thai default, supports any edge-tts language):
    python core/tts/tts_th.py lines.json out_dir [--voice th-TH-PremwadeeNeural] [--rate +0%] [--pitch +0Hz]
lines.json = [{"id":..., "text":..., "voice":"th-TH-PremwadeeNeural", "rate":"+0%", "pitch":"+0Hz", "say":"..."}, ...]
  Voice shorthands: "female"/"premwadee" → th-TH-PremwadeeNeural, "male"/"niwat" → th-TH-NiwatNeural.
  "say" (optional) = the text actually sent to be spoken, default "text" (useful for Thai pronunciation of English terms/numbers while subtitles keep "text").
  Also accepts tts.py's "speed" (multiplier, e.g. 1.1 → +10%). Voice list: python -m edge_tts --list-voices
Output matches tts.py / tts_zh.py: out_dir/<id>.wav (24 kHz mono, silence trimmed) and out_dir/dur.json.
  MP3s are cached in out_dir/.cache/ (atomic .part rename; damaged entries re-fetched).
Needs internet (Microsoft Edge neural speech service). Exit codes: 0 ok · 1 bad input/config · 2 network error.
"""
import sys, io, json, os, re, asyncio, hashlib, subprocess, argparse
import numpy as np, soundfile as sf

SR = 24000
ALIASES = {
    'female': 'th-TH-PremwadeeNeural',
    'premwadee': 'th-TH-PremwadeeNeural',
    'male': 'th-TH-NiwatNeural',
    'niwat': 'th-TH-NiwatNeural',
    'kanya': 'macos:Kanya',
    'offline': 'macos:Kanya',
}


def resolve_voice(v):
    return ALIASES.get(str(v or '').strip().lower(), v)


def rate_of(L, default):
    r = L.get('rate')
    if r is None and 'speed' in L:
        r = float(L['speed'])
    if isinstance(r, (int, float)):
        r = f'{round((float(r) - 1) * 100):+d}%'
    return r or default


async def synth(text, voice, rate, pitch, path):
    import edge_tts
    part = f'{path}.{os.getpid()}.part'
    last = None
    try:
        for attempt in range(3):
            try:
                await asyncio.wait_for(
                    edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(part),
                    timeout=16,
                )
                if os.path.getsize(part) == 0:
                    raise OSError('the service returned an empty file')
                os.replace(part, path)
                return
            except Exception as e:
                last = e
                if type(e).__name__ == 'NoAudioReceived':
                    break
                await asyncio.sleep(0.6 * (attempt + 1))
        raise last
    finally:
        if os.path.exists(part):
            os.remove(part)


def synth_macos(text, voice_name, rate, out_wav):
    """Offline macOS `say` backend (e.g. Kanya for Thai), converted to 24 kHz mono float32."""
    import shutil
    if not shutil.which('say'):
        sys.exit('tts_th.py: macOS `say` is not available on this OS; use an edge-tts voice such as th-TH-PremwadeeNeural.')
    aiff = out_wav + '.aiff'
    pct = int(rate.rstrip('%')) if re.fullmatch(r'[+-]\d+%', rate) else 0
    wpm = max(110, min(300, round(185 * (1 + pct / 100.0))))
    try:
        subprocess.run(['say', '-v', voice_name, '-r', str(wpm), '-o', aiff, '--', text], check=True)
        r = subprocess.run(
            ['ffmpeg', '-y', '-loglevel', 'error', '-i', aiff, '-ar', str(SR), '-ac', '1', '-f', 'wav', '-'],
            capture_output=True, check=True,
        )
        a, sr = sf.read(io.BytesIO(r.stdout), dtype='float32')
        return a, sr
    finally:
        if os.path.exists(aiff):
            os.remove(aiff)


def to_wav(mp3):
    try:
        r = subprocess.run(
            ['ffmpeg', '-y', '-loglevel', 'error', '-i', mp3, '-ar', str(SR), '-ac', '1', '-f', 'wav', '-'],
            capture_output=True, check=True,
        )
    except FileNotFoundError:
        sys.exit('tts_th.py: ffmpeg is needed to decode the audio (install it and make sure it is on PATH)')
    except subprocess.CalledProcessError:
        return None
    try:
        a, sr = sf.read(io.BytesIO(r.stdout), dtype='float32')
    except Exception:
        return None
    return (a, sr) if len(a) else None


def plausible(decoded):
    if decoded is None:
        return False
    a, sr = decoded
    return len(a) >= 0.15 * sr and float(np.abs(a).max()) > 1e-3


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('lines')
    ap.add_argument('out_dir')
    ap.add_argument('--voice', default='th-TH-PremwadeeNeural')
    ap.add_argument('--rate', default='+0%')
    ap.add_argument('--pitch', default='+0Hz')
    a = ap.parse_args()
    default_voice = resolve_voice(a.voice)
    lines = json.load(open(a.lines, encoding='utf-8'))
    needs_edge = False
    for L in lines:
        r, p = rate_of(L, a.rate), (L.get('pitch') or a.pitch)
        if not re.fullmatch(r'[+-]\d+%', r):
            sys.exit(f"tts_th.py: line '{L['id']}': rate must look like '+10%' or '-5%' (or a speed number like 1.1), got {r!r}")
        if not re.fullmatch(r'[+-]\d+Hz', p):
            sys.exit(f"tts_th.py: line '{L['id']}': pitch must look like '-2Hz' or '+0Hz', got {p!r}")
        if not resolve_voice(L.get('voice') or default_voice).startswith('macos:'):
            needs_edge = True
    if needs_edge:
        try:
            import edge_tts  # noqa: F401
        except ImportError:
            sys.exit('tts_th.py: edge-tts is missing: install the voice tier: LEMO_LOCAL_DEPS=1 sh plugin/skills/lemo-opuscar/scripts/setup.sh deps voice')
    cache_dir = os.path.join(a.out_dir, '.cache')
    os.makedirs(cache_dir, exist_ok=True)
    dur = {}
    for L in lines:
        voice = resolve_voice(L.get('voice') or default_voice)
        rate, pitch = rate_of(L, a.rate), (L.get('pitch') or a.pitch)
        raw_say = str(L.get('say') or L.get('text') or '').strip()
        # Strip Lemo inline tags/slashes so Edge-TTS / macOS say never reads [whisper] aloud
        say = re.sub(r'\[[^\[\]]{1,120}\]', ' ', raw_say)
        say = re.sub(r'\s*//\s*', '... ', say)
        say = re.sub(r'(?<![A-Za-z0-9])\s*/\s*(?![A-Za-z0-9])', ', ', say)
        say = re.sub(r'\s+', ' ', say).strip()
        if not say:
            continue
        if voice.startswith('macos:'):
            y, sr = synth_macos(say, voice.split(':', 1)[1], rate, os.path.join(a.out_dir, f"{L['id']}.wav"))
        else:
            key = hashlib.sha1(json.dumps([voice, rate, pitch, say], ensure_ascii=False).encode('utf-8')).hexdigest()[:16]
            mp3 = os.path.join(cache_dir, key + '.mp3')
            decoded = to_wav(mp3) if os.path.exists(mp3) else None
            if not plausible(decoded):
                decoded = None
            if decoded is None and os.path.exists(mp3):
                os.remove(mp3)
                print(f"tts_th.py: cached audio for line '{L['id']}' was damaged; fetching again", file=sys.stderr)
            if decoded is None:
                try:
                    asyncio.run(synth(say, voice, rate, pitch, mp3))
                except Exception as e:
                    if type(e).__name__ == 'NoAudioReceived':
                        sys.exit(f"tts_th.py: no audio came back for line '{L['id']}'. Check voice '{voice}' (python -m edge_tts --list-voices) and text.")
                    if isinstance(e, ValueError):
                        sys.exit(f"tts_th.py: line '{L['id']}': {e}  (voices: python -m edge_tts --list-voices)")
                    print(
                        f"tts_th.py: could not reach Microsoft's speech service for line '{L['id']}': {type(e).__name__}: {str(e)[:200]}\n"
                        "  edge-tts requires an internet connection. Offline macOS Thai fallback: --voice kanya",
                        file=sys.stderr,
                    )
                    sys.exit(2)
                decoded = to_wav(mp3)
                if not plausible(decoded):
                    if os.path.exists(mp3):
                        os.remove(mp3)
                    sys.exit(f"tts_th.py: returned audio for line '{L['id']}' was empty or could not be decoded (ffmpeg); try again")
            y, sr = decoded
        nz = np.where(np.abs(y) > (np.abs(y).max() if len(y) else 0) * .02)[0]
        if len(nz):
            y = y[max(0, nz[0] - int(.03 * sr)): nz[-1] + int(.10 * sr)]
            fade_n = min(int(0.006 * sr), len(y) // 4)
            if fade_n > 2:
                y = y.copy()
                y[:fade_n] *= np.linspace(0.0, 1.0, fade_n, dtype=np.float32)
                y[-fade_n:] *= np.linspace(1.0, 0.0, fade_n, dtype=np.float32)
        else:
            print('warning: line', L['id'], 'is silent', file=sys.stderr)
        sf.write(os.path.join(a.out_dir, f"{L['id']}.wav"), y, sr)
        dur[L['id']] = round(len(y) / sr, 3)
        print(L['id'], dur[L['id']], L.get('text') or say)
    json.dump(dur, open(os.path.join(a.out_dir, 'dur.json'), 'w', encoding='utf-8'), indent=1)


if __name__ == '__main__':
    main()
