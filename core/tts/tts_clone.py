"""Offline Thai Zero-Shot Voice Cloning (F5-TTS-TH-V2 on Apple Silicon MPS / CPU):
    .venv-clone/bin/python core/tts/tts_clone.py lines.json out_dir [--voice him] [--profiles studio/voices/profiles.json] [--step 32] [--cache-dir ...] [--glossary ...]
lines.json = [{"id": "s01", "text": "...", "say": "...", "voice": "clone-him", "emotion": "", "speed": 0.94}, ...]
Supports inline expression & pacing tags in `say`/`text`:
  Delivery tags : [whisper], [slow], [fast], [excited], [tired], [calm], [dramatic], [sarcastic], [angry], [sad], [inner], [phone], [normal]
  Vocal beat SFX: [sigh], [laugh], [gasp], [ahem]
  Pacing markers: `/` (0.18s light breath), `//` (0.40s beat), `...` (0.48s pause), `[pause 0.6s]` (exact pause)
Outputs match core/tts/tts_th.py: out_dir/<id>.wav (24 kHz mono float32) and out_dir/dur.json.
"""
import argparse
import glob
import hashlib
import json
import math
import os
import re
import sys
import tempfile
import warnings

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CACHE_ROOT = os.path.join(ROOT, '.lemo-cache')
os.makedirs(os.path.join(CACHE_ROOT, 'pythainlp'), exist_ok=True)
os.makedirs(os.path.join(CACHE_ROOT, 'matplotlib'), exist_ok=True)
os.makedirs(os.path.join(CACHE_ROOT, 'f5-tts-th'), exist_ok=True)

os.environ.setdefault('PYTHAINLP_DATA_DIR', os.path.join(CACHE_ROOT, 'pythainlp'))
os.environ.setdefault('MPLCONFIGDIR', os.path.join(CACHE_ROOT, 'matplotlib'))
os.environ.setdefault('PYTORCH_ENABLE_MPS_FALLBACK', '1')
warnings.filterwarnings('ignore')

import numpy as np
import soundfile as sf
import torch
import torchaudio

# torchaudio >=2.9 defaults to torchcodec; use soundfile cleanly for local WAVs
def _sf_load(filepath, *args, **kwargs):
    data, sr = sf.read(str(filepath), dtype='float32', always_2d=True)
    return torch.from_numpy(data.T.copy()), sr

torchaudio.load = _sf_load

SR = 24000
NORM_VER = 7


def _level_active_rms(y, target_rms=0.118, max_db=7.5):
    """Level active speech RMS smoothly while keeping soft dynamics and avoiding clipping."""
    y = np.asarray(y, dtype=np.float32)
    if len(y) < 16:
        return y
    peak = float(np.abs(y).max())
    if peak < 1e-4:
        return y
    active = y[np.abs(y) >= peak * 0.08]
    if len(active) < 16:
        active = y
    rms = float(np.sqrt(np.mean(active * active)))
    if rms < 1e-5:
        return y
    max_g = 10.0 ** (max_db / 20.0)
    gain = max(1.0 / max_g, min(max_g, target_rms / rms))
    out = y * gain
    new_peak = float(np.abs(out).max())
    if new_peak > 0.94:
        out = out * (0.92 / new_peak)
    return out.astype(np.float32)

# Exact IPA overrides for Thai slang/loanwords where f5_tts_th's G2P drops -w or turns -ล into -n
# (e.g. ชิล -> tɕʰin "ชิน", ชิว -> tɕʰíʔ "ชิ", ฮีล/ฮิล -> hiː "ฮี", ฟีลกู๊ด -> fiː lákúːt, บิวตี้ -> bìʔ wátîː)
TH_WORD_IPA_OVERRIDES = [
    (r'ฟีลกู๊ด|ฟีลกู้ด|ฟิลกู๊ด', 'fiw kúːt'),
    (r'ฟีลลิ่ง|ฟิลลิ่ง', 'fiw lîŋ'),
    (r'บิวตี้', 'biw tîː'),
    (r'ชิลล์|ชิล|ชิว(?!หา)', 'tɕʰiw'),
    (r'ฮีลล์|ฮีล|ฮิลล์|ฮิล|ฮิว', 'hiw'),
    (r'ฟีลล์|ฟีล', 'fiw'),
    (r'ดีลเลอร์|ดีลเล่อร์', 'diw lə̂ː'),
    (r'ดีล', 'diw'),
    (r'สะกิล|สกิล', 'sàkiw'),
    (r'บิวต์|บิวท์', 'biw'),
    (r'เรียลไทม์', 'riəw tʰaːm'),
    (r'เรียล', 'riəw'),
]
_TH_IPA_SPLIT_RE = re.compile('(' + '|'.join(p for p, _ in TH_WORD_IPA_OVERRIDES) + ')')
_TH_IPA_COMPILED = [(re.compile('^' + p + '$'), ipa) for p, ipa in TH_WORD_IPA_OVERRIDES]

# Join split loanword -er syllables & remove awkward glottal breaks inside loanwords in IPA
_IPA_ER_SUFFIX = r'(?:d|t|p|k|b|s|m|n|l|w|f|tɕ|kʰ|tɕʰ|tʰ|pʰ)ə̂ː'

def _polish_ipa(ipa):
    ipa = re.sub(r'(\S)\s+(' + _IPA_ER_SUFFIX + r')\b', r'\1\2', ipa)
    ipa = re.sub(r'\bsàʔ\s+', 'sà', ipa)
    ipa = ipa.replace('pʰoː síʔ tɕʰân', 'pʰoːsítɕʰân')
    ipa = re.sub(r'\s{2,}', ' ', ipa)
    return ipa


def _install_runtime_patches():
    """Patch f5_tts_th runtime bugs: broken Thai loanword G2P (-ิว/-ิล/-ีล), IPA joining, and temp WAV leak."""
    import f5_tts_th.utils_infer as _ui
    if getattr(_ui, '_lemo_runtime_patched', False):
        return
    _orig_g2p = _ui.th_to_g2p
    def _patched_th_to_g2p(text):
        s = str(text or '')
        if not _TH_IPA_SPLIT_RE.search(s):
            return _polish_ipa(_orig_g2p(s))
        parts = _TH_IPA_SPLIT_RE.split(s)
        ipa_chunks = []
        for idx, part in enumerate(parts):
            if not part or not part.strip():
                continue
            if idx % 2 == 1:
                matched_ipa = None
                for cre, ipa in _TH_IPA_COMPILED:
                    if cre.match(part):
                        matched_ipa = ipa
                        break
                if matched_ipa:
                    ipa_chunks.append(matched_ipa)
                    continue
            raw_ipa = _orig_g2p(part.strip()).strip().rstrip('.')
            if raw_ipa:
                ipa_chunks.append(raw_ipa)
        joined = _polish_ipa(' '.join(ipa_chunks)).strip()
        return (joined + '.') if joined else ''
    _ui.th_to_g2p = _patched_th_to_g2p

    if hasattr(_ui, 'preprocess_ref_audio_text'):
        _orig_prep = _ui.preprocess_ref_audio_text
        _proc_tmp_dir = tempfile.mkdtemp(prefix='lemo_f5_')
        def _tracked_prep(*args, **kwargs):
            # Isolate F5-TTS temp WAVs into a process-private subdir so parallel runs never delete each other's /tmp/*.wav
            prev_tmp = tempfile.tempdir
            tempfile.tempdir = _proc_tmp_dir
            try:
                return _orig_prep(*args, **kwargs)
            finally:
                tempfile.tempdir = prev_tmp
        _ui.preprocess_ref_audio_text = _tracked_prep
        _ui._lemo_proc_tmp_dir = _proc_tmp_dir

    _ui._lemo_runtime_patched = True


def _cleanup_leaked_tmps():
    try:
        import shutil
        import f5_tts_th.utils_infer as _ui
        d = getattr(_ui, '_lemo_proc_tmp_dir', None)
        if d and os.path.isdir(d):
            shutil.rmtree(d, ignore_errors=True)
    except Exception:
        pass


# Curated natural spoken Thai phonetics for common English words/terms
EN_PHONETIC_DICT = {
    'trader': 'เทรดเด้อร์', 'traders': 'เทรดเด้อร์', 'trading': 'เทรดดิ้ง', 'trade': 'เทรด',
    'scalper': 'สะแค็วเป้อร์', 'scalpers': 'สะแค็วเป้อร์', 'scalping': 'สะแค็วปิ้ง',
    'day': 'เดย์', 'swing': 'สะวิง', 'position': 'โพซิชั่น', 'order': 'ออเด้อร์', 'orders': 'ออเด้อร์',
    'market': 'มาร์เก็ต', 'markets': 'มาร์เก็ต', 'chart': 'ชาร์ต', 'charts': 'ชาร์ต',
    'candle': 'แคนเดิ้ล', 'candlestick': 'แคนเดิ้ลสะติก', 'trend': 'เทรนด์', 'trends': 'เทรนด์',
    'profit': 'พรอฟิต', 'loss': 'ลอส', 'stop': 'สะต็อป', 'target': 'ทาร์เก็ต',
    'entry': 'เอ็นทรี', 'exit': 'เอ็กซิต', 'risk': 'ริสก์', 'reward': 'รีวอร์ด',
    'long': 'ลอง', 'short': 'ชอร์ต', 'bull': 'บูล', 'bear': 'แบร์', 'breakout': 'เบรกเอาต์',
    'support': 'ซัพพอร์ต', 'resistance': 'รีซิสแตนซ์', 'volume': 'วอลุ่ม', 'timeframe': 'ไทม์เฟรม',
    'stock': 'สะต็อก', 'stocks': 'สะต็อก', 'forex': 'ฟอเร็กซ์', 'crypto': 'คริบโต',
    'bitcoin': 'บิตคอยน์', 'ethereum': 'อีเธอเรียม', 'gold': 'โกลด์', 'futures': 'ฟิวเจ้อร์ส',
    'investor': 'อินเวสเต้อร์', 'invest': 'อินเวสต์', 'portfolio': 'พอร์ตโฟลิโอ', 'broker': 'โบรกเก้อร์',
    'style': 'สะตาย', 'styles': 'สะตาย', 'studio': 'สะตูดิโอ', 'video': 'วิดีโอ',
    'youtube': 'ยูทูบ', 'tiktok': 'ติ๊กต็อก', 'facebook': 'เฟซบุ๊ก', 'instagram': 'อินสะตาแกรม',
    'content': 'คอนเทนต์', 'creator': 'ครีเอเต้อร์', 'storyboard': 'สะตอรี่บอร์ด', 'script': 'สะคริป',
    'scene': 'ซีน', 'shot': 'ช็อต', 'camera': 'คาเมร่า', 'render': 'เรนเด้อร์', 'export': 'เอ็กซ์พอร์ต',
    'audio': 'ออดิโอ', 'voice': 'วอยซ์', 'music': 'มิวสิก', 'sound': 'ซาวด์', 'effect': 'เอฟเฟกต์',
    'server': 'เซิร์ฟเว่อร์', 'browser': 'บราวเซ่อร์', 'computer': 'คอมพิวเต้อร์', 'software': 'ซอฟต์แวร์',
    'hardware': 'ฮาร์ดแวร์', 'system': 'ซิสเต็ม', 'data': 'เดต้า', 'cloud': 'คลาวด์',
    'model': 'โมเดล', 'agent': 'เอเจนต์', 'prompt': 'พรอมต์', 'code': 'โค้ด', 'coding': 'โค้ดดิ้ง',
    'developer': 'ดีเวลลอปเป้อร์', 'programmer': 'โปรแกรมเม่อร์', 'designer': 'ดีไซเน่อร์',
    'design': 'ดีไซน์', 'user': 'ยูสเซ่อร์', 'app': 'แอป', 'web': 'เว็บ', 'online': 'ออนไลน์',
    'offline': 'ออฟไลน์', 'pro': 'โปร', 'plus': 'พลัส', 'max': 'แม็กซ์', 'mini': 'มินิ',
    'version': 'เว่อร์ชั่น', 'update': 'อัปเดต', 'feature': 'ฟีเจ้อร์', 'profile': 'โปรไฟล์',
    'series': 'ซีรีส์', 'episode': 'เอพพิโสด', 'season': 'ซีซั่น', 'chapter': 'แชปเต้อร์',
    'intro': 'อินโทร', 'outro': 'เอาต์โทร', 'hook': 'ฮุก', 'story': 'สะตอรี่',
    'hello': 'เฮลโล', 'test': 'เทสต์', 'ok': 'โอเค', 'okay': 'โอเค', 'new': 'นิว',
    'coffee': 'คอฟฟี่', 'cafe': 'คาเฟ่', 'science': 'ไซเอนซ์', 'machine': 'แมชชีน',
    'future': 'ฟิวเจ้อร์', 'world': 'เวิลด์', 'earth': 'เอิร์ธ', 'space': 'สะเปซ',
    'cosmic': 'คอสมิก', 'magic': 'เมจิก', 'hero': 'ฮีโร่', 'legend': 'เลเจนด์',
    'anime': 'อนิเมะ', 'manga': 'มังงะ', 'comic': 'คอมิก', 'film': 'ฟิล์ม', 'movie': 'มูฟวี่',
    'game': 'เกม', 'pixel': 'พิกเซล', 'neon': 'นีออน', 'cyber': 'ไซเบ้อร์', 'retro': 'เรโทร',
    'ai': 'เอ ไอ', 'ep': 'อี พี', 'fx': 'เอฟ เอ็กซ์', 'ui': 'ยู ไอ', 'ux': 'ยู เอ็กซ์',
    'api': 'เอ พี ไอ', 'btc': 'บี ที ซี', 'eth': 'อี ที เอช', 'usd': 'ยู เอส ดี',
    'ceo': 'ซี อี โอ', 'roi': 'อาร์ โอ ไอ', 'kpi': 'เค พี ไอ', 'gdp': 'จี ดี พี',
    'etf': 'อี ที เอฟ', 'ipo': 'ไอ พี โอ', 'fomo': 'โฟโม่', 'dca': 'ดี ซี เอ',
    'hd': 'เอช ดี', '4k': 'โฟร์ เค', '3d': 'ทรี ดี', '2d': 'ทู ดี', 'vr': 'วี อาร์',
    'aeon': 'อีออน', 'soph': 'ซอบ', 'aur': 'ออร์',
}

LETTER_TH = {
    'A': 'เอ', 'B': 'บี', 'C': 'ซี', 'D': 'ดี', 'E': 'อี', 'F': 'เอฟ', 'G': 'จี',
    'H': 'เอช', 'I': 'ไอ', 'J': 'เจ', 'K': 'เค', 'L': 'แอล', 'M': 'เอ็ม', 'N': 'เอ็น',
    'O': 'โอ', 'P': 'พี', 'Q': 'คิว', 'R': 'อาร์', 'S': 'เอส', 'T': 'ที', 'U': 'ยู',
    'V': 'วี', 'W': 'ดับเบิลยู', 'X': 'เอ็กซ์', 'Y': 'วาย', 'Z': 'แซด',
}

THAI_DIGITS = str.maketrans('๐๑๒๓๔๕๖๗๘๙', '0123456789')
_TH_NUM_UNITS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน']
_TH_NUM_WORDS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า']


def _int_to_thai(n):
    """Accurate Thai integer spelling fixing f5_tts_th's broken 31/41/51/101 'เอ็ด' bug."""
    if n < 0:
        return 'ลบ' + _int_to_thai(-n)
    if n == 0:
        return 'ศูนย์'
    if n >= 1_000_000:
        high = n // 1_000_000
        low = n % 1_000_000
        return _int_to_thai(high) + 'ล้าน' + (_int_to_thai(low) if low else '')
    s = str(n)
    L = len(s)
    out = []
    for i, ch in enumerate(s):
        d = int(ch)
        pos = L - 1 - i
        if d == 0:
            continue
        if pos == 0 and d == 1 and L > 1:
            out.append('เอ็ด')
        elif pos == 1 and d == 2:
            out.append('ยี่สิบ')
        elif pos == 1 and d == 1:
            out.append('สิบ')
        else:
            out.append(_TH_NUM_WORDS[d] + _TH_NUM_UNITS[pos])
    return ''.join(out)


def _normalize_thai_numbers(text):
    """Normalize Thai numerals, ratios (16:9), times (14:30), decimals (1.5), and attached numbers (30วินาที)."""
    s = text.translate(THAI_DIGITS)
    def _ratio_or_time(m):
        a, b = int(m.group(1)), int(m.group(2))
        if (a, b) in ((16, 9), (9, 16), (4, 3), (21, 9), (1, 1)):
            return f' {_int_to_thai(a)} ต่อ {_int_to_thai(b)} '
        if 0 <= a <= 23 and 0 <= b <= 59 and len(m.group(2)) == 2:
            if b == 0:
                return f' {_int_to_thai(a)} นาฬิกา '
            return f' {_int_to_thai(a)} นาฬิกา {_int_to_thai(b)} นาที '
        return f' {_int_to_thai(a)} ต่อ {_int_to_thai(b)} '
    s = re.sub(r'\b(\d{1,2}):(\d{1,2})\b', _ratio_or_time, s)

    def _decimal(m):
        whole = _int_to_thai(int(m.group(1).replace(',', '')))
        frac = ' '.join(_TH_NUM_WORDS[int(c)] for c in m.group(2))
        return f' {whole}จุด{frac} '
    s = re.sub(r'(\d[\d,]*)\.(\d+)', _decimal, s)

    # Leading-zero codes / phone numbers (e.g. 007, 0812345678) read digit-by-digit
    s = re.sub(r'(?<![0-9])0\d+(?![0-9])', lambda m: ' ' + ' '.join(_TH_NUM_WORDS[int(c)] for c in m.group(0)) + ' ', s)

    def _plain_int(m):
        raw = m.group(0).replace(',', '')
        if len(raw) > 9:
            return ' ' + ' '.join(_TH_NUM_WORDS[int(c)] for c in raw) + ' '
        return ' ' + _int_to_thai(int(raw)) + ' '
    s = re.sub(r'\d[\d,]*', _plain_int, s)
    return s


TH_LOANWORD_FIXES = [
    (r'สแคลปเปอ(?:ร์)?', 'สะแค็วเป้อร์'),
    (r'สแคลเปอ(?:ร์)?', 'สะแค็วเป้อร์'),
    (r'สแคลป์เปอ(?:ร์)?', 'สะแค็วเป้อร์'),
    (r'เบราว์เซอ(?:ร์)?', 'บราวเซ่อร์'),
    (r'เบราเซอ(?:ร์)?', 'บราวเซ่อร์'),
    (r'สไตล์', 'สะตาย'),
    (r'สวิง', 'สะวิง'),
    (r'สวิตช์', 'สะวิตช์'),
    (r'สเกล', 'สะเกล'),
    (r'สแกน', 'สะแกน'),
    (r'สเปซ', 'สะเปซ'),
    (r'สตรีม', 'สะตรีม'),
    (r'สกรีน', 'สะกรีน'),
    (r'สกิล', 'สะกิล'),
    (r'สตาร์ต', 'สะตาร์ต'),
    (r'สตาร์ท', 'สะตาร์ต'),
    (r'สต็อก', 'สะต็อก'),
    (r'สตอรี(?:่)?', 'สะตอรี่'),
    (r'สเตจ', 'สะเตจ'),
    (r'สไลด์', 'สะไลด์'),
    (r'สปอต', 'สะปอต'),
    (r'สคริปต์', 'สะคริป'),
    (r'สตูดิโอ', 'สะตูดิโอ'),
    (r'สปีด', 'สะปีด'),
    (r'สเปก', 'สะเปก'),
    (r'สเปค', 'สะเปก'),
    (r'สกอร์', 'สะกอร์'),
    (r'สแตนด์', 'สะแตนด์'),
    (r'สเต็ป', 'สะเต็ป'),
    (r'สเตป', 'สะเต็ป'),
    (r'สเปรด', 'สะเปรด'),
    (r'คริปโต', 'คริบโต'),
    (r'(โพซิ|เวอร์|เว่อร์|ฟังก์|แอปพลิเค|แอนิเม|โปรโม|โม|แอ็ก|แอค|คอนเนก|คอลเลก|โซลู|อินโนเว|เนวิเก|พรีเซนเท|ออโตเม|โลเค|โนติฟิเค)ชัน(?!่)', r'\1ชั่น'),
]


def _english_fallback_th(word):
    """Best-effort spoken Thai phoneticizer for unknown ASCII words so THG2P never gets raw Latin letters."""
    low = word.lower()
    if low in EN_PHONETIC_DICT:
        return EN_PHONETIC_DICT[low]
    if word.isupper() and 2 <= len(word) <= 4:
        return ' '.join(LETTER_TH.get(ch, ch) for ch in word)
    s = low
    suffix = ''
    for eng_end, th_end in [
        ('tion', 'ชั่น'), ('sion', 'ชั่น'), ('ment', 'เมนต์'), ('ness', 'เนส'),
        ('ing', 'อิ้ง'), ('ers', 'เอ้อร์'), ('er', 'เอ้อร์'), ('or', 'เอ้อร์'),
        ('ty', 'ตี้'), ('ly', 'ลี่'), ('ry', 'รี่'),
    ]:
        if len(s) > len(eng_end) + 2 and s.endswith(eng_end):
            s = s[:-len(eng_end)]
            suffix = th_end
            break
    repl = [
        ('ph', 'ฟ'), ('sh', 'ช'), ('ch', 'ช'), ('th', 'ท'), ('wh', 'ว'), ('ck', 'ก'),
        ('qu', 'คว'), ('ng', 'ง'), ('oo', 'อู'), ('ee', 'อี'), ('ea', 'อี'), ('ai', 'เอ'),
        ('ay', 'เอ'), ('oa', 'โอ'), ('ou', 'เอา'), ('ow', 'เอา'), ('oi', 'ออย'), ('oy', 'ออย'),
        ('au', 'ออ'), ('aw', 'ออ'), ('ar', 'อาร์'), ('or', 'ออร์'),
    ]
    out = []
    i = 0
    while i < len(s):
        matched = False
        for k, v in repl:
            if s.startswith(k, i):
                out.append(v)
                i += len(k)
                matched = True
                break
        if matched:
            continue
        ch = s[i]
        m = {
            'a': 'อา', 'e': 'เอ', 'i': 'อิ', 'o': 'โอ', 'u': 'อุ', 'y': 'ย',
            'b': 'บ', 'c': 'ค', 'd': 'ด', 'f': 'ฟ', 'g': 'ก', 'h': 'ฮ',
            'j': 'จ', 'k': 'ค', 'l': 'ล', 'm': 'ม', 'n': 'น', 'p': 'พ',
            'r': 'ร', 's': 'ซ', 't': 'ท', 'v': 'ว', 'w': 'ว', 'x': 'กซ', 'z': 'ซ',
        }.get(ch, '')
        if m:
            out.append(m)
        i += 1
    res = ''.join(out) + suffix
    return res or word


def _expand_maiyamok_words(text):
    """Expand Thai maiyamok (ๆ) at WORD level instead of f5-tts-th's broken syllable-level duplication."""
    if 'ๆ' not in text:
        return text
    from pythainlp.tokenize import word_tokenize
    cleaned = re.sub(r'\s+ๆ', 'ๆ', text)
    tokens = word_tokenize(cleaned, engine='newmm')
    out = []
    for tok in tokens:
        if tok == 'ๆ':
            prev = ''
            for j in range(len(out) - 1, -1, -1):
                if out[j].strip():
                    prev = out[j]
                    break
            if prev:
                out.append(' ')
                out.append(prev)
        elif 'ๆ' in tok:
            parts = tok.split('ๆ')
            for idx, p in enumerate(parts):
                if p:
                    out.append(p)
                if idx < len(parts) - 1:
                    rep = p or (out[-1] if out else '')
                    if rep:
                        out.append(' ')
                        out.append(rep)
        else:
            out.append(tok)
    return ''.join(out)


def _fix_thai_er_tones(text):
    text = re.sub(r'เ([กจดตปอ])อร์(?!เซ็นต์)', r'เ\1้อร์', text)
    text = re.sub(r'(?<=[ก-์])เบอร์', 'เบ้อร์', text)
    text = re.sub(r'เ([คชซทนพฟมยรลวฮ])อร์', r'เ\1่อร์', text)
    return text


def clean_profile_key(v):
    key = str(v or '').strip().lower()
    if key.startswith('clone-'):
        key = key[6:]
    elif key.startswith('clone:'):
        key = key[6:]
    return key


def apply_glossary(text, glossary):
    if not glossary:
        return text
    s = text
    for item in sorted(glossary, key=lambda x: len(str(x.get('from', ''))), reverse=True):
        src = str(item.get('from', '')).strip()
        dst = str(item.get('to', '')).strip()
        if not src or not dst:
            continue
        if re.fullmatch(r'[A-Za-z0-9_-]+', src):
            s = re.sub(r'(?<![A-Za-z0-9_])' + re.escape(src) + r'(?![A-Za-z0-9_])', ' ' + dst + ' ', s, flags=re.IGNORECASE)
        else:
            s = s.replace(src, dst)
    return s


def normalize_spoken(text, glossary=None):
    s = str(text or '').strip()
    if not s:
        return ''
    s = re.sub(r'[*_`#]+', '', s)
    if glossary:
        s = apply_glossary(s, glossary)
    s = s.replace('%', ' เปอร์เซ็นต์ ')
    s = s.replace('฿', ' บาท ')
    s = s.replace('$', ' ดอลลาร์ ')
    s = _expand_maiyamok_words(s)
    s = _normalize_thai_numbers(s)
    s = re.sub(r'[A-Za-z][A-Za-z0-9\'-]*', lambda m: ' ' + _english_fallback_th(m.group(0)) + ' ', s)
    for pat, repl in TH_LOANWORD_FIXES:
        s = re.sub(pat, repl, s)
    s = _fix_thai_er_tones(s)
    s = re.sub(r'[—–…,:;!?()\[\]"/]+', ' ', s)
    s = re.sub(r'\s+', ' ', s).strip()
    return s


# ==================== INLINE EXPRESSION TAGS & SMART THAI CHUNKING ====================

STYLE_ALIASES = {
    'whisper': 'whisper', 'whispers': 'whisper', 'whispering': 'whisper', 'กระซิบ': 'whisper',
    'slow': 'slow', 'ช้า': 'slow',
    'fast': 'fast', 'quick': 'fast', 'เร็ว': 'fast',
    'excited': 'excited', 'happy': 'excited', 'energetic': 'excited', 'ตื่นเต้น': 'excited',
    'tired': 'tired', 'sleepy': 'tired', 'bored': 'tired', 'ง่วง': 'tired', 'เหนื่อย': 'tired',
    'calm': 'calm', 'warm': 'calm', 'gentle': 'calm', 'อบอุ่น': 'calm', 'นุ่ม': 'calm',
    'dramatic': 'dramatic', 'serious': 'dramatic', 'tense': 'dramatic', 'จริงจัง': 'dramatic',
    'sarcastic': 'sarcastic', 'sarcastically': 'sarcastic', 'deadpan': 'sarcastic', 'กวน': 'sarcastic',
    'angry': 'angry', 'shout': 'angry', 'shouts': 'angry', 'โกรธ': 'angry',
    'sad': 'sad', 'soft': 'sad', 'เศร้า': 'sad',
    'inner': 'inner', 'thought': 'inner', 'mind': 'inner', 'ในหัว': 'inner',
    'phone': 'phone', 'radio': 'phone', 'โทรศัพท์': 'phone',
    'normal': '', 'reset': '', 'ปกติ': '',
}

VOCAL_SFX_ALIASES = {
    'sigh': 'sigh', 'sighs': 'sigh', 'ถอนหายใจ': 'sigh',
    'laugh': 'laugh', 'laughs': 'laugh', 'chuckle': 'laugh', 'chuckles': 'laugh', 'หัวเราะ': 'laugh',
    'gasp': 'gasp', 'gasps': 'gasp', 'ตกใจ': 'gasp',
    'ahem': 'ahem', 'cough': 'ahem', 'clears throat': 'ahem', 'กระแอม': 'ahem',
    'breath': 'breath', 'inhale': 'breath', 'หายใจ': 'breath',
}

STYLE_PARAMS = {
    '':          {'speed_mul': 1.00, 'cfg_add': 0.0},
    'whisper':   {'speed_mul': 0.88, 'cfg_add': -0.35},
    'slow':      {'speed_mul': 0.85, 'cfg_add': 0.05},
    'fast':      {'speed_mul': 1.08, 'cfg_add': 0.10},
    'excited':   {'speed_mul': 1.05, 'cfg_add': 0.25},
    'tired':     {'speed_mul': 0.86, 'cfg_add': -0.20},
    'calm':      {'speed_mul': 0.92, 'cfg_add': -0.10},
    'dramatic':  {'speed_mul': 0.89, 'cfg_add': 0.30},
    'sarcastic': {'speed_mul': 0.93, 'cfg_add': 0.15},
    'angry':     {'speed_mul': 1.04, 'cfg_add': 0.40},
    'sad':       {'speed_mul': 0.86, 'cfg_add': -0.15},
    'inner':     {'speed_mul': 0.94, 'cfg_add': -0.10},
    'phone':     {'speed_mul': 1.00, 'cfg_add': 0.05},
}

_CLAUSE_SPLIT_WORDS = {
    'แต่', 'แล้ว', 'เพราะ', 'หรือ', 'ซึ่ง', 'เพื่อ', 'จน', 'ก่อน', 'หลัง',
    'นะ', 'ครับ', 'ค่ะ', 'เลย', 'สิ', 'ด้วย', 'อยู่', 'นั้น', 'นี้',
}


def _auto_chunk_thai(clause, max_chars=52):
    """Split a long Thai clause at natural spaces or pythainlp phrase boundaries so F5-TTS breathes naturally."""
    s = clause.strip()
    if not s:
        return []
    # Count non-combining visible characters (ignore Thai tone/vowel marks for length check)
    def vis_len(t):
        return len(re.sub(r'[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]', '', t))

    if vis_len(s) <= max_chars:
        return [(s, 0.0)]

    # 1. Prefer splitting at explicit Thai spaces (where Thai writers naturally breathe!)
    if ' ' in s:
        words = [w for w in s.split(' ') if w]
        chunks = []
        cur = ''
        for w in words:
            cand = (cur + ' ' + w).strip() if cur else w
            if cur and vis_len(cand) > max_chars and vis_len(cur) >= 14:
                chunks.append((cur, 0.17))
                cur = w
            else:
                cur = cand
        if cur:
            chunks.append((cur, 0.0))
        if len(chunks) > 1:
            # Recursively handle any single space-free giant word block
            final = []
            for text_c, pause_c in chunks:
                if vis_len(text_c) > max_chars + 12:
                    sub = _auto_chunk_thai(text_c, max_chars)
                    for si, (st, sp) in enumerate(sub):
                        final.append((st, pause_c if si == len(sub) - 1 else sp))
                else:
                    final.append((text_c, pause_c))
            return final

    # 2. Fallback: split spaceless long Thai text using pythainlp word boundaries near ~42-50 chars
    try:
        from pythainlp.tokenize import word_tokenize
        toks = word_tokenize(s, engine='newmm')
    except Exception:
        toks = [s]
    if len(toks) <= 2:
        return [(s, 0.0)]

    out = []
    cur = ''
    for idx, tok in enumerate(toks):
        cand = cur + tok
        vl = vis_len(cand)
        if cur and (vl >= max_chars or (vl >= int(max_chars * 0.72) and tok in _CLAUSE_SPLIT_WORDS)):
            if tok in _CLAUSE_SPLIT_WORDS and vl <= max_chars + 8 and tok in {'นะ', 'ครับ', 'ค่ะ', 'เลย', 'สิ'}:
                out.append((cand.strip(), 0.15))
                cur = ''
            else:
                out.append((cur.strip(), 0.15))
                cur = tok
        else:
            cur = cand
    if cur.strip():
        out.append((cur.strip(), 0.0))
    if out:
        out[-1] = (out[-1][0], 0.0)
    return out


def _split_text_with_dynamic_pauses(text_chunk):
    """Split text on explicit pacing symbols (`//`, `...`, `—`, `/`, `!?`, newlines) with natural pause durations."""
    pattern = re.compile(r'(//|\.{3,}|…|—|–|\n+|(?<![A-Za-z0-9])/(?![A-Za-z0-9])|(?<=\S)[!?]+(?=\s+\S))')
    parts = pattern.split(text_chunk)
    out = []
    i = 0
    while i < len(parts):
        seg = parts[i].strip()
        delim = parts[i + 1] if i + 1 < len(parts) else ''
        i += 2
        pause = 0.0
        if delim:
            if delim.startswith('//') or '\n' in delim:
                pause = 0.40
            elif '...' in delim or '…' in delim:
                pause = 0.48
            elif delim in ('—', '–'):
                pause = 0.30
            elif delim == '/':
                pause = 0.18
            elif '!' in delim or '?' in delim:
                pause = 0.34
        if seg:
            sub = _auto_chunk_thai(seg, max_chars=52)
            for si, (st, sp) in enumerate(sub):
                out.append((st, pause if si == len(sub) - 1 else sp))
        elif pause > 0 and out:
            prev_t, prev_p = out[-1]
            out[-1] = (prev_t, min(1.8, max(prev_p, pause)))
    return out


def parse_script_events(raw_text, default_emotion=''):
    """Parse raw text with inline `[whisper]`, `[sigh]`, `[pause 0.6s]`, `/`, `...` into ordered render events."""
    base_style = STYLE_ALIASES.get(str(default_emotion or '').strip().lower(), str(default_emotion or '').strip().lower())
    cur_style = base_style
    events = []

    tag_re = re.compile(r'\[([^\[\]]{1,40})\]')
    pos = 0
    raw = str(raw_text or '')

    def _push_text(chunk, style_name):
        for txt, pause_after in _split_text_with_dynamic_pauses(chunk):
            if txt:
                events.append({'kind': 'speech', 'text': txt, 'style': style_name})
            if pause_after > 0:
                events.append({'kind': 'pause', 'sec': pause_after})

    for m in tag_re.finditer(raw):
        before = raw[pos:m.start()]
        if before.strip():
            _push_text(before, cur_style)
        pos = m.end()
        inner = m.group(1).strip().lower()

        # Closing tag like [/whisper] -> return to base style
        if inner.startswith('/'):
            cur_style = base_style
            continue

        # Pause tag: [pause 0.6s], [pause 0.8], [break 0.5s], [pause]
        pm = re.match(r'^(?:pause|break|wait|พัก)\s*([0-9]+(?:\.[0-9]+)?)?\s*(ms|s|วิ)?$', inner)
        if pm:
            val = float(pm.group(1)) if pm.group(1) else 0.55
            if pm.group(2) == 'ms':
                val /= 1000.0
            events.append({'kind': 'pause', 'sec': max(0.08, min(2.5, val))})
            continue

        # Vocal SFX tag: [sigh], [laugh], [gasp], [ahem]
        if inner in VOCAL_SFX_ALIASES:
            events.append({'kind': 'sfx', 'name': VOCAL_SFX_ALIASES[inner]})
            continue

        # Style / emotion switch tag: [whisper], [excited], [inner], ...
        if inner in STYLE_ALIASES:
            cur_style = STYLE_ALIASES[inner]
            continue

    tail = raw[pos:]
    if tail.strip():
        _push_text(tail, cur_style)

    # Trim trailing redundant pause
    while events and events[-1]['kind'] == 'pause':
        events.pop()
    return events


# ==================== DSP VOCAL STYLING & OFFLINE VOCAL SFX ====================

def _pink_noise(n, rng):
    """Lightweight pink-ish noise (1/f) for natural room tone & breath texture."""
    white = rng.standard_normal(n).astype(np.float32)
    # 3-stage Paul Kellet approximation via FFT spectral tilt (fast & clean)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    scale = 1.0 / np.maximum(freqs, 30.0) ** 0.5
    scale[0] = 0.0
    pink = np.fft.irfft(spec * scale, n=n).astype(np.float32)
    peak = float(np.abs(pink).max()) or 1.0
    return pink / peak


def _band_filter_fft(y, lo_hz=None, hi_hz=None, sr=SR):
    n = len(y)
    if n < 8:
        return y
    spec = np.fft.rfft(y.astype(np.float32))
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    mask = np.ones_like(freqs, dtype=np.float32)
    if lo_hz:
        mask *= 1.0 / np.sqrt(1.0 + (lo_hz / np.maximum(freqs, 1.0)) ** 4)
    if hi_hz:
        mask *= 1.0 / np.sqrt(1.0 + (freqs / hi_hz) ** 4)
    return np.fft.irfft(spec * mask, n=n).astype(np.float32)


def _apply_vocal_dsp(y, style_name, sr=SR):
    """Apply subtle, natural DSP styling when an expression tag like [whisper] or [inner] is active."""
    if not style_name or len(y) < 32:
        return y
    rng = np.random.default_rng(1337 + len(y))
    x = y.astype(np.float32).copy()

    if style_name == 'whisper':
        # Hushed, intimate breathy whisper: thin bass, gentle air presence, envelope-followed breathiness
        hp = _band_filter_fft(x, lo_hz=420.0, hi_hz=6800.0, sr=sr)
        # Smooth amplitude envelope of voice to modulate subtle breath air
        win = max(16, int(0.025 * sr))
        env = np.convolve(np.abs(hp), np.ones(win, dtype=np.float32) / win, mode='same')
        air = _band_filter_fft(_pink_noise(len(hp), rng), lo_hz=1400.0, hi_hz=6500.0, sr=sr)
        out = hp * 0.62 + air * env * 0.42
        return (out * 0.82).astype(np.float32)

    if style_name == 'inner':
        # Inner monologue / voice in head: warm focused EQ + gentle short dreamy echo
        core = _band_filter_fft(x, lo_hz=180.0, hi_hz=4800.0, sr=sr)
        pad = int(0.32 * sr)
        out = np.zeros(len(core) + pad, dtype=np.float32)
        out[:len(core)] += core * 0.88
        for delay_s, g in [(0.065, 0.22), (0.135, 0.14), (0.215, 0.08)]:
            d = int(delay_s * sr)
            tail = _band_filter_fft(core, lo_hz=300.0, hi_hz=3200.0, sr=sr)
            out[d:d + len(tail)] += tail * g
        return out

    if style_name == 'phone':
        # Telephone / walkie-talkie filter
        bp = _band_filter_fft(x, lo_hz=360.0, hi_hz=3200.0, sr=sr)
        return (np.tanh(bp * 2.2) * 0.62).astype(np.float32)

    if style_name == 'tired':
        soft = _band_filter_fft(x, lo_hz=70.0, hi_hz=4400.0, sr=sr)
        return (soft * 0.86).astype(np.float32)

    if style_name == 'dramatic':
        # Subtle warm cinematic presence + tiny dark room reflection
        pad = int(0.18 * sr)
        out = np.zeros(len(x) + pad, dtype=np.float32)
        out[:len(x)] += x
        d = int(0.048 * sr)
        out[d:d + len(x)] += _band_filter_fft(x, lo_hz=200.0, hi_hz=2600.0, sr=sr) * 0.13
        return out

    return x


def _make_vocal_sfx(name, voice_key='him', sr=SR):
    """Load custom studio/voices/sfx/<name>.wav if present, otherwise synthesize a clean subtle organic breath/beat cue."""
    sfx_dir = os.path.join(ROOT, 'studio', 'voices', 'sfx')
    for cand in [f'{voice_key}-{name}.wav', f'{name}.wav']:
        p = os.path.join(sfx_dir, cand)
        if os.path.isfile(p):
            y, file_sr = sf.read(p, dtype='float32')
            if y.ndim > 1:
                y = y.mean(axis=1)
            if file_sr != sr:
                try:
                    import soxr
                    y = soxr.resample(y, file_sr, sr, quality='HQ')
                except Exception:
                    try:
                        from scipy.signal import resample_poly
                        g = math.gcd(int(sr), int(file_sr))
                        y = resample_poly(y, int(sr) // g, int(file_sr) // g).astype(np.float32)
                    except Exception:
                        n_out = max(1, int(round(len(y) * sr / file_sr)))
                        y = np.interp(np.linspace(0, len(y) - 1, n_out), np.arange(len(y)), y).astype(np.float32)
            return (y * 0.72).astype(np.float32)

    rng = np.random.default_rng(abs(hash((name, voice_key))) % (2**31))
    is_fem = 'she' in str(voice_key).lower()
    f0 = 215.0 if is_fem else 125.0

    if name == 'sigh':
        dur = 0.58
        n = int(dur * sr)
        t = np.linspace(0.0, dur, n, dtype=np.float32)
        env = np.maximum(0.0, np.sin(np.pi * (t / dur) ** 0.72)) ** 1.4
        breath = _band_filter_fft(_pink_noise(n, rng), lo_hz=320.0, hi_hz=2600.0, sr=sr)
        pitch = f0 * np.exp(-0.55 * t)
        phase = 2.0 * np.pi * np.cumsum(pitch) / sr
        hum = np.sin(phase) * 0.16 * np.exp(-3.2 * t)
        return ((breath * 0.22 + hum) * env).astype(np.float32)

    if name == 'gasp':
        dur = 0.26
        n = int(dur * sr)
        t = np.linspace(0.0, dur, n, dtype=np.float32)
        env = (t / dur) ** 0.55 * np.exp(-5.0 * np.maximum(0.0, t - 0.12))
        air = _band_filter_fft(_pink_noise(n, rng), lo_hz=700.0, hi_hz=4600.0, sr=sr)
        return (air * env * 0.28).astype(np.float32)

    if name == 'laugh':
        # Light dry chuckle "heh-heh"
        dur = 0.44
        n = int(dur * sr)
        t = np.linspace(0.0, dur, n, dtype=np.float32)
        bursts = (
            np.exp(-((t - 0.08) / 0.042) ** 2) * 1.0 +
            np.exp(-((t - 0.21) / 0.040) ** 2) * 0.78 +
            np.exp(-((t - 0.33) / 0.045) ** 2) * 0.52
        )
        air = _band_filter_fft(_pink_noise(n, rng), lo_hz=450.0, hi_hz=3400.0, sr=sr)
        tone = np.sin(2.0 * np.pi * (f0 * 1.15) * t) * 0.22
        return ((air * 0.24 + tone) * bursts).astype(np.float32)

    if name == 'ahem':
        dur = 0.34
        n = int(dur * sr)
        t = np.linspace(0.0, dur, n, dtype=np.float32)
        env = np.exp(-((t - 0.09) / 0.04) ** 2) * 0.8 + np.exp(-((t - 0.22) / 0.05) ** 2) * 1.0
        raw = _band_filter_fft(_pink_noise(n, rng), lo_hz=240.0, hi_hz=1800.0, sr=sr)
        buzz = np.sin(2.0 * np.pi * (f0 * 0.9) * t) * 0.25
        return ((raw * 0.26 + buzz) * env).astype(np.float32)

    # Default light inhale breath
    dur = 0.22
    n = int(dur * sr)
    t = np.linspace(0.0, dur, n, dtype=np.float32)
    env = np.maximum(0.0, np.sin(np.pi * t / dur)) ** 1.3
    air = _band_filter_fft(_pink_noise(n, rng), lo_hz=600.0, hi_hz=3600.0, sr=sr)
    return (air * env * 0.14).astype(np.float32)


def _room_tone(sec, seed=42, sr=SR):
    n = max(1, int(round(sec * sr)))
    if n < 32:
        return np.zeros(n, dtype=np.float32)
    rng = np.random.default_rng(seed)
    return (_pink_noise(n, rng) * 0.0011).astype(np.float32)


def trim_silence(y, sr=SR):
    y = np.asarray(y, dtype=np.float32)
    np.nan_to_num(y, copy=False, nan=0.0, posinf=0.0, neginf=0.0)
    if y.ndim > 1:
        y = y.mean(axis=1)
    peak = float(np.abs(y).max()) if len(y) else 0.0
    if peak <= 1e-4:
        return y
    nz = np.where(np.abs(y) > peak * 0.016)[0]
    if len(nz):
        y = y[max(0, nz[0] - int(0.04 * sr)): min(len(y), nz[-1] + int(0.12 * sr))]
    if peak > 0.95:
        y = y * (0.92 / peak)
    # Soft 10ms fade edges to avoid clicks
    fade = min(int(0.010 * sr), len(y) // 4)
    if fade > 2:
        ramp = np.linspace(0.0, 1.0, fade, dtype=np.float32)
        y = y.copy()
        y[:fade] *= ramp
        y[-fade:] *= ramp[::-1]
    return y.astype(np.float32)


def _stitch_with_crossfade(chunks, sr=SR, xfade_ms=14):
    """Concatenate audio chunks using gentle equal-power crossfades so pauses sound organic."""
    valid = [c for c in chunks if len(c) > 0]
    if not valid:
        return np.zeros(int(0.1 * sr), dtype=np.float32)
    if len(valid) == 1:
        return valid[0]
    xf = int(sr * xfade_ms / 1000.0)
    out = valid[0].astype(np.float32)
    for nxt in valid[1:]:
        nxt = nxt.astype(np.float32)
        ov = min(xf, len(out) // 3, len(nxt) // 3)
        if ov > 4:
            t = np.linspace(0.0, 0.5 * math.pi, ov, dtype=np.float32)
            fo = np.cos(t)
            fi = np.sin(t)
            mid = out[-ov:] * fo + nxt[:ov] * fi
            out = np.concatenate([out[:-ov], mid, nxt[ov:]])
        else:
            out = np.concatenate([out, nxt])
    return out


def resolve_profile(profiles, key, emotion=''):
    """Support multi-emotion refs (e.g. 'him-whisper', 'him-excited') with seamless fallback to base profile."""
    if emotion:
        ek = f"{key}-{str(emotion).strip().lower()}"
        if ek in profiles:
            return profiles[ek], True
    return profiles.get(key), False


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('lines')
    ap.add_argument('out_dir')
    ap.add_argument('--voice', default='him')
    ap.add_argument('--profiles', default=os.path.join(ROOT, 'studio', 'voices', 'profiles.json'))
    ap.add_argument('--model', default='v2')
    ap.add_argument('--step', type=int, default=32)
    ap.add_argument('--cfg', type=float, default=2.0)
    ap.add_argument('--cache-dir', default='')
    ap.add_argument('--glossary', default='')
    a = ap.parse_args()

    if not os.path.isfile(a.profiles):
        sys.exit(f'tts_clone.py: profiles file not found: {a.profiles}')
    profiles = json.load(open(a.profiles, encoding='utf-8'))
    lines = json.load(open(a.lines, encoding='utf-8'))
    glossary = []
    if a.glossary and os.path.isfile(a.glossary):
        try:
            glossary = json.load(open(a.glossary, encoding='utf-8'))
        except Exception:
            glossary = []

    os.makedirs(a.out_dir, exist_ok=True)
    cache_dir = a.cache_dir or os.path.join(a.out_dir, '.cache')
    os.makedirs(cache_dir, exist_ok=True)

    from f5_tts_th.tts import TTS
    _install_runtime_patches()

    tts = None
    dur = {}
    try:
        for L in lines:
            key = clean_profile_key(L.get('voice') or a.voice)
            emotion = str(L.get('emotion') or '').strip()
            base_prof, _ = resolve_profile(profiles, key, emotion)
            if not base_prof:
                sys.exit(f"tts_clone.py: unknown cloned voice profile '{key}' (available: {', '.join(profiles.keys())})")

            raw_input = str(L.get('say') or L.get('text') or '').strip()
            if not raw_input:
                continue

            events = parse_script_events(raw_input, default_emotion=emotion)
            norm_events = []
            ref_sigs = {}
            for ev in events:
                if ev['kind'] == 'speech':
                    nt = normalize_spoken(ev['text'], glossary)
                    if not nt:
                        continue
                    prof, used_emo_ref = resolve_profile(profiles, key, ev['style'])
                    if not prof:
                        prof = base_prof
                    ref_audio = prof['refAudio']
                    if not os.path.isabs(ref_audio):
                        ref_audio = os.path.join(ROOT, ref_audio)
                    if not os.path.isfile(ref_audio):
                        sys.exit(f"tts_clone.py: reference audio missing: {ref_audio}")
                    ref_sigs[(ref_audio, prof['refText'])] = (int(os.path.getmtime(ref_audio)), float(prof.get('speed') or 0.94))
                    norm_events.append({
                        'kind': 'speech',
                        'text': nt,
                        'style': ev['style'],
                        'ref_audio': ref_audio,
                        'ref_text': prof['refText'],
                        'prof_speed': float(prof.get('speed') or 0.94),
                        'used_emo_ref': used_emo_ref,
                    })
                else:
                    norm_events.append(ev)

            if not any(e['kind'] in ('speech', 'sfx') for e in norm_events):
                continue

            sfx_sigs = []
            sfx_dir = os.path.join(ROOT, 'studio', 'voices', 'sfx')
            for ev in norm_events:
                if ev['kind'] == 'sfx':
                    for cand in (f"{key}-{ev['name']}.wav", f"{ev['name']}.wav"):
                        sp_f = os.path.join(sfx_dir, cand)
                        if os.path.isfile(sp_f):
                            sfx_sigs.append((cand, int(os.path.getmtime(sp_f))))
                            break

            line_speed = float(L.get('speed') or 0)
            cache_payload = [
                NORM_VER, a.model, key, emotion, line_speed, a.step, a.cfg,
                sorted((k[0], k[1], v[0], v[1]) for k, v in ref_sigs.items()),
                sfx_sigs,
                [(e['kind'], e.get('text') or e.get('name') or e.get('sec'), e.get('style', ''), e.get('used_emo_ref', False), e.get('prof_speed', 0)) for e in norm_events],
            ]
            h = hashlib.sha1(json.dumps(cache_payload, ensure_ascii=False).encode('utf-8')).hexdigest()[:16]
            cached_wav = os.path.join(cache_dir, h + '.wav')

            y = None
            sr = SR
            if os.path.isfile(cached_wav) and os.path.getsize(cached_wav) > 1000:
                try:
                    y_c, sr_c = sf.read(cached_wav, dtype='float32')
                    if len(y_c) > int(0.10 * sr_c) and np.isfinite(y_c).all():
                        y, sr = y_c, sr_c
                except Exception:
                    y = None
                if y is None:
                    try:
                        os.remove(cached_wav)
                    except Exception:
                        pass
            if y is None:
                segs = []
                for idx_e, ev in enumerate(norm_events):
                    if ev['kind'] == 'pause':
                        segs.append(_room_tone(ev['sec'], seed=idx_e + 11, sr=SR))
                        continue
                    if ev['kind'] == 'sfx':
                        segs.append(_make_vocal_sfx(ev['name'], voice_key=key, sr=SR))
                        continue

                    if tts is None:
                        tts = TTS(model=a.model, hf_cache_dir=os.path.join(CACHE_ROOT, 'f5-tts-th'))

                    st = ev['style']
                    sp = STYLE_PARAMS.get(st, STYLE_PARAMS[''])
                    base_spd = line_speed if line_speed > 0 else ev['prof_speed']
                    # If user supplied a real emotion reference WAV, don't over-distort speed/cfg
                    spd = base_spd if ev['used_emo_ref'] else base_spd * sp['speed_mul']
                    if len(ev['text']) < 12:
                        spd = min(1.10, spd + 0.08)
                    spd = max(0.75, min(1.22, spd))
                    cfg = max(1.3, min(2.8, a.cfg + (0.0 if ev['used_emo_ref'] else sp['cfg_add'])))

                    voice_seed = 202501 + (int(hashlib.sha1(key.encode('utf-8')).hexdigest()[:6], 16) % 99991)
                    torch.manual_seed(voice_seed)
                    if torch.cuda.is_available():
                        torch.cuda.manual_seed_all(voice_seed)

                    wav = tts.infer(
                        ref_audio=ev['ref_audio'],
                        ref_text=ev['ref_text'],
                        gen_text=ev['text'],
                        step=a.step,
                        speed=spd,
                        cfg=cfg,
                    )
                    seg_y = trim_silence(wav, SR)
                    # Apply subtle DSP vocal styling for special delivery tags
                    if st in ('inner', 'phone', 'dramatic') or (st in ('whisper', 'tired') and not ev['used_emo_ref']):
                        seg_y = _apply_vocal_dsp(seg_y, st, SR)
                    seg_target = 0.082 if st in ('whisper', 'inner') else (0.138 if st in ('shout', 'angry') else 0.118)
                    seg_y = _level_active_rms(seg_y, target_rms=seg_target)
                    segs.append(seg_y)

                y = _stitch_with_crossfade(segs, SR, xfade_ms=14)
                part_wav = f"{cached_wav}.{os.getpid()}.part"
                try:
                    sf.write(part_wav, y, SR, format='WAV')
                    os.replace(part_wav, cached_wav)
                finally:
                    if os.path.exists(part_wav):
                        try:
                            os.remove(part_wav)
                        except Exception:
                            pass
                sr = SR

            out_wav = os.path.join(a.out_dir, f"{L['id']}.wav")
            sf.write(out_wav, y, sr)
            dur[L['id']] = round(len(y) / sr, 3)
            print(L['id'], dur[L['id']], L.get('text') or L.get('say') or '', flush=True)
    finally:
        _cleanup_leaked_tmps()

    with open(os.path.join(a.out_dir, 'dur.json'), 'w', encoding='utf-8') as f:
        json.dump(dur, f, indent=1)


if __name__ == '__main__':
    main()
