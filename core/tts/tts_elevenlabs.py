"""ElevenLabs v3 Expressive Thai/Multilingual TTS Adapter (Optional API Provider):
    .venv/bin/python core/tts/tts_elevenlabs.py lines.json out_dir --api-key ... [--model eleven_v3] [--cache-dir ...] [--glossary ...]
Drop-in compatible with core/tts/tts_clone.py:
  - Maps Lemo inline tags ([whisper], [sigh], [laugh], [gasp], [excited], [sarcastic], [tired], /, //, [pause 0.6s])
    directly into ElevenLabs v3 Audio Tags ([whispers], [sighs], [laughs], [gasps], [excited], [sarcastically], ...).
  - Applies pronunciation glossary before calling ElevenLabs.
  - Outputs 24 kHz mono float32 WAV per shot + out_dir/dur.json + shared content-hash cache.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request

import numpy as np
import soundfile as sf

SR = 24000
VER = 1

ELEVEN_TAG_MAP = {
    'whisper': '[whispers]', 'whispers': '[whispers]', 'whispering': '[whispers]', 'กระซิบ': '[whispers]',
    'sigh': '[sighs]', 'sighs': '[sighs]', 'ถอนหายใจ': '[sighs]',
    'laugh': '[laughs]', 'laughs': '[laughs]', 'chuckle': '[chuckles]', 'หัวเราะ': '[laughs]',
    'gasp': '[gasps]', 'gasps': '[gasps]', 'ตกใจ': '[gasps]',
    'ahem': '[clears throat]', 'cough': '[clears throat]', 'กระแอม': '[clears throat]',
    'excited': '[excited]', 'happy': '[excited]', 'ตื่นเต้น': '[excited]',
    'sarcastic': '[sarcastically]', 'sarcastically': '[sarcastically]', 'กวน': '[sarcastically]',
    'tired': '[tiredly]', 'sleepy': '[tiredly]', 'ง่วง': '[tiredly]', 'เหนื่อย': '[tiredly]',
    'sad': '[sadly]', 'เศร้า': '[sadly]',
    'angry': '[angrily]', 'shout': '[shouts]', 'โกรธ': '[angrily]',
    'calm': '[calmly]', 'warm': '[warmly]', 'อบอุ่น': '[warmly]',
    'dramatic': '[dramatically]', 'จริงจัง': '[dramatically]',
    'slow': '[slowly]', 'ช้า': '[slowly]',
    'fast': '[quickly]', 'เร็ว': '[quickly]',
    'inner': '[whispers]', 'thought': '[whispers]', 'ในหัว': '[whispers]',
    'normal': '', 'reset': '', 'ปกติ': '',
}


def apply_glossary(text, glossary):
    if not glossary:
        return text
    s = str(text or '')
    for item in sorted(glossary, key=lambda x: len(str(x.get('from', ''))), reverse=True):
        src = str(item.get('from', '')).strip()
        dst = str(item.get('to', '')).strip()
        if not src or not dst:
            continue
        if re.fullmatch(r'[A-Za-z0-9_-]+', src):
            s = re.sub(r'(?<![A-Za-z0-9_])' + re.escape(src) + r'(?![A-Za-z0-9_])', dst, s, flags=re.IGNORECASE)
        else:
            s = s.replace(src, dst)
    return s


def prepare_elevenlabs_text(raw_text, emotion='', glossary=None):
    s = str(raw_text or '').strip()

    def _repl_tag(m):
        inner = m.group(1).strip().lower()
        if inner.startswith('/'):
            return ''
        pm = re.match(r'^(?:pause|break|wait|พัก)\s*([0-9]+(?:\.[0-9]+)?)?\s*(ms|s|วิ)?$', inner)
        if pm:
            return '... '
        if inner in ELEVEN_TAG_MAP:
            return ELEVEN_TAG_MAP[inner] + ' ' if ELEVEN_TAG_MAP[inner] else ''
        # Pass unknown bracket tags through for ElevenLabs v3 native interpretation
        return f'[{m.group(1).strip()}] '

    s = re.sub(r'\[([^\[\]]{1,40})\]', _repl_tag, s)
    s = apply_glossary(s, glossary)
    # Convert pacing slashes into natural pauses while preserving 24/7 or km/h
    s = re.sub(r'\s*//\s*', '... ', s)
    s = re.sub(r'(?<![A-Za-z0-9])\s*/\s*(?![A-Za-z0-9])', ', ', s)
    if emotion:
        emo_tag = ELEVEN_TAG_MAP.get(emotion.strip().lower(), '')
        if emo_tag and not s.lstrip().startswith('['):
            s = f'{emo_tag} {s}'
    return re.sub(r'\s+', ' ', s).strip()


def trim_soft(y, sr=SR):
    y = np.asarray(y, dtype=np.float32)
    if y.ndim > 1:
        y = y.mean(axis=1)
    peak = float(np.abs(y).max()) if len(y) else 0.0
    if peak <= 1e-4:
        return y
    nz = np.where(np.abs(y) > peak * 0.012)[0]
    if len(nz):
        y = y[max(0, nz[0] - int(0.03 * sr)): min(len(y), nz[-1] + int(0.10 * sr))]
    if peak > 0.96:
        y = y * (0.93 / peak)
    return y.astype(np.float32)


def synth_one(api_key, voice_id, text_str, model_id='eleven_v3', stability=0.48, similarity=0.78):
    url = f'https://api.elevenlabs.io/v1/text-to-speech/{urllib.parse.quote(voice_id)}?output_format=mp3_44100_128'
    payload = {
        'text': text_str,
        'model_id': model_id,
        'voice_settings': {
            'stability': stability,
            'similarity_boost': similarity,
        },
    }
    data = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    req = urllib.request.Request(
        url,
        data=data,
        headers={
            'xi-api-key': api_key,
            'Content-Type': 'application/json',
            'Accept': 'audio/mpeg',
        },
        method='POST',
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            mp3_bytes = resp.read()
    except urllib.error.HTTPError as e:
        err_body = ''
        try:
            err_body = e.read().decode('utf-8', errors='replace')[:300]
        except Exception:
            pass
        raise RuntimeError(f'ElevenLabs HTTP {e.code}: {err_body}') from e

    with tempfile.NamedTemporaryFile(suffix='.mp3', delete=False) as tf_in, \
         tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tf_out:
        in_path, out_path = tf_in.name, tf_out.name
        tf_in.write(mp3_bytes)
    try:
        subprocess.run(
            ['ffmpeg', '-y', '-loglevel', 'error', '-i', in_path, '-ar', str(SR), '-ac', '1', '-c:a', 'pcm_f32le', out_path],
            check=True,
        )
        y, sr = sf.read(out_path, dtype='float32')
        return trim_soft(y, sr), sr
    finally:
        for p in (in_path, out_path):
            try:
                os.remove(p)
            except Exception:
                pass


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('lines')
    ap.add_argument('out_dir')
    ap.add_argument('--api-key', default=os.environ.get('ELEVENLABS_API_KEY', ''))
    ap.add_argument('--model', default='eleven_v3')
    ap.add_argument('--default-voice-id', default='')
    ap.add_argument('--cache-dir', default='')
    ap.add_argument('--glossary', default='')
    a = ap.parse_args()

    api_key = str(a.api_key or '').strip()
    if not api_key:
        sys.exit('tts_elevenlabs.py: missing ElevenLabs API key')

    lines = json.load(open(a.lines, encoding='utf-8'))
    glossary = []
    if a.glossary and os.path.isfile(a.glossary):
        try:
            glossary = json.load(open(a.glossary, encoding='utf-8'))
        except Exception:
            glossary = []

    os.makedirs(a.out_dir, exist_ok=True)
    cache_dir = a.cache_dir or os.path.join(a.out_dir, '.cache-el')
    os.makedirs(cache_dir, exist_ok=True)

    dur = {}
    for L in lines:
        raw_input = str(L.get('say') or L.get('text') or '').strip()
        if not raw_input:
            continue
        vid = str(L.get('elevenlabsVoiceId') or L.get('voice') or a.default_voice_id).strip()
        if vid.startswith('eleven-'):
            vid = vid[7:]
        if not vid:
            sys.exit(f"tts_elevenlabs.py: missing ElevenLabs voice_id for line {L.get('id')}")

        emotion = str(L.get('emotion') or '').strip()
        prompt_text = prepare_elevenlabs_text(raw_input, emotion=emotion, glossary=glossary)
        if not prompt_text:
            continue

        h = hashlib.sha1(json.dumps([VER, a.model, vid, prompt_text], ensure_ascii=False).encode('utf-8')).hexdigest()[:16]
        cached_wav = os.path.join(cache_dir, 'el-' + h + '.wav')

        if os.path.isfile(cached_wav) and os.path.getsize(cached_wav) > 1000:
            y, sr = sf.read(cached_wav, dtype='float32')
        else:
            y, sr = synth_one(api_key, vid, prompt_text, model_id=a.model)
            sf.write(cached_wav, y, sr)

        out_wav = os.path.join(a.out_dir, f"{L['id']}.wav")
        sf.write(out_wav, y, sr)
        dur[L['id']] = round(len(y) / sr, 3)
        print(L['id'], dur[L['id']], L['text'], flush=True)

    with open(os.path.join(a.out_dir, 'dur.json'), 'w', encoding='utf-8') as f:
        json.dump(dur, f, indent=1)


if __name__ == '__main__':
    main()
