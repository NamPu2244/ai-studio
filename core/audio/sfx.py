"""Procedural sound effects and mixing tools (numpy/scipy). Every function returns mono float32 @ SR."""
import numpy as np
from scipy.signal import butter, sosfilt

SR = 48000
_rng = np.random.default_rng(7)


def t_(d): d = max(0.01, float(d)); return np.arange(max(1, int(round(d * SR)))) / SR
def env_exp(d, tau): return np.exp(-t_(d) / max(1e-4, float(tau)))
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
def noise(d): d = max(0.01, float(d)); return _rng.standard_normal(max(1, int(round(d * SR))))
def norm(x, p=1.0): m = np.abs(x).max() if len(x) else 0.0; return x * (p / m) if m > 0 else x


def brown(d):
    d = max(0.01, float(d))
    w = np.cumsum(noise(d))
    if len(w) > 1:
        w -= np.linspace(w[0], w[-1], len(w))
    return norm(hp(w, 20))


# —— Bricks / toys ——
def click(pitch=1.0, v=1.0):
    """Plastic bricks snapping together: very short noise transient + two high resonances + a little low end"""
    d = .06; tt = t_(d)
    tr = hp(noise(d), 2500) * env_exp(d, .0015)
    res = sum(a * np.sin(2 * np.pi * f * pitch * tt + _rng.random() * 6) * env_exp(d, tau)
              for f, a, tau in [(2900, .6, .012), (4600, .4, .008), (1500, .35, .018)])
    body = np.sin(2 * np.pi * 190 * pitch * tt) * env_exp(d, .01) * .5
    return norm(tr * .8 + res + body) * v


def clack(pitch=1.0, v=1.0):
    """Brick dropped on a tabletop: the wood's mids + the plastic's highs"""
    d = .09; tt = t_(d); p = pitch * (.85 + _rng.random() * .3)
    x = hp(noise(d), 1200) * env_exp(d, .004) + sum(a * np.sin(2 * np.pi * f * p * tt) * env_exp(d, tau)
        for f, a, tau in [(1200, .6, .02), (2300, .5, .012), (380, .5, .03)])
    return norm(x) * v


def crash(v=1.0):
    d = .9; out = np.zeros(int(d * SR))
    for k in range(18):
        s = int((k / 18) ** 1.4 * .6 * SR); c = clack(.8 + _rng.random() * .6, .4 + _rng.random() * .6); out[s:s + len(c)] += c[:len(out) - s]
    out[:int(.2 * SR)] += lp(noise(.2), 400) * env_exp(.2, .05) * .8
    return norm(out) * v


def whoosh(d=.35, v=1.0, f0=600, f1=3200):
    d = max(0.05, float(d))
    n = noise(d); tt = t_(d); out = np.zeros_like(n)
    span = max(200.0, float(f1) - float(f0))
    for i in range(0, len(n), 480):   # swept bandpass
        hi = min(len(n), i + 480)
        f = float(f0) + span * np.sin(np.pi * i / len(n))
        lo_f = max(40.0, f * .7)
        hi_f = min(SR * 0.45, f * 1.3)
        if hi_f <= lo_f + 20.0:
            hi_f = min(SR * 0.45, lo_f + 60.0)
        seg = bp(n[max(0, i - 2000):hi], lo_f, hi_f)[-(hi - i):]; out[i:hi] = seg
    return norm(out * np.sin(np.pi * tt / d) ** 2) * v


def creak(v=1.0):
    d = .22; tt = t_(d); f0 = 70 + _rng.random() * 40
    saw = 2 * ((tt * f0 * (1 + .3 * np.sin(2 * np.pi * 9 * tt))) % 1) - 1
    return norm(bp(saw, 400, 3000) * (np.abs(np.sin(2 * np.pi * 23 * tt)) ** 3) * np.sin(np.pi * tt / d)) * v


def thump(v=1.0, f=70):
    d = .35; tt = t_(d)
    return norm(np.sin(2 * np.pi * f * tt * (1 - .3 * tt)) * env_exp(d, .07) + lp(noise(d), 300) * env_exp(d, .02) * .5) * v


def step(v=1.0):
    d = .05; tt = t_(d)
    return norm(hp(noise(d), 1800) * env_exp(d, .004) + np.sin(2 * np.pi * 2200 * tt) * env_exp(d, .006) * .5) * v


def ding(v=1.0, f=1318):
    d = 1.6; tt = t_(d); s = float(f) / 1318.0
    x = sum(a * np.sin(2 * np.pi * min(SR * 0.45, fr * s) * tt) * env_exp(d, tau)
            for fr, a, tau in [(1318, 1, .6), (2637, .5, .35), (3951, .3, .2), (1976, .25, .5), (5274, .15, .1)])
    return norm(x) * v


def pop(v=1.0):
    d = .18; tt = t_(d); f = 500 + 1400 * tt / d
    return norm(np.sin(2 * np.pi * np.cumsum(f) / SR) * env_exp(d, .05)) * v


def quindar(v=1.0, f=2525):
    d = .25; tt = t_(d); x = np.sin(2 * np.pi * f * tt); x[:240] *= np.linspace(0, 1, 240); x[-240:] *= np.linspace(1, 0, 240)
    return x * .5 * v


def rumble(d=1.5, v=1.0):
    return norm(lp(brown(d), 200)) * np.sin(np.pi * t_(d) / d / 2) ** 2 * v


def ignite(v=1.0):
    d = 1.8; tt = t_(d)
    sub = np.sin(2 * np.pi * 45 * tt * (1 - .25 * tt)) * env_exp(d, .5)
    burst = lp(noise(d), 1200) * env_exp(d, .35)
    return norm(sub * .9 + burst) * v


def roar(d, v=1.0):
    d = max(0.1, float(d))
    tt = t_(d); b = lp(brown(d), 700); crack = hp(noise(d), 3000) * (_rng.random(len(tt)) > .995) * 3
    e = np.maximum(0.0, np.minimum(1.0, tt / .4) * np.minimum(1.0, (d - tt) / .6))
    return norm(b + lp(crack, 6000) * .3) * e * v


def heartbeat(v=1.0):
    b1 = thump(1, 55)
    b2 = thump(.7, 50)
    off = int(.22 * SR)
    out = np.zeros(off + len(b2), dtype=np.float32)
    out[:len(b1)] += b1
    out[off:off + len(b2)] += b2
    return norm(out) * v


# —— Cozy / Cinematic Ambient Soundscapes (gentle crossfaded beds for shot moods) ——
def _ambient_env(n, fade_s=0.45):
    e = np.ones(n, dtype=np.float32)
    f = min(int(fade_s * SR), n // 3)
    if f > 2:
        e[:f] = np.linspace(0.0, 1.0, f, dtype=np.float32)
        e[-f:] = np.linspace(1.0, 0.0, f, dtype=np.float32)
    return e


def ambience_breeze(d=5.0, v=1.0):
    """Gentle warm daytime breeze with occasional soft distant bird chirp."""
    d = max(0.5, float(d))
    tt = t_(d)
    b = bp(brown(d), 180, 950, 2)
    sw = 0.65 + 0.35 * np.sin(2 * np.pi * 0.19 * tt) * np.cos(2 * np.pi * 0.07 * tt + 0.6)
    out = norm(b * sw) * 0.72
    # Add 1–2 delicate distant bird chirps for daylight warmth
    n_chirps = max(1, int(d // 4.5))
    for k in range(n_chirps):
        at = int(((k + 0.45) / max(1, n_chirps)) * len(tt) * 0.85)
        cd = 0.14
        ct = t_(cd)
        f0 = 2600 + (k % 3) * 320
        chirp = np.sin(2 * np.pi * (f0 * ct + 420 * ct * ct / cd)) * np.sin(np.pi * ct / cd) ** 2
        end = min(len(out), at + len(chirp))
        out[at:end] += chirp[:end - at] * 0.18
    return norm(out * _ambient_env(len(out))) * v


def ambience_night(d=5.0, v=1.0):
    """Soft indigo night air with gentle rhythmic distant crickets."""
    d = max(0.5, float(d))
    tt = t_(d)
    air = lp(brown(d), 340, 2) * 0.45
    # Soft bandpassed cricket pulse around ~4.1 kHz
    pulse = np.maximum(0.0, np.sin(2 * np.pi * 2.4 * tt)) ** 6
    trill = 0.5 + 0.5 * np.sin(2 * np.pi * 34.0 * tt)
    crickets = np.sin(2 * np.pi * 4120 * tt) * pulse * trill * 0.14
    out = air + crickets
    return norm(out * _ambient_env(len(out))) * v


def ambience_rain(d=5.0, v=1.0):
    """Silky soft rain patter & distant drizzle bed."""
    d = max(0.5, float(d))
    tt = t_(d)
    drizzle = bp(noise(d), 550, 4200, 2)
    low = lp(brown(d), 260, 2) * 0.42
    sw = 0.85 + 0.15 * np.sin(2 * np.pi * 0.25 * tt)
    out = norm(drizzle * sw) * 0.75 + low
    return norm(out * _ambient_env(len(out))) * v


def ambience_hearth(d=5.0, v=1.0):
    """Warm indoor room tone with delicate wooden fireplace crackle."""
    d = max(0.5, float(d))
    tt = t_(d)
    warm_rumble = lp(brown(d), 220, 2) * 0.55
    crackle_mask = (_rng.random(len(tt)) > 0.9993).astype(np.float32)
    crackle = bp(noise(d), 1400, 5200, 2) * crackle_mask * 3.8
    out = warm_rumble + crackle
    return norm(out * _ambient_env(len(out))) * v


# —— Voice ——
def radio(x):
    """Walkie-talkie: bandpass + light distortion + noise floor"""
    y = bp(x, 380, 2800, 3); y = np.tanh(y * 3) / np.tanh(3)
    return norm(y + bp(_rng.standard_normal(len(y)), 1000, 4000) * .02) * .9


def compress(x, thr=.25, ratio=3.5, att=.004, rel=.08):
    env = np.zeros_like(x); a, r = np.exp(-1 / (att * SR)), np.exp(-1 / (rel * SR)); e = 0.0
    ax = np.abs(x)
    for i in range(len(x)):
        c = ax[i]; e = a * e + (1 - a) * c if c > e else r * e + (1 - r) * c; env[i] = e
    g = np.where(env > thr, (thr + (env - thr) / ratio) / np.maximum(env, 1e-9), 1.0)
    return x * g


def limit(x, ceil=.9, look=.005):
    """1D look-ahead limiter (for multichannel, call it per channel)"""
    if len(x) == 0:
        return x
    n = max(1, int(look * SR)); pk = np.abs(x)
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    m = maximum_filter1d(pk, size=2 * n + 1); g = np.minimum(1, ceil / np.maximum(m, 1e-9)); g = uniform_filter1d(g, size=n)
    return x * g


def add(buf, x, at, gain=1.0, pan=0.0):
    x = np.asarray(x, dtype=np.float32)
    s = int(at * SR)
    if s >= len(buf) or s + len(x) <= 0: return
    if s < 0: x = x[-s:]; s = 0
    e = min(len(buf), s + len(x))
    n = e - s
    if n <= 0: return
    if x.ndim == 2 and x.shape[1] >= 2:
        buf[s:e, 0] += x[:n, 0] * gain
        buf[s:e, 1] += x[:n, 1] * gain
        return
    if x.ndim > 1:
        x = x.mean(axis=1)
    p = float(np.clip(pan, -1.0, 1.0))
    l = min(1.0, float(np.cos((p + 1.0) * np.pi / 4.0)) * 1.41421356)
    r = min(1.0, float(np.sin((p + 1.0) * np.pi / 4.0)) * 1.41421356)
    buf[s:e, 0] += x[:n] * gain * l
    buf[s:e, 1] += x[:n] * gain * r
