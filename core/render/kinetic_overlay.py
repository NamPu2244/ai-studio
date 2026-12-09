"""Transparent RGBA Kinetic Caption Overlay Generator & Compositor (Pure PIL + FFmpeg).
Usage:
    .venv/bin/python core/render/kinetic_overlay.py caption_spec.json in_video.mp4 out_video.mp4

Draws crisp Thai/English word-highlighted Kinetic Captions (or Clean bottom pill captions)
using bundled core/fonts/Kanit-Bold.ttf and composites directly onto in_video.mp4 via FFmpeg overlay.
Zero libass/freetype FFmpeg dependency required!
"""
import json
import os
import re
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FONTS_DIR = os.path.join(ROOT, 'core', 'fonts')

FONT_PATHS = [
    os.path.join(FONTS_DIR, 'Kanit-Bold.ttf'),
    os.path.join(FONTS_DIR, 'IBMPlexSansThai-Bold.ttf'),
    '/System/Library/Fonts/Thonburi.ttc',
    '/System/Library/Fonts/Supplemental/Arial Unicode.ttf',
]


def get_font(size):
    for p in FONT_PATHS:
        if os.path.isfile(p):
            try:
                return ImageFont.truetype(p, int(max(14, size)))
            except Exception:
                continue
    return ImageFont.load_default()


def strip_voice_tags(text):
    s = str(text or '')
    s = re.sub(r'\[[^\[\]]{1,40}\]', ' ', s)
    s = re.sub(r'\s*//\s*', ' ', s)
    s = re.sub(r'\s*/\s*', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


def segment_thai_with_spaces(text):
    clean = strip_voice_tags(text)
    if not clean:
        return []
    raw_toks = None
    try:
        from pythainlp.tokenize import word_tokenize
        raw_toks = word_tokenize(clean, engine='newmm', keep_whitespace=True)
    except Exception:
        raw_toks = re.split(r'(\s+)', clean)
    tokens = []
    pending_space = False
    for tok in (raw_toks or []):
        if not tok:
            continue
        if tok.isspace():
            pending_space = True
            continue
        piece = tok.strip()
        if not piece:
            continue
        if tokens and not pending_space and re.match(r'^[.,!?;:…ๆฯ"\')\]\}]+$', piece):
            tokens[-1]['w'] += piece
        else:
            tokens.append({'w': piece, 'space_before': bool(tokens and pending_space)})
        pending_space = False
    return tokens


def _char_weight(txt):
    stripped = re.sub(r'[\s\u0E31\u0E34-\u0E3A\u0E47-\u0E4E.,!?;:…"\'()\[\]]', '', str(txt or ''))
    return max(1, len(stripped))


def build_word_timeline(spec):
    dur = max(0.4, float(spec.get('duration', 3.0)))
    shot_start = float(spec.get('start', 0.0))
    t0 = max(0.02, float(spec.get('voiceStart') if spec.get('voiceStart') is not None else shot_start + 0.08) - shot_start)
    t1 = min(dur - 0.04, max(t0 + 0.35, float(spec.get('voiceEnd') if spec.get('voiceEnd') is not None else shot_start + dur - 0.12) - shot_start))

    raw_words = spec.get('words') or []
    w_valid = []
    for w in raw_words:
        txt = strip_voice_tags(w.get('word') or w.get('w') or '')
        if not txt:
            continue
        s = max(0.0, float(w.get('start', 0.0)) - shot_start)
        e = max(s + 0.05, float(w.get('end', s + 0.2)) - shot_start)
        w_valid.append({'w': txt, 's': min(dur, s), 'e': min(dur, e)})
    w_valid.sort(key=lambda item: item['s'])

    # Always prefer clean ground-truth script tokens so Whisper spelling/split glitches never appear on screen
    script_text = strip_voice_tags(spec.get('voice') or '')
    tokens = segment_thai_with_spaces(script_text) if script_text else []
    if not tokens:
        return [{'w': x['w'], 'space_before': i > 0, 's': x['s'], 'e': x['e']} for i, x in enumerate(w_valid)]

    weights = [_char_weight(tok['w']) for tok in tokens]
    total_w = max(1, sum(weights))

    if len(w_valid) >= 2:
        w_weights = [_char_weight(x['w']) for x in w_valid]
        w_total = max(1, sum(w_weights))
        knots = []
        acc = 0
        for x, wt in zip(w_valid, w_weights):
            f0 = acc / w_total
            acc += wt
            f1 = acc / w_total
            knots.append((f0, f1, x['s'], x['e']))

        def time_at(frac):
            f = max(0.0, min(1.0, frac))
            for i, (f0, f1, ks, ke) in enumerate(knots):
                if f <= f1 or i == len(knots) - 1:
                    span = max(1e-6, f1 - f0)
                    u = max(0.0, min(1.0, (f - f0) / span))
                    return ks + (ke - ks) * u
            return t1
    else:
        def time_at(frac):
            f = max(0.0, min(1.0, frac))
            return t0 + (t1 - t0) * f

    words = []
    acc = 0
    for tok, wt in zip(tokens, weights):
        f0 = acc / total_w
        acc += wt
        f1 = acc / total_w
        s = time_at(f0)
        e = max(s + 0.05, time_at(f1))
        words.append({'w': tok['w'], 'space_before': tok['space_before'], 's': s, 'e': min(dur, e)})
    return words


def group_phrases(words, max_chars):
    groups = []
    cur = []
    cur_len = 0
    for w in words:
        wlen = len(w['w']) + (1 if (cur and w.get('space_before')) else 0)
        near_limit = cur and cur_len >= int(max_chars * 0.68) and w.get('space_before')
        if cur and (near_limit or cur_len + wlen > max_chars):
            groups.append(cur)
            item = dict(w)
            item['space_before'] = False
            cur = [item]
            cur_len = len(w['w'])
        else:
            cur.append(w)
            cur_len += wlen
    if cur:
        groups.append(cur)
    return groups


def render_caption_band(W, band_h, grp, active_idx, font, style='kinetic'):
    im = Image.new('RGBA', (W, band_h), (0, 0, 0, 0))
    if not grp:
        return im.tobytes()
    d = ImageDraw.Draw(im)

    # Measure tokens horizontally with natural Thai spacing (NO fake gaps between adjacent Thai words)
    pad_x = 26
    pad_y = 14
    max_text_w = max(120, W - 48 - pad_x * 2)
    cur_font = font
    for _ in range(5):
        sp_bb = cur_font.getbbox(' ')
        space_w = max(6, (sp_bb[2] - sp_bb[0]) if sp_bb else int(getattr(cur_font, 'size', 28) * 0.25))
        parts = []
        total_w = 0
        max_h = 0
        for idx, item in enumerate(grp):
            txt = item['w']
            need_space = idx > 0 and (
                item.get('space_before')
                or (re.search(r'[A-Za-z0-9]$', grp[idx - 1]['w']) and re.match(r'^[A-Za-z0-9]', txt))
            )
            gap = space_w if need_space else 0
            bb = cur_font.getbbox(txt)
            tw = max(2, bb[2] - bb[0])
            th = max(20, bb[3] - bb[1])
            parts.append((txt, gap, tw, th, bb[1], idx == active_idx))
            total_w += gap + tw
            max_h = max(max_h, th)
        if total_w <= max_text_w or not hasattr(cur_font, 'size') or cur_font.size <= 16:
            break
        scale = max(0.6, (max_text_w / max(1, total_w)) * 0.96)
        cur_font = get_font(max(16, int(cur_font.size * scale)))

    pill_w = min(W - 48, total_w + pad_x * 2)
    pill_h = min(band_h - 12, max_h + pad_y * 2 + 8)
    px0 = (W - pill_w) // 2
    py0 = (band_h - pill_h) // 2

    # Dark frosted caption container pill
    d.rounded_rectangle(
        [px0, py0, px0 + pill_w, py0 + pill_h],
        radius=16,
        fill=(10, 12, 18, 206),
        outline=(255, 255, 255, 36),
        width=2,
    )

    x = max(px0 + pad_x // 2, (W - total_w) // 2)
    y_base = py0 + pad_y
    positions = []
    for (txt, gap, tw, th, top_off, is_act) in parts:
        x += gap
        positions.append((x, txt, tw, th, top_off, is_act))
        x += tw

    # Pass 1: Draw active word highlight pill behind text first so neighboring Thai vowels/tones are never clipped
    if style == 'kinetic':
        for (tx, txt, tw, th, top_off, is_act) in positions:
            if is_act:
                d.rounded_rectangle(
                    [tx - 4, py0 + 7, tx + tw + 4, py0 + pill_h - 7],
                    radius=10,
                    fill=(250, 204, 21, 240),
                )

    # Pass 2: Draw all words cleanly connected
    for (tx, txt, tw, th, top_off, is_act) in positions:
        if style == 'kinetic' and is_act:
            d.text((tx, y_base - top_off // 3), txt, font=cur_font, fill=(14, 16, 22, 255))
        else:
            d.text((tx + 2, y_base - top_off // 3 + 2), txt, font=cur_font, fill=(0, 0, 0, 185))
            d.text((tx, y_base - top_off // 3), txt, font=cur_font, fill=(248, 250, 252, 255))

    return im.tobytes()


def main():
    spec_path, in_mp4, out_mp4 = sys.argv[1], sys.argv[2], sys.argv[3]
    spec = json.load(open(spec_path, encoding='utf-8'))
    W = int(spec.get('width', 1920))
    H = int(spec.get('height', 1080))
    FPS = int(spec.get('fps', 24))
    DUR = max(0.4, float(spec.get('duration', 3.0)))
    style = str(spec.get('captionStyle') or 'kinetic')
    look = str(spec.get('lookFilter') or '').strip()

    is_portrait = H > W
    font_size = int(W * (0.044 if is_portrait else 0.029))
    font = get_font(font_size)
    band_h = max(96, int(font_size * 2.4))
    band_y = int(H * (0.81 if is_portrait else 0.855)) - band_h // 2
    band_y = max(0, min(H - band_h, band_y))

    words = build_word_timeline(spec)
    groups = group_phrases(words, max_chars=24 if is_portrait else 38)
    n_frames = max(1, int(round(DUR * FPS)))

    # Map each frame to (group_idx, active_word_idx) and cache rendered RGBA bands!
    blank_bytes = Image.new('RGBA', (W, band_h), (0, 0, 0, 0)).tobytes()
    cache = {}

    def state_at(t):
        for gi, grp in enumerate(groups):
            gs = grp[0]['s']
            ge = grp[-1]['e'] + 0.14
            if gs <= t <= ge:
                act = len(grp) - 1
                for wi, w in enumerate(grp):
                    if t <= w['e'] + 0.04:
                        act = wi
                        break
                return (gi, act if style == 'kinetic' else -1)
        return None

    fc = (
        f"[0:v]{look}[bg];[bg][1:v]overlay=0:{band_y}:shortest=1[vout]"
        if look
        else f"[0:v][1:v]overlay=0:{band_y}:shortest=1[vout]"
    )
    cmd = [
        'ffmpeg', '-y', '-loglevel', 'error',
        '-i', in_mp4,
        '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{W}x{band_h}', '-r', str(FPS), '-i', '-',
        '-filter_complex', fc, '-map', '[vout]', '-an',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
        '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
        out_mp4,
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    try:
        for fi in range(n_frames):
            st = state_at(fi / FPS)
            if st is None:
                buf = blank_bytes
            else:
                if st not in cache:
                    cache[st] = render_caption_band(W, band_h, groups[st[0]], st[1], font, style=style)
                buf = cache[st]
            try:
                proc.stdin.write(buf)
            except BrokenPipeError:
                # shortest=1 finished slightly before n_frames due to rounding
                break
    finally:
        try:
            proc.stdin.close()
        except Exception:
            pass
    rc = proc.wait()
    if rc != 0:
        sys.exit(f'kinetic_overlay.py: ffmpeg exited with {rc}')


if __name__ == '__main__':
    main()
