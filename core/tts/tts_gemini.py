"""Google Gemini TTS Expressive Thai/Multilingual Adapter:
    .venv/bin/python core/tts/tts_gemini.py lines.json out_dir --api-key ... [--model gemini-2.5-flash-preview-tts] [--style-prompt ...] [--cache-dir ...] [--glossary ...]
Drop-in compatible with core/tts/tts_clone.py & core/tts/tts_elevenlabs.py:
  - Uses Google Gemini REST API (zero extra SDK dependencies required).
  - Supports Director's Style Prompts (Netflix Doc, Viral Short, Storyteller, Suspense, Comedy, Novel)
    and per-shot emotion cues + Lemo inline tags ([whisper], [sigh], [laugh], [gasp], /, //, [pause 0.6s]).
  - Automatically decodes raw PCM (audio/L16;rate=24000) or WAV/MP3 responses to 24 kHz mono float32 WAV.
  - Writes out_dir/<id>.wav + out_dir/dur.json + shared content-hash cache.
"""
import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

import numpy as np
import soundfile as sf

SR = 24000
VER = 3

DEFAULT_MODEL = 'gemini-3.8-flash-tts'
FALLBACK_MODELS = [
    'gemini-3.8-flash-tts',
    'gemini-3.8-flash-lite-tts',
    'gemini-2.5-flash-tts',
    'gemini-2.5-flash-preview-tts',
    'gemini-3.1-flash-tts-preview',
    'gemini-2.5-pro-preview-tts',
]

VOICE_STYLE_PRESETS = {
    '': 'Speak naturally in crisp, expressive Thai with clear articulation and human breathing.',
    'netflix-doc': 'Narrate in Thai like a gripping Netflix investigative documentary narrator: measured, intriguing, suspenseful, with crisp articulation, dramatic weight on key reveals, and cinematic pauses.',
    'viral-short': 'Speak in energetic, punchy Thai short-form creator style: strong opening hook energy, crisp modern Bangkok pronunciation, warm conversational flow, tight natural breathing without sounding robotic.',
    'storyteller': 'Narrate in a warm, captivating Thai storyteller voice: rich emotional dynamics, smooth rhythm, intimate presence that pulls listeners deeply into the story.',
    'suspense': 'Speak in a low, tense, mysterious Thai thriller tone: controlled urgency, hushed intensity, deliberate dramatic pauses right before major twists.',
    'comedy': 'Speak in playful, witty, expressive Thai conversational tone: lively pitch shifts, natural comedic timing, slightly cheeky reactions like telling a hilarious story to a close friend.',
    'novel-drama': 'Perform this Thai light-novel and drama narration with vivid character personality: expressive emotional shifts, lively internal monologue feel, natural pauses and engaging energy.',
    'news-calm': 'Speak in a clear, authoritative, composed Thai investigative news briefing tone: steady cadence, crisp diction, trustworthy delivery.',
}

EMOTION_DIRECTIONS = {
    'whisper': 'Drop into a soft, close-mic whisper.',
    'whispers': 'Drop into a soft, close-mic whisper.',
    'กระซิบ': 'Drop into a soft, close-mic whisper.',
    'excited': 'Deliver with excited, upbeat high energy.',
    'excitedly': 'Deliver with excited, upbeat high energy.',
    'happy': 'Deliver with bright, cheerful energy.',
    'ตื่นเต้น': 'Deliver with excited, upbeat high energy.',
    'tired': 'Sound genuinely sleepy, weary, and unmotivated.',
    'sleepy': 'Sound genuinely sleepy and weary.',
    'ง่วง': 'Sound genuinely sleepy and weary.',
    'เหนื่อย': 'Sound genuinely weary and tired.',
    'dramatic': 'Deliver with deep, serious, cinematic gravity.',
    'dramatically': 'Deliver with deep, serious, cinematic gravity.',
    'จริงจัง': 'Deliver with deep, serious, cinematic gravity.',
    'tense': 'Deliver with urgent, suspenseful tension.',
    'sarcastic': 'Deliver with dry, playful sarcasm and cheeky emphasis.',
    'กวน': 'Deliver with dry, playful sarcasm and cheeky emphasis.',
    'กวนๆ': 'Deliver with dry, playful sarcasm and cheeky emphasis.',
    'inner': 'Deliver as a quiet, intimate internal monologue inside the mind.',
    'thought': 'Deliver as a quiet, intimate internal monologue inside the mind.',
    'ในหัว': 'Deliver as a quiet, intimate internal monologue inside the mind.',
    'phone': 'Deliver crisply as if speaking on a phone call.',
    'โทรศัพท์': 'Deliver crisply as if speaking on a phone call.',
    'sad': 'Deliver with gentle, heartfelt melancholy.',
    'เศร้า': 'Deliver with gentle, heartfelt melancholy.',
    'angry': 'Deliver with sharp, intense frustration.',
    'โกรธ': 'Deliver with sharp, intense frustration.',
    'shout': 'Deliver with loud, commanding intensity.',
    'calm': 'Deliver softly, calmly, and warmly.',
    'softly': 'Deliver softly, calmly, and warmly.',
    'quietly': 'Deliver softly and quietly.',
    'warm': 'Deliver warmly, tenderly, and affectionately.',
    'อบอุ่น': 'Deliver warmly, tenderly, and affectionately.',
    'sigh': 'Begin with a subtle, natural gentle sigh before speaking.',
    'ถอนหายใจ': 'Begin with a subtle, natural gentle sigh before speaking.',
    'laugh': 'Deliver with a light, natural chuckle in the voice.',
    'chuckle': 'Deliver with a light, natural chuckle in the voice.',
    'หัวเราะ': 'Deliver with a light, natural chuckle in the voice.',
    'gasp': 'Deliver with sudden startled urgency.',
    'ตกใจ': 'Deliver with sudden startled urgency.',
    'ahem': 'Begin with a brief, subtle throat-clear before speaking.',
    'breath': 'Take a gentle natural breath before speaking.',
    'slow': 'Slow down deliberately and let each phrase linger.',
    'ช้า': 'Slow down deliberately and let each phrase linger.',
    'fast': 'Deliver briskly with urgent momentum.',
    'เร็ว': 'Deliver briskly with urgent momentum.',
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
            # ASCII-only boundary so English terms adjacent to Thai letters ("ใช้AIสร้าง") still match!
            s = re.sub(r'(?<![A-Za-z0-9_])' + re.escape(src) + r'(?![A-Za-z0-9_])', dst, s, flags=re.IGNORECASE)
        else:
            s = s.replace(src, dst)
    return s


def resolve_style_directive(style_prompt='', emotion='', inline_cues=None):
    raw = str(style_prompt or '').strip()
    if raw in VOICE_STYLE_PRESETS:
        base = VOICE_STYLE_PRESETS[raw]
    elif raw:
        base = raw
    else:
        base = VOICE_STYLE_PRESETS['']
    extras = []
    emo = str(emotion or '').strip().lower()
    if emo in EMOTION_DIRECTIONS:
        extras.append(EMOTION_DIRECTIONS[emo])
    for cue in (inline_cues or []):
        d = EMOTION_DIRECTIONS.get(str(cue).strip().lower())
        if d and d not in extras:
            extras.append(d)
    if extras:
        return base + ' Delivery notes: ' + ' '.join(extras)
    return base


def prepare_gemini_transcript(raw_text, glossary=None):
    """Strip ALL [bracket] tags from spoken text so Gemini TTS NEVER reads English tags
    (like 'short pause' or 'dramatically') aloud, converting pauses to pure punctuation
    and extracting emotion cues cleanly for Director's Notes."""
    s = str(raw_text or '').strip()
    cues = []

    def _repl_tag(m):
        inner = m.group(1).strip().lower()
        if inner.startswith('/'):
            return ''
        if re.match(r'^(?:pause|break|wait|พัก|short\s*pause|medium\s*pause|long\s*pause)\b', inner):
            return '... '
        if inner in EMOTION_DIRECTIONS:
            cues.append(inner)
        return ' '

    # Strip tags BEFORE glossary & slash conversion so [/whisper] or [phone] are never mangled
    s = re.sub(r'\[([^\[\]]{1,160})\]', _repl_tag, s)
    s = apply_glossary(s, glossary)
    # Convert pacing slashes into pure punctuation while preserving fractions/units like 24/7 or km/h
    s = re.sub(r'\s*//\s*', '... ', s)
    s = re.sub(r'(?<![A-Za-z0-9])\s*/\s*(?![A-Za-z0-9])', ', ', s)
    # Collapse messy duplicate punctuation/spaces cleanly
    s = re.sub(r'\s*,\s*(?:,\s*)+', ', ', s)
    s = re.sub(r'\s*\.\.\.\s*(?:\.\.\.\s*)+', '... ', s)
    s = re.sub(r'^\s*[,.\s]+', '', s)
    s = re.sub(r'\s+', ' ', s).strip()
    return s, cues


def build_director_prompt(transcript, style_prompt='', emotion='', inline_cues=None):
    directive = resolve_style_directive(style_prompt=style_prompt, emotion=emotion, inline_cues=inline_cues)
    return (
        "# DIRECTOR'S NOTES\n"
        f"{directive}\n"
        "Voice Continuity Anchor: Maintain consistent close-mic studio presence, steady vocal energy, uniform speaking pace, and stable baseline pitch matching a single continuous recording session.\n"
        "Speak ONLY the exact transcript below. Never read headings, instructions, or punctuation names aloud. "
        "Treat commas as a brief natural breath and ellipses (...) as a dramatic silent pause.\n\n"
        "#### TRANSCRIPT\n"
        f"{transcript}"
    )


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
    # Soft 6ms edge fade to prevent clicks
    fade_n = min(int(0.006 * sr), len(y) // 4)
    if fade_n > 2:
        y = y.copy()
        y[:fade_n] *= np.linspace(0.0, 1.0, fade_n, dtype=np.float32)
        y[-fade_n:] *= np.linspace(1.0, 0.0, fade_n, dtype=np.float32)
    if peak > 0.96:
        y = y * (0.93 / peak)
    return y.astype(np.float32)


def decode_audio_bytes(raw_bytes, mime_type=''):
    mt = str(mime_type or '').lower()
    if 'l16' in mt or 'pcm' in mt or not mt:
        rate_m = re.search(r'rate=(\d+)', mt)
        in_sr = int(rate_m.group(1)) if rate_m else SR
        ch_m = re.search(r'channels=(\d+)', mt)
        in_ch = int(ch_m.group(1)) if ch_m else 1
        # Ensure even byte count for 16-bit PCM
        usable = len(raw_bytes) - (len(raw_bytes) % 2)
        if usable <= 0:
            raise RuntimeError('Gemini TTS returned empty PCM audio')
        arr = np.frombuffer(raw_bytes[:usable], dtype='<i2').astype(np.float32) / 32768.0
        if in_ch > 1:
            arr = arr[: (len(arr) // in_ch) * in_ch].reshape(-1, in_ch).mean(axis=1)
        if in_sr == SR:
            return trim_soft(arr, SR), SR
        # Resample via ffmpeg to 24 kHz mono
        with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tf_in, \
             tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tf_out:
            in_path, out_path = tf_in.name, tf_out.name
        try:
            sf.write(in_path, arr, in_sr)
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

    ext = '.mp3' if 'mpeg' in mt or 'mp3' in mt else ('.ogg' if 'ogg' in mt else '.wav')
    with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tf_in, \
         tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tf_out:
        in_path, out_path = tf_in.name, tf_out.name
        tf_in.write(raw_bytes)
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


_DEAD_MODELS = set()
_DEAD_PAIRS = set()  # (key_idx, model_id)
_DEAD_KEYS = set()   # key_idx with invalid/revoked key
_RR_KEY_CURSOR = 0
_LOCKED_MODEL = None  # Lock to first working model for uniform timbre across the whole film


class QuotaExhaustedError(RuntimeError):
    """Raised when every configured Gemini API key x model pair has exhausted quota."""


def parse_api_keys(api_key_arg='', api_keys_file=''):
    raw = []
    if api_keys_file and os.path.isfile(api_keys_file):
        try:
            with open(api_keys_file, encoding='utf-8') as f:
                content = f.read().strip()
            if content.startswith('['):
                parsed = json.loads(content)
                if isinstance(parsed, list):
                    raw.extend(str(x) for x in parsed)
            else:
                raw.extend(re.split(r'[\r\n,]+', content))
        except Exception:
            pass
    if api_key_arg:
        raw.extend(re.split(r'[\r\n,]+', str(api_key_arg)))
    out = []
    seen = set()
    for item in raw:
        k = item.strip()
        if k and k not in seen:
            seen.add(k)
            out.append(k)
    return out


def _atomic_write_wav(path, y, sr):
    part = f"{path}.{os.getpid()}.part"
    try:
        sf.write(part, y, sr, format='WAV')
        os.replace(part, path)
    finally:
        if os.path.exists(part):
            try:
                os.remove(part)
            except Exception:
                pass


def _call_gemini_tts(api_key, model_id, voice_name, prompt_text):
    clean_model = model_id.removeprefix('models/')
    url = (
        f'https://generativelanguage.googleapis.com/v1beta/models/'
        f'{urllib.parse.quote(clean_model)}:generateContent'
    )
    payload = {
        'contents': [{'parts': [{'text': prompt_text}]}],
        'generationConfig': {
            'temperature': 0.35,
            'responseModalities': ['AUDIO'],
            'speechConfig': {
                'voiceConfig': {
                    'prebuiltVoiceConfig': {
                        'voiceName': voice_name,
                    }
                }
            },
        },
    }
    data = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    req = urllib.request.Request(
        url,
        data=data,
        headers={
            'Content-Type': 'application/json',
            'x-goog-api-key': api_key,
        },
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        body = json.loads(resp.read().decode('utf-8'))

    chunks = []
    out_sr = SR
    for cand in body.get('candidates') or []:
        parts = ((cand.get('content') or {}).get('parts')) or []
        for part in parts:
            inline = part.get('inlineData') or part.get('inline_data')
            if inline and inline.get('data'):
                raw = base64.b64decode(inline['data'])
                mime = inline.get('mimeType') or inline.get('mime_type') or 'audio/L16;codec=pcm;rate=24000'
                y_part, sr_part = decode_audio_bytes(raw, mime)
                if len(y_part):
                    chunks.append(y_part)
                    out_sr = sr_part
        if chunks:
            break

    if chunks:
        merged = chunks[0] if len(chunks) == 1 else trim_soft(np.concatenate(chunks), out_sr)
        return merged, out_sr

    finish = ((body.get('candidates') or [{}])[0]).get('finishReason', '')
    raise RuntimeError(f'Gemini TTS returned no audio (finishReason={finish})')


def synth_one(api_keys, voice_name, prompt_text, model_id=DEFAULT_MODEL):
    global _RR_KEY_CURSOR, _LOCKED_MODEL
    keys = [api_keys] if isinstance(api_keys, str) else list(api_keys or [])
    keys = [k.strip() for k in keys if str(k or '').strip()]
    if not keys:
        raise RuntimeError('Missing Gemini API key')

    preferred = _LOCKED_MODEL if (_LOCKED_MODEL and _LOCKED_MODEL not in _DEAD_MODELS) else model_id
    all_models = [preferred] + [m for m in [model_id, *FALLBACK_MODELS] if m != preferred]
    live_models = [m for m in all_models if m not in _DEAD_MODELS] or all_models
    n_keys = len(keys)

    # Rotate key order round-robin per request so RPM spreads evenly across keys; try best model across all keys first
    key_order = [(i + _RR_KEY_CURSOR) % n_keys for i in range(n_keys)]
    _RR_KEY_CURSOR = (_RR_KEY_CURSOR + 1) % max(1, n_keys)

    pairs = []
    for m in live_models:
        for ki in key_order:
            if ki in _DEAD_KEYS or (ki, m) in _DEAD_PAIRS:
                continue
            pairs.append((ki, m))
    if not pairs:
        raise QuotaExhaustedError('All Gemini API keys and TTS models exhausted daily quota (RPD)')

    last_err = None
    saw_quota = False
    for idx, (ki, m) in enumerate(pairs):
        has_next = idx < len(pairs) - 1
        key = keys[ki]
        key_tag = f'key#{ki + 1}/{n_keys}' if n_keys > 1 else 'key#1'
        for attempt in range(3):
            try:
                res = _call_gemini_tts(key, m, voice_name, prompt_text)
                if _LOCKED_MODEL is None:
                    _LOCKED_MODEL = m
                return res
            except urllib.error.HTTPError as e:
                err_body = ''
                try:
                    err_body = e.read().decode('utf-8', errors='replace')[:400]
                except Exception:
                    pass
                last_err = RuntimeError(f'Gemini TTS HTTP {e.code} ({m}, {key_tag}): {err_body}')
                low = err_body.lower()
                if e.code in (401, 403):
                    _DEAD_KEYS.add(ki)
                    if has_next:
                        print(f'[tts_gemini] Auth error on {key_tag}, rotating to next key…', flush=True)
                        break
                    raise last_err from e
                if e.code == 429:
                    saw_quota = True
                    is_daily = ('perday' in low) or ('per_day' in low) or ('rpd' in low) or ('daily' in low) or ('generate_requests_per_model_per_day' in low)
                    if is_daily:
                        _DEAD_PAIRS.add((ki, m))
                        if all((k_i, m) in _DEAD_PAIRS or k_i in _DEAD_KEYS for k_i in range(n_keys)):
                            _DEAD_MODELS.add(m)
                        if has_next:
                            nxt_k, nxt_m = pairs[idx + 1]
                            print(f'[tts_gemini] Daily quota hit on {m} ({key_tag}), rotating to {nxt_m} (key#{nxt_k + 1})…', flush=True)
                            break
                        raise QuotaExhaustedError(str(last_err)) from e
                    # RPM limit: if another key is available on next pair, rotate immediately without sleeping!
                    if has_next and pairs[idx + 1][0] != ki:
                        nxt_k, nxt_m = pairs[idx + 1]
                        print(f'[tts_gemini] RPM 429 on {m} ({key_tag}), switching immediately to key#{nxt_k + 1}…', flush=True)
                        break
                    if attempt < 2:
                        rm = re.search(r'retry[^\d]*([0-9]+(?:\.[0-9]+)?)s', low)
                        wait_s = min(24.0, max(6.0, float(rm.group(1)) if rm else (8.0 * (attempt + 1))))
                        print(f'[tts_gemini] HTTP 429 (RPM) on {m} ({key_tag}), waiting {wait_s:.1f}s…', flush=True)
                        time.sleep(wait_s)
                        continue
                    if has_next:
                        nxt_k, nxt_m = pairs[idx + 1]
                        print(f'[tts_gemini] Rate-limited on {m} ({key_tag}), rotating to {nxt_m} (key#{nxt_k + 1})…', flush=True)
                        break
                    raise QuotaExhaustedError(str(last_err)) from e
                if e.code in (500, 502, 503, 504):
                    if attempt < 2:
                        wait_s = 3.0 * (attempt + 1)
                        print(f'[tts_gemini] HTTP {e.code} on {m} ({key_tag}), retrying in {wait_s:.0f}s…', flush=True)
                        time.sleep(wait_s)
                        continue
                    if has_next:
                        print(f'[tts_gemini] HTTP {e.code} persisted on {m} ({key_tag}), rotating…', flush=True)
                        break
                if e.code in (404, 400) and ('not found' in low or 'not supported' in low or e.code == 404):
                    _DEAD_MODELS.add(m)
                    _DEAD_PAIRS.add((ki, m))
                    if has_next:
                        break
                raise last_err from e
            except Exception as e:
                last_err = e
                if attempt < 1:
                    time.sleep(2.0)
                    continue
                if has_next:
                    print(f'[tts_gemini] Error on {m} ({key_tag}: {e}), rotating…', flush=True)
                    break
                raise
    if saw_quota:
        raise QuotaExhaustedError(str(last_err or 'Gemini TTS quota exhausted'))
    raise last_err or RuntimeError('Gemini TTS synthesis failed')


def split_batch_audio(y, sr, weights):
    """Split a single batched WAV into len(weights) segments using silence valleys + proportional guidance.
    Returns None if the batch audio is too short to split safely (caller will solo-synth cleanly)."""
    n_seg = len(weights)
    if n_seg <= 1:
        return [trim_soft(y, sr)]
    y = np.asarray(y, dtype=np.float32)
    total = len(y)
    min_seg_samples = int(0.30 * sr)
    if total < max(int(0.45 * sr), n_seg * min_seg_samples + int(0.15 * sr)):
        return None

    # 10ms RMS energy envelope
    hop = max(1, int(0.01 * sr))
    n_frames = max(2, total // hop)
    trimmed = y[: n_frames * hop].reshape(n_frames, hop)
    rms = np.sqrt(np.mean(trimmed ** 2, axis=1) + 1e-12)
    peak_rms = float(np.percentile(rms, 95)) if len(rms) else 1.0
    if peak_rms <= 1e-4:
        return None
    sil_thr = max(1e-4, peak_rms * 0.065)

    # Detect contiguous silence runs >= 0.20s
    is_sil = rms < sil_thr
    valleys = []
    i = 0
    while i < n_frames:
        if is_sil[i]:
            j = i
            while j < n_frames and is_sil[j]:
                j += 1
            dur_s = (j - i) * 0.01
            mid_sample = int(((i + j) * 0.5) * hop)
            if dur_s >= 0.20 and 0.25 * sr < mid_sample < total - 0.25 * sr:
                valleys.append((mid_sample, dur_s))
            i = j
        else:
            i += 1

    # Compute expected cumulative boundary positions from visible base-char weights
    w_arr = [max(4.0, float(w)) for w in weights]
    w_sum = sum(w_arr)
    cum = []
    acc = 0.0
    for w in w_arr[:-1]:
        acc += w
        cum.append(acc / w_sum)

    cuts = [0]
    used_valleys = set()

    for k, frac in enumerate(cum):
        exp_pos = int(frac * total)
        prev_cut = cuts[-1]
        max_pos = max(prev_cut + min_seg_samples, total - min_seg_samples * (n_seg - 1 - k))
        lo = min(max_pos, max(prev_cut + min_seg_samples, int(exp_pos - total * 0.26)))
        hi = max(lo, min(max_pos, int(exp_pos + total * 0.26)))

        best_pos = None
        best_score = -1e9
        for vi, (vpos, vdur) in enumerate(valleys):
            if vi in used_valleys or vpos < lo or vpos > hi:
                continue
            dist_pen = abs(vpos - exp_pos) / max(1.0, total * 0.26)
            score = min(1.5, vdur) * 2.2 - dist_pen * 1.4
            if score > best_score:
                best_score = score
                best_pos = (vi, vpos)

        if best_pos is not None:
            used_valleys.add(best_pos[0])
            cut = best_pos[1]
        else:
            # Safe fallback: clamp frame bounds so rms[f_lo:f_hi] is NEVER empty
            f_lo = min(n_frames - 2, max(1, lo // hop))
            f_hi = min(n_frames - 1, max(f_lo + 1, hi // hop))
            min_f = f_lo + int(np.argmin(rms[f_lo:f_hi]))
            cut = min_f * hop

        if cut <= prev_cut or cut >= total:
            return None
        cuts.append(cut)

    cuts.append(total)
    out = []
    for a_i, b_i in zip(cuts[:-1], cuts[1:]):
        seg = y[a_i:b_i]
        out.append(trim_soft(seg, sr))
    return out


def build_batch_director_prompt(transcripts, style_prompt='', emotion='', inline_cues=None):
    directive = resolve_style_directive(style_prompt=style_prompt, emotion=emotion, inline_cues=inline_cues)
    joined = '\n\n...\n\n'.join(transcripts)
    return (
        "# DIRECTOR'S NOTES\n"
        f"{directive}\n"
        "Voice Continuity Anchor: Keep uniform microphone proximity, steady speaking pace, consistent vocal timbre, and balanced loudness across ALL paragraphs below.\n"
        "Speak ONLY the exact transcript paragraphs below in order. Never read headings, instructions, or punctuation names aloud. "
        "Leave a clean, distinct ~1.2 second silent pause between each paragraph separated by '...' before speaking the next paragraph.\n\n"
        "#### TRANSCRIPT\n"
        f"{joined}"
    )


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('lines')
    ap.add_argument('out_dir')
    ap.add_argument('--api-key', default=os.environ.get('GEMINI_API_KEY') or os.environ.get('GOOGLE_API_KEY') or '')
    ap.add_argument('--api-keys-file', default='')
    ap.add_argument('--model', default=DEFAULT_MODEL)
    ap.add_argument('--default-voice', default='Charon')
    ap.add_argument('--style-prompt', default='')
    ap.add_argument('--cache-dir', default='')
    ap.add_argument('--glossary', default='')
    ap.add_argument('--no-cache', action='store_true')
    a = ap.parse_args()

    api_keys = parse_api_keys(a.api_key, a.api_keys_file)
    if not api_keys:
        sys.exit('tts_gemini.py: missing Gemini API key')
    if len(api_keys) > 1:
        print(f'[tts_gemini] Multi-key pool active: {len(api_keys)} Gemini API keys ready', flush=True)

    lines = json.load(open(a.lines, encoding='utf-8'))
    glossary = []
    if a.glossary and os.path.isfile(a.glossary):
        try:
            glossary = json.load(open(a.glossary, encoding='utf-8'))
        except Exception:
            glossary = []

    os.makedirs(a.out_dir, exist_ok=True)
    cache_dir = a.cache_dir or os.path.join(a.out_dir, '.cache-gemini')
    os.makedirs(cache_dir, exist_ok=True)

    dur = {}
    # Prepare entries and serve cached items first; batch uncached lines sharing (voice, style)
    # into 1 single API request per up to 8 shots to stay well within Gemini Free Tier (3 RPM / 10 RPD)!
    prepared = []
    for L in lines:
        raw_input = str(L.get('say') or L.get('text') or '').strip()
        if not raw_input:
            continue
        vname = str(L.get('geminiVoice') or L.get('voice') or a.default_voice).strip()
        if vname.startswith('gemini-'):
            vname = vname[7:]
        if not vname:
            vname = a.default_voice

        emotion = str(L.get('emotion') or '').strip()
        line_style = str(L.get('stylePrompt') or a.style_prompt or '').strip()
        transcript, inline_cues = prepare_gemini_transcript(raw_input, glossary=glossary)
        if not transcript:
            continue
        prompt_text = build_director_prompt(transcript, style_prompt=line_style, emotion=emotion, inline_cues=inline_cues)
        h = hashlib.sha1(json.dumps([VER, a.model, vname, prompt_text], ensure_ascii=False).encode('utf-8')).hexdigest()[:16]
        cached_wav = os.path.join(cache_dir, 'gm-' + h + '.wav')
        prepared.append({
            'L': L, 'vname': vname, 'emotion': emotion, 'style': line_style, 'cues': inline_cues,
            'transcript': transcript, 'prompt': prompt_text, 'cached_wav': cached_wav,
        })

    # Serve cache hits immediately (with corrupt-WAV recovery) and collect uncached items
    uncached = []
    for item in prepared:
        label_txt = item['L'].get('text') or item['L'].get('say') or ''
        if (not a.no_cache) and os.path.isfile(item['cached_wav']) and os.path.getsize(item['cached_wav']) > 1000:
            try:
                y, sr = sf.read(item['cached_wav'], dtype='float32')
                if len(y) > int(0.12 * sr) and float(np.abs(y).max()) > 1e-4:
                    out_wav = os.path.join(a.out_dir, f"{item['L']['id']}.wav")
                    sf.write(out_wav, y, sr)
                    dur[item['L']['id']] = round(len(y) / sr, 3)
                    print(item['L']['id'], dur[item['L']['id']], label_txt, flush=True)
                    continue
            except Exception:
                pass
            try:
                os.remove(item['cached_wav'])
            except Exception:
                pass
        uncached.append(item)

    # Group consecutive uncached lines sharing (vname, style, emotion, cues) without internal '...'
    # into batches of <= 4 (<= 680 chars) so even emotive scripts stay well under Gemini Free Tier (3 RPM / 10 RPD)!
    batches = []
    for item in uncached:
        cue_sig = tuple(sorted(set(item['cues'])))
        can_batch = ('...' not in item['transcript'])
        if (
            can_batch
            and batches
            and ('...' not in batches[-1][0]['transcript'])
            and batches[-1][0]['vname'] == item['vname']
            and batches[-1][0]['style'] == item['style']
            and batches[-1][0]['emotion'] == item['emotion']
            and tuple(sorted(set(batches[-1][0]['cues']))) == cue_sig
            and len(batches[-1]) < 4
            and sum(len(x['transcript']) for x in batches[-1]) + len(item['transcript']) <= 680
        ):
            batches[-1].append(item)
        else:
            batches.append([item])

    def _base_char_weight(txt):
        # Exclude Thai combining vowel/tone marks & punctuation so speech weight reflects syllables accurately
        clean = re.sub(r'[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\s.,!?;:\-–—"\'()\[\]]+', '', txt)
        return max(1, len(clean))

    dur_path = os.path.join(a.out_dir, 'dur.json')

    def _save_dur():
        with open(dur_path, 'w', encoding='utf-8') as f:
            json.dump(dur, f, indent=1)

    _save_dur()
    try:
        for b_idx, grp in enumerate(batches):
            if b_idx > 0:
                # Shorter pacing when multiple API keys share the RPM pool
                pace = 1.0 if len(api_keys) >= 2 else (2.2 if len(batches) <= 3 else 5.5)
                time.sleep(pace)
            if len(grp) == 1:
                it = grp[0]
                y, sr = synth_one(api_keys, it['vname'], it['prompt'], model_id=a.model)
                _atomic_write_wav(it['cached_wav'], y, sr)
                out_wav = os.path.join(a.out_dir, f"{it['L']['id']}.wav")
                sf.write(out_wav, y, sr)
                dur[it['L']['id']] = round(len(y) / sr, 3)
                _save_dur()
                print(it['L']['id'], dur[it['L']['id']], it['L'].get('text') or it['L'].get('say') or '', flush=True)
            else:
                print(f"[tts_gemini] Batching {len(grp)} shots into 1 API request ({grp[0]['vname']}) to save RPD/RPM quota…", flush=True)
                batch_prompt = build_batch_director_prompt(
                    [x['transcript'] for x in grp],
                    style_prompt=grp[0]['style'],
                    emotion=grp[0]['emotion'],
                    inline_cues=grp[0]['cues'],
                )
                full_y, batch_sr = synth_one(api_keys, grp[0]['vname'], batch_prompt, model_id=a.model)
                weights = [_base_char_weight(x['transcript']) for x in grp]
                segs = split_batch_audio(full_y, batch_sr, weights)

                suspect = set()
                if segs is None or len(segs) != len(grp):
                    suspect = set(range(len(grp)))
                else:
                    for si, (seg, w) in enumerate(zip(segs, weights)):
                        seg_dur = len(seg) / batch_sr
                        peak = float(np.abs(seg).max()) if len(seg) else 0.0
                        min_ok = max(0.35, w / 26.0)
                        max_ok = max(5.5, w / 3.2 + 2.5)
                        if peak <= 1e-4 or seg_dur < min_ok or seg_dur > max_ok:
                            suspect.add(si)
                            if si > 0:
                                suspect.add(si - 1)
                            if si < len(grp) - 1:
                                suspect.add(si + 1)

                for si, it in enumerate(grp):
                    if si in suspect:
                        print(f"[tts_gemini] Split drift detected on {it['L']['id']} — re-synthesizing solo…", flush=True)
                        seg, seg_sr = synth_one(api_keys, it['vname'], it['prompt'], model_id=a.model)
                    else:
                        seg, seg_sr = segs[si], batch_sr
                    seg_dur = len(seg) / seg_sr
                    _atomic_write_wav(it['cached_wav'], seg, seg_sr)
                    out_wav = os.path.join(a.out_dir, f"{it['L']['id']}.wav")
                    sf.write(out_wav, seg, seg_sr)
                    dur[it['L']['id']] = round(seg_dur, 3)
                    _save_dur()
                    print(it['L']['id'], dur[it['L']['id']], it['L'].get('text') or it['L'].get('say') or '', flush=True)
    except QuotaExhaustedError as qe:
        _save_dur()
        print(f'[tts_gemini] QUOTA_EXHAUSTED: {qe}', file=sys.stderr, flush=True)
        sys.exit(42)

    _save_dur()


if __name__ == '__main__':
    main()
