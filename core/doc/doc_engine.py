"""Data-Driven Netflix Documentary & CCTV Reconstruction Engine (Pure PIL + NumPy + FFmpeg).
Usage:
    .venv/bin/python core/doc/doc_engine.py spec.json out.mp4 [--stills still.jpg]

Inspired by Paul Kimmy's zero-drift evidence board & CCTV grammar, upgraded for Lemo Hybrid Studio:
  - Supports 16:9 (1920x1080), 9:16 (1080x1920), 1:1 (1080x1080) at any FPS.
  - Native Thai typography using bundled core/fonts/ (Kanit, IBM Plex Sans Thai, Noto Sans Thai).
  - Presets: crime | scandal | news | history | redacted | chat | cctv.
  - Exact pixel-tracked bounding boxes so highlights, circles, and connector lines NEVER drift.
  - Emits synced cinema SFX cues (boom, riser, whoosh, chat, thud, cctv) to cuesOut if requested.
"""
import argparse
import json
import math
import os
import re
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FONTS_DIR = os.path.join(ROOT, 'core', 'fonts')

THEMES = {
    'crime':   {'bg': (13, 15, 20), 'accent': (229, 9, 20),   'sec': (56, 189, 248), 'card': (20, 23, 30), 'style': 'grid',      'tag': 'CASE FILE // INVESTIGATION'},
    'scandal': {'bg': (16, 15, 19), 'accent': (245, 158, 11), 'sec': (229, 9, 20),   'card': (23, 22, 27), 'style': 'spotlight', 'tag': 'LEAKED MEMO // FINANCIAL'},
    'news':    {'bg': (14, 17, 23), 'accent': (229, 9, 20),   'sec': (56, 189, 248), 'card': (21, 25, 33), 'style': 'spotlight', 'tag': 'SPECIAL REPORT // BRIEFING'},
    'history': {'bg': (21, 19, 16), 'accent': (212, 175, 55), 'sec': (229, 9, 20),   'card': (28, 25, 21), 'style': 'map',       'tag': 'HISTORICAL ARCHIVE // DOSSIER'},
    'redacted':{'bg': (12, 14, 18), 'accent': (229, 9, 20),   'sec': (245, 158, 11), 'card': (22, 24, 30), 'style': 'grid',      'tag': 'TOP SECRET // REDACTED'},
    'chat':    {'bg': (12, 16, 22), 'accent': (56, 189, 248), 'sec': (229, 9, 20),   'card': (20, 25, 34), 'style': 'spotlight', 'tag': 'INTERCEPTED MESSAGES // LOG'},
    'cctv':    {'bg': (11, 16, 14), 'accent': (229, 9, 20),   'sec': (74, 222, 128), 'card': (16, 22, 19), 'style': 'grid',      'tag': 'CAM-04 // SURVEILLANCE'},
}

_FONT_CANDIDATES = {
    'bold': [
        os.path.join(FONTS_DIR, 'Kanit-Bold.ttf'),
        os.path.join(FONTS_DIR, 'IBMPlexSansThai-Bold.ttf'),
        os.path.join(FONTS_DIR, 'ChakraPetch-Bold.ttf'),
        '/System/Library/Fonts/Thonburi.ttc',
        '/System/Library/Fonts/Supplemental/Arial Unicode.ttf',
    ],
    'reg': [
        os.path.join(FONTS_DIR, 'IBMPlexSansThai-Regular.ttf'),
        os.path.join(FONTS_DIR, 'NotoSansThai-Regular.ttf'),
        '/System/Library/Fonts/Thonburi.ttc',
        '/System/Library/Fonts/Supplemental/Arial Unicode.ttf',
    ],
    'mono': [
        os.path.join(FONTS_DIR, 'ChakraPetch-Bold.ttf'),
        '/System/Library/Fonts/Supplemental/Ayuthaya.ttf',
        os.path.join(FONTS_DIR, 'IBMPlexSansThai-Bold.ttf'),
    ],
}
_FONT_CACHE = {}


def load_font(role='bold', size=32):
    key = (role, int(max(10, size)))
    if key in _FONT_CACHE:
        return _FONT_CACHE[key]
    for p in _FONT_CANDIDATES.get(role, _FONT_CANDIDATES['bold']):
        if os.path.isfile(p):
            try:
                f = ImageFont.truetype(p, key[1])
                _FONT_CACHE[key] = f
                return f
            except Exception:
                continue
    f = ImageFont.load_default()
    _FONT_CACHE[key] = f
    return f


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def ss(x):
    x = clamp(x)
    return x * x * (3.0 - 2.0 * x)


def ease_out(x):
    x = clamp(x)
    return 1.0 - (1.0 - x) ** 3


def wrap_thai_lines(text, font_obj, max_width, max_lines=5):
    clean = re.sub(r'\s+', ' ', str(text or '')).strip()
    if not clean:
        return []
    # Try segmenting Thai words via pythainlp if available, else smart whitespace + Thai cluster chunks
    tokens = []
    try:
        from pythainlp.tokenize import word_tokenize
        tokens = word_tokenize(clean, engine='newmm')
    except Exception:
        tokens = re.findall(r'\S+\s*|\s+', clean)

    lines = []
    cur = ''
    for tok in tokens:
        cand = cur + tok
        w = font_obj.getbbox(cand)[2]
        if w <= max_width or not cur:
            if w > max_width and not cur:
                # Split overly long single token char-by-char safely
                buf = ''
                for ch in tok:
                    if font_obj.getbbox(buf + ch)[2] > max_width and buf:
                        lines.append(buf.strip())
                        buf = ch
                    else:
                        buf += ch
                cur = buf
            else:
                cur = cand
        else:
            lines.append(cur.strip())
            cur = tok.lstrip()
        if len(lines) >= max_lines:
            break
    if cur.strip() and len(lines) < max_lines:
        lines.append(cur.strip())
    return lines[:max_lines]


def build_background(W, H, theme, bg_image=None):
    base = np.array(theme['bg'], dtype=np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dist = ((xx - W * 0.5) / (W * 0.52)) ** 2 + ((yy - H * 0.5) / (H * 0.52)) ** 2

    if bg_image and os.path.isfile(bg_image):
        im = Image.open(bg_image).convert('RGB')
        # Cover crop
        scale = max(W / im.width, H / im.height)
        nw, nh = int(math.ceil(im.width * scale)), int(math.ceil(im.height * scale))
        im = im.resize((nw, nh), Image.Resampling.LANCZOS)
        x0, y0 = (nw - W) // 2, (nh - H) // 2
        im = im.crop((x0, y0, x0 + W, y0 + H)).filter(ImageFilter.GaussianBlur(radius=4.5))
        arr = np.array(im, dtype=np.float32)
        arr = arr * 0.36 + base * 0.32
        vig = np.clip(1.0 - dist * 0.58, 0.22, 1.0)[..., None]
        return Image.fromarray(np.clip(arr * vig, 0, 255).astype(np.uint8), 'RGB')

    rng = np.random.default_rng(19)
    bg = np.zeros((H, W, 3), dtype=np.float32) + base

    # Organic cloudy film texture
    small = rng.random((max(8, H // 42), max(8, W // 42))).astype(np.float32)
    cloud = np.array(Image.fromarray((small * 255).astype(np.uint8)).resize((W, H), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    bg += (cloud[..., None] - 0.5) * 18.0

    # Procedural forensic / editorial pattern
    style = theme.get('style', 'grid')
    if style == 'map':
        val = np.sin(xx * 0.0065) * np.cos(yy * 0.0075) + 0.45 * np.sin((xx + yy) * 0.009)
        contours = (np.abs((val * 4.5) - np.round(val * 4.5)) < 0.075).astype(np.float32)
        pat = contours * 0.55 + np.clip((val + 1.4) / 2.8, 0, 1) * 0.25
    elif style == 'grid':
        r = np.hypot(xx - W * 0.5, yy - H * 0.5)
        rings = (np.abs((r / (min(W, H) * 0.14)) - np.round(r / (min(W, H) * 0.14))) < 0.025).astype(np.float32)
        step = max(64, min(W, H) // 10)
        gx = ((xx % step) < 1.5).astype(np.float32)
        gy = ((yy % step) < 1.5).astype(np.float32)
        pat = rings * 0.42 + np.maximum(gx, gy) * 0.22
    else:
        streaks = 0.5 + 0.5 * np.sin(xx * 0.004 + yy * 0.0025)
        diag = (np.abs(((xx * 0.55 + yy) % 210) - 105) < 1.8).astype(np.float32)
        pat = streaks * 0.28 + diag * 0.30

    tint = np.array([min(255, base[0] + 54), min(255, base[1] + 62), min(255, base[2] + 72)], dtype=np.float32)
    mask = np.clip(1.0 - dist * 0.65, 0.08, 0.85) * pat
    bg = bg * (1.0 - mask[..., None]) + tint * mask[..., None]

    # Radial studio spotlight + vignette
    spot = np.exp(-dist * 1.1) * 26.0
    bg += spot[..., None]
    vig = np.clip(1.0 - dist * 0.42, 0.35, 1.0)[..., None]
    return Image.fromarray(np.clip(bg * vig, 0, 255).astype(np.uint8), 'RGB')


def make_shadow_card(card_rgba, pad=26):
    cw, ch = card_rgba.size
    out = Image.new('RGBA', (cw + pad * 2, ch + pad * 2), (0, 0, 0, 0))
    sh = Image.new('RGBA', (cw + pad * 2, ch + pad * 2), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([pad + 6, pad + 12, pad + cw + 6, pad + ch + 12], radius=14, fill=(0, 0, 0, 175))
    sh = sh.filter(ImageFilter.GaussianBlur(12))
    out.alpha_composite(sh)
    out.alpha_composite(card_rgba, (pad, pad))
    return out, pad


def build_tracked_doc_card(header, lines, card_w, theme, redacted_indices=None):
    redacted_indices = set(redacted_indices or [])
    pad_x = int(card_w * 0.065)
    f_hdr = load_font('mono', max(16, int(card_w * 0.026)))
    f_body = load_font('bold', max(20, int(card_w * 0.042)))
    f_reg = load_font('reg', max(18, int(card_w * 0.036)))

    wrapped_rows = []
    for idx, line in enumerate(lines):
        f = f_body if idx == len(lines) - 1 else f_reg
        parts = wrap_thai_lines(line, f, card_w - pad_x * 2, max_lines=3)
        for p in parts:
            wrapped_rows.append((p, f, idx in redacted_indices))
    if not wrapped_rows:
        wrapped_rows = [('CLASSIFIED ARCHIVE', f_body, False)]

    cur_y = int(card_w * 0.115)
    boxes = []
    for txt, f, is_red in wrapped_rows:
        bb = f.getbbox(txt)
        tw = max(40, bb[2] - bb[0])
        th = max(24, bb[3] - bb[1])
        lh = int(th * 1.55) + 10
        boxes.append((pad_x, cur_y, pad_x + tw, cur_y + th + 6, txt, f, is_red))
        cur_y += lh
    card_h = max(int(card_w * 0.34), cur_y + int(card_w * 0.055))

    card = Image.new('RGBA', (card_w, card_h), (*theme['card'], 246))
    d = ImageDraw.Draw(card)
    d.rounded_rectangle([0, 0, card_w - 1, card_h - 1], radius=12, outline=(62, 72, 90, 255), width=2)
    d.rectangle([0, 0, 7, card_h], fill=(*theme['accent'], 255))
    d.text((pad_x, int(card_w * 0.038)), header, font=f_hdr, fill=(*theme['accent'], 255))
    sep_y = int(card_w * 0.088)
    d.line([(pad_x, sep_y), (card_w - pad_x, sep_y)], fill=(58, 66, 82, 255), width=2)

    for (x0, y0, x1, y1, txt, f, _is_red) in boxes:
        d.text((x0, y0), txt, font=f, fill=(238, 242, 248, 255))

    wrapped_img, sh_pad = make_shadow_card(card, pad=26)
    meta = [
        (x0 + sh_pad, y0 + sh_pad, x1 + sh_pad, y1 + sh_pad, is_red)
        for (x0, y0, x1, y1, _txt, _f, is_red) in boxes
    ]
    return wrapped_img, meta


def build_photo_card(photo_path, card_w, caption, theme):
    img_h = int(card_w * 0.62)
    if photo_path and os.path.isfile(photo_path):
        im = Image.open(photo_path).convert('RGB')
        scale = max(card_w / im.width, img_h / im.height)
        nw, nh = int(math.ceil(im.width * scale)), int(math.ceil(im.height * scale))
        im = im.resize((nw, nh), Image.Resampling.LANCZOS)
        x0, y0 = (nw - card_w) // 2, (nh - img_h) // 2
        im = im.crop((x0, y0, x0 + card_w, y0 + img_h))
    else:
        im = Image.new('RGB', (card_w, img_h), (24, 29, 38))
        d0 = ImageDraw.Draw(im)
        for gy in range(0, img_h, 36):
            d0.line([(0, gy), (card_w, gy)], fill=(34, 41, 54), width=1)
        for gx in range(0, card_w, 36):
            d0.line([(gx, 0), (gx, img_h)], fill=(34, 41, 54), width=1)
        d0.rectangle([16, 16, card_w - 17, img_h - 17], outline=(*theme['sec'],), width=2)
        f_ph = load_font('mono', max(20, int(card_w * 0.045)))
        lbl = 'EVIDENCE ARCHIVE'
        lw = f_ph.getbbox(lbl)[2]
        d0.text(((card_w - lw) // 2, img_h // 2 - 18), lbl, font=f_ph, fill=(170, 182, 200))

    b = 12
    cap_h = 54 if caption else 0
    card = Image.new('RGBA', (card_w + b * 2, img_h + b * 2 + cap_h), (20, 23, 30, 250))
    card.paste(im.convert('RGBA'), (b, b))
    d = ImageDraw.Draw(card)
    d.rectangle([0, 0, card.width - 1, card.height - 1], outline=(62, 70, 86, 255), width=2)
    if caption:
        f_cap = load_font('bold', max(18, int(card_w * 0.036)))
        d.text((b + 6, img_h + b + 10), caption[:42], font=f_cap, fill=(224, 229, 238, 255))
    wrapped, _ = make_shadow_card(card, pad=26)
    return wrapped


def render_cctv_frame(W, H, fi, fps, dur, spec, bg_img, theme):
    t = fi / fps
    rng = np.random.default_rng(fi * 37 + 11)
    # Slow surveillance zoom
    z = 1.0 + 0.05 * ss(t / max(0.5, dur))
    cw, ch = int(W / z), int(H / z)
    cx = int((W - cw) * 0.5 + math.sin(t * 0.9) * 8)
    cy = int((H - ch) * 0.5)
    base = bg_img.crop((max(0, cx), max(0, cy), min(W, cx + cw), min(H, cy + ch))).resize((W, H), Image.Resampling.BILINEAR)
    arr = np.array(base, dtype=np.float32)

    # Night-vision cool green/slate grade + scanlines + grain
    arr[:, :, 0] *= 0.72
    arr[:, :, 1] *= 1.05
    arr[:, :, 2] *= 0.85
    arr[::4, :, :] *= 0.74
    noise = rng.normal(0, 8.5, (H, W, 1)).astype(np.float32)
    arr = np.clip(arr + noise, 0, 255).astype(np.uint8)
    frame = Image.fromarray(arr, 'RGB').convert('RGBA')
    ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    # Target lock reticle gliding toward center
    prog = ease_out(t / max(0.6, dur * 0.65))
    tx = int(W * (0.34 + 0.16 * prog))
    ty = int(H * (0.48 - 0.03 * math.sin(t * 1.4)))
    rx, ry = int(min(W, H) * 0.15), int(min(W, H) * 0.17)
    acc = (*theme['accent'], 230)
    corner = 28
    # Corner brackets
    for (sx, sy, dx, dy) in [
        (tx - rx, ty - ry, 1, 1), (tx + rx, ty - ry, -1, 1),
        (tx - rx, ty + ry, 1, -1), (tx + rx, ty + ry, -1, -1),
    ]:
        d.line([(sx, sy), (sx + corner * dx, sy)], fill=acc, width=4)
        d.line([(sx, sy), (sx, sy + corner * dy)], fill=acc, width=4)
    d.ellipse([tx - 6, ty - 6, tx + 6, ty + 6], outline=acc, width=2)
    f_tag = load_font('mono', 22 if W >= H else 20)
    d.text((tx - rx, ty - ry - 32), 'TARGET LOCK // TRACKING', font=f_tag, fill=(*theme['sec'], 235))

    # Headline / evidence banner near bottom (safe above kinetic captions)
    title = str(spec.get('title') or '').strip()
    body = str(spec.get('body') or '').strip()
    if title or body:
        bx = int(W * 0.06)
        by = int(H * (0.65 if W < H else 0.64))
        bw = int(W * 0.88) if W < H else int(W * 0.56)
        bh = 104
        d.rectangle([bx, by, bx + bw, by + bh], fill=(10, 14, 13, 208))
        d.rectangle([bx, by, bx + 6, by + bh], fill=acc)
        f_t = load_font('bold', 30 if W >= H else 26)
        f_b = load_font('reg', 21 if W >= H else 19)
        d.text((bx + 22, by + 14), (title or 'SURVEILLANCE FEED')[:40], font=f_t, fill=(242, 246, 244, 255))
        if body:
            blines = wrap_thai_lines(body, f_b, bw - 44, max_lines=1)
            if blines:
                d.text((bx + 22, by + 56), blines[0], font=f_b, fill=(*theme['sec'], 235))

    # Letterbox in 16:9
    top_y = 48
    if W > H and spec.get('letterbox', True):
        bar = int(H * 0.115)
        d.rectangle([0, 0, W, bar], fill=(0, 0, 0, 255))
        d.rectangle([0, H - bar, W, H], fill=(0, 0, 0, 255))
        top_y = bar + 24

    # Blinking ● REC + live timecode
    f_hud = load_font('mono', 26 if W >= H else 22)
    if int(t * 2) % 2 == 0:
        d.ellipse([48, top_y + 4, 70, top_y + 26], fill=(229, 9, 20, 255))
    cam_label = str(spec.get('camLabel') or 'CAM-04 // EVIDENCE FEED')[:34]
    d.text((82, top_y), f'REC  {cam_label}', font=f_hud, fill=(235, 242, 238, 240))
    tc = f'00:{int(t // 60):02d}:{int(t % 60):02d}:{fi % int(fps):02d}'
    tw = f_hud.getbbox(tc)[2]
    d.text((W - tw - 48, top_y), tc, font=f_hud, fill=(235, 242, 238, 240))

    frame.alpha_composite(ov)
    return frame.convert('RGB')


def build_chat_bubbles(spec, W, H, theme):
    raw_chats = spec.get('chatLines')
    if isinstance(raw_chats, list) and raw_chats:
        items = raw_chats[:4]
    else:
        body = str(spec.get('body') or spec.get('subtitle') or spec.get('title') or '').strip()
        parts = [p.strip() for p in re.split(r'[.!?\n/]+', body) if p.strip()]
        if not parts:
            parts = ['ข้อมูลสำคัญถูกส่งเข้าสู่ระบบแล้ว']
        items = [
            {'sender': 'SOURCE' if i % 2 == 0 else 'ARCHIVE', 'text': p, 'right': (i % 2 == 1)}
            for i, p in enumerate(parts[:3])
        ]
    bw = int(W * (0.76 if W < H else 0.44))
    f_snd = load_font('mono', 18 if W >= H else 17)
    f_txt = load_font('bold', 26 if W >= H else 24)
    built = []
    for idx, it in enumerate(items):
        lines = wrap_thai_lines(it.get('text', ''), f_txt, bw - 56, max_lines=3)
        lh = 36
        bh = 48 + len(lines) * lh + 22
        is_right = bool(it.get('right'))
        fill = (25, 78, 128, 242) if is_right else (28, 33, 44, 242)
        border = (*theme['sec'], 220) if is_right else (72, 82, 102, 220)
        bub = Image.new('RGBA', (bw, bh), (0, 0, 0, 0))
        d = ImageDraw.Draw(bub)
        d.rounded_rectangle([0, 0, bw - 1, bh - 1], radius=18, fill=fill, outline=border, width=2)
        d.text((24, 14), str(it.get('sender') or 'MSG').upper()[:22], font=f_snd, fill=(*theme['sec'], 255))
        y = 44
        for ln in lines:
            d.text((24, y), ln, font=f_txt, fill=(246, 248, 252, 255))
            y += lh
        sh_bub, _ = make_shadow_card(bub, pad=18)
        built.append((sh_bub, is_right, idx))
    return built


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('spec_json')
    ap.add_argument('out_mp4')
    ap.add_argument('--stills', default='', help='Optional path to write midpoint QC still JPG')
    a = ap.parse_args()

    spec = json.load(open(a.spec_json, encoding='utf-8'))
    W = int(spec.get('width', 1920))
    H = int(spec.get('height', 1080))
    FPS = int(spec.get('fps', 24))
    DUR = max(0.5, float(spec.get('duration', 4.0)))
    preset = str(spec.get('preset') or spec.get('theme') or 'crime').lower()
    if preset not in THEMES:
        preset = 'crime'
    theme_name = str(spec.get('theme') or preset).lower()
    theme = THEMES.get(theme_name, THEMES['crime'])

    bg_img = build_background(W, H, theme, bg_image=spec.get('bgImage'))
    is_portrait = H > W
    n_frames = max(1, int(round(DUR * FPS)))

    # Pre-build cards for board/redacted/chat modes
    title = str(spec.get('title') or '').strip()
    subtitle = str(spec.get('subtitle') or '').strip()
    body = str(spec.get('body') or '').strip()
    photo_path = spec.get('photoImage') or ''

    cues = {'duration': round(DUR, 3), 'boom': [0.15], 'riser': [], 'whoosh': [], 'chat': [], 'thud': [], 'cctv': []}

    if preset == 'cctv':
        cues['cctv'].append([0.0, round(DUR, 3)])
    elif preset == 'chat':
        bubbles = build_chat_bubbles(spec, W, H, theme)
        for i in range(len(bubbles)):
            cues['chat'].append(round(0.35 + i * min(1.1, (DUR * 0.65) / max(1, len(bubbles))), 3))
    else:
        doc_lines = []
        if subtitle:
            doc_lines.append(subtitle)
        if body:
            # Split into 2-3 punchy lines for dossier card
            chunks = [c.strip() for c in re.split(r'[\n/]+|(?<=[.!?])\s+', body) if c.strip()]
            doc_lines.extend(chunks[:3] if chunks else [body])
        if not doc_lines:
            doc_lines = [title or 'INVESTIGATION BRIEFING']
        redacted_idxs = {max(0, len(doc_lines) - 1)} if preset == 'redacted' else set()

        card_w = int(W * (0.82 if is_portrait else 0.43))
        doc_img, doc_meta = build_tracked_doc_card(theme['tag'], doc_lines, card_w, theme, redacted_indices=redacted_idxs)
        photo_img = build_photo_card(photo_path, int(W * (0.76 if is_portrait else 0.37)), title or 'CASE ARCHIVE', theme)
        cues['whoosh'].append(round(min(0.45, DUR * 0.15), 3))
        cues['thud'].append(round(min(1.15, DUR * 0.35), 3))

    if spec.get('cuesOut'):
        os.makedirs(os.path.dirname(os.path.abspath(spec['cuesOut'])), exist_ok=True)
        with open(spec['cuesOut'], 'w', encoding='utf-8') as f:
            json.dump(cues, f, indent=2)

    def render_at(fi):
        t = fi / FPS
        if preset == 'cctv':
            return render_cctv_frame(W, H, fi, FPS, DUR, spec, bg_img, theme)

        # Continuous subtle camera zoom + gentle pan on background
        prog = t / max(0.5, DUR)
        z = 1.0 + 0.065 * ss(prog)
        cw, ch = int(W / z), int(H / z)
        drift_x = int((prog - 0.5) * W * 0.025)
        cx = clamp((W - cw) // 2 + drift_x, 0, max(0, W - cw))
        cy = clamp((H - ch) // 2, 0, max(0, H - ch))
        frame = bg_img.crop((int(cx), int(cy), int(cx) + cw, int(cy) + ch)).resize((W, H), Image.Resampling.BILINEAR).convert('RGBA')
        ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)

        if preset == 'chat':
            step_t = min(1.0, (DUR * 0.58) / max(1, len(bubbles)))
            y_cur = int(H * (0.18 if is_portrait else 0.19))
            for idx, (bub_img, is_right, _) in enumerate(bubbles):
                t0 = 0.22 + idx * step_t
                if t >= t0:
                    k = ease_out((t - t0) / 0.32)
                    bx = (W - bub_img.width - int(W * 0.07)) if is_right else int(W * 0.07)
                    by = int(y_cur + (1.0 - k) * 34)
                    # Subtle alpha fade-in
                    if k < 0.99:
                        tmp = bub_img.copy()
                        alpha = tmp.getchannel('A').point(lambda a: int(a * k))
                        tmp.putalpha(alpha)
                        ov.alpha_composite(tmp, (bx, by))
                    else:
                        ov.alpha_composite(bub_img, (bx, by))
                y_cur += bub_img.height - 14
        else:
            # Evidence Board / Redacted Dossier
            k_p = ease_out(t / 0.45)
            k_d = ease_out((t - 0.25) / 0.48)
            if is_portrait:
                px = (W - photo_img.width) // 2
                py = int(H * 0.13 + (1.0 - k_p) * 28)
                dx = (W - doc_img.width) // 2
                dy = int(py + photo_img.height + 24 + (1.0 - k_d) * 36)
            else:
                px = int(W * 0.065)
                py = int((H - photo_img.height) * 0.46 + (1.0 - k_p) * 26)
                dx = int(W * 0.495)
                dy = int((H - doc_img.height) * 0.48 + (1.0 - k_d) * 34)

            if k_p > 0.01:
                ov.alpha_composite(photo_img, (px, py))
            if k_d > 0.01:
                ov.alpha_composite(doc_img, (dx, dy))

            # Animated precision connector line from photo right/bottom anchor to doc left/top anchor
            if t >= 0.55:
                lk = ss((t - 0.55) / 0.45)
                if is_portrait:
                    a_pt = (px + photo_img.width // 2, py + photo_img.height - 26)
                    b_pt = (dx + doc_img.width // 2, dy + 26)
                else:
                    a_pt = (px + photo_img.width - 28, py + photo_img.height // 2)
                    b_pt = (dx + 28, dy + doc_img.height // 2)
                cur_pt = (int(a_pt[0] + (b_pt[0] - a_pt[0]) * lk), int(a_pt[1] + (b_pt[1] - a_pt[1]) * lk))
                d.line([a_pt, cur_pt], fill=(*theme['accent'], 245), width=4)
                d.ellipse([a_pt[0] - 6, a_pt[1] - 6, a_pt[0] + 6, a_pt[1] + 6], fill=(*theme['accent'], 255))

            # Zero-drift tracked redaction peel OR crimson/amber oval highlight on final key line
            if doc_meta and k_d > 0.85:
                for (mx0, my0, mx1, my1, is_red) in doc_meta:
                    if is_red:
                        # Peel black redaction bar away smoothly between 0.9s and 1.7s
                        peel = ss((t - 0.9) / 0.8)
                        rem_x0 = int(dx + mx0 + (mx1 - mx0 + 12) * peel)
                        if rem_x0 < dx + mx1 + 8:
                            d.rectangle([rem_x0, dy + my0 - 3, dx + mx1 + 8, dy + my1 + 3], fill=(8, 9, 12, 245))
                if t >= 1.1:
                    hk = ss((t - 1.1) / 0.55)
                    mx0, my0, mx1, my1, _ = doc_meta[-1]
                    pad_rx, pad_ry = 18, 10
                    bbox = [dx + mx0 - pad_rx, dy + my0 - pad_ry, dx + mx1 + pad_rx, dy + my1 + pad_ry]
                    d.arc(bbox, start=0, end=int(360 * hk), fill=(*theme['accent'], 245), width=4)

        # Frosted-glass Lower Third (slides in cleanly, positioned above bottom caption safe area)
        if title and DUR >= 1.5:
            lt_in = ease_out((t - 0.18) / 0.38)
            lt_out = ease_out((DUR - t - 0.15) / 0.32) if t > DUR - 0.5 else 1.0
            k_lt = min(lt_in, lt_out)
            if k_lt > 0.02:
                margin_x = 46 if is_portrait else 76
                bw = min(W - margin_x * 2, 580)
                bh = 86
                bx = int(margin_x - (1.0 - k_lt) * 180)
                by = int(H * (0.65 if is_portrait else 0.65))
                d.rectangle([bx, by, bx + bw, by + bh], fill=(14, 17, 24, int(218 * k_lt)))
                d.rectangle([bx, by, bx + 6, by + bh], fill=(*theme['accent'], int(255 * k_lt)))
                f_lt1 = load_font('bold', 28 if not is_portrait else 25)
                f_lt2 = load_font('mono', 17 if not is_portrait else 15)
                d.text((bx + 22, by + 13), title[:38], font=f_lt1, fill=(245, 247, 252, int(255 * k_lt)))
                d.text((bx + 22, by + 50), theme['tag'], font=f_lt2, fill=(*theme['sec'], int(225 * k_lt)))

        # Cinematic 2.39:1 letterbox bars (landscape only)
        if not is_portrait and spec.get('letterbox', True):
            bar_h = int(H * 0.095)
            d.rectangle([0, 0, W, bar_h], fill=(0, 0, 0, 255))
            d.rectangle([0, H - bar_h, W, H], fill=(0, 0, 0, 255))

        frame.alpha_composite(ov)
        return frame.convert('RGB')

    os.makedirs(os.path.dirname(os.path.abspath(a.out_mp4)), exist_ok=True)
    cmd = [
        'ffmpeg', '-y', '-loglevel', 'error',
        '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
        '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
        a.out_mp4,
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    mid_fi = min(n_frames - 1, max(0, int(n_frames * 0.62)))
    for fi in range(n_frames):
        im = render_at(fi)
        if a.stills and fi == mid_fi:
            os.makedirs(os.path.dirname(os.path.abspath(a.stills)), exist_ok=True)
            im.save(a.stills, quality=90)
        proc.stdin.write(im.tobytes())
    proc.stdin.close()
    rc = proc.wait()
    if rc != 0:
        sys.exit(f'doc_engine.py: ffmpeg exited with {rc}')
    print(f'DOC_RENDER_OK {a.out_mp4} ({n_frames} frames @ {W}x{H} {FPS}fps, preset={preset})', flush=True)


if __name__ == '__main__':
    main()
