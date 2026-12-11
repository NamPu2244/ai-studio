"""Automated Python pipeline test suite for Lemo-Opuscar (.venv/bin/python)."""
import sys
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "core" / "tts"))
sys.path.insert(0, str(ROOT / "core" / "audio"))
sys.path.insert(0, str(ROOT / "core" / "render"))

import tts_gemini  # noqa: E402
import tts_elevenlabs  # noqa: E402
import sfx  # noqa: E402
import studio_score  # noqa: E402
from core.audio import story_score, studio_foley  # noqa: E402
import kinetic_overlay  # noqa: E402


class TestAudioAndOverlayPipeline(unittest.TestCase):
    def test_glossary_ascii_boundaries(self):
        gl = [{"from": "AI", "to": "เอไอ"}, {"from": "Lemo", "to": "เลโม"}]
        for mod in (tts_gemini, tts_elevenlabs):
            self.assertEqual(mod.apply_glossary("AI และ brain", gl), "เอไอ และ brain")
            self.assertEqual(mod.apply_glossary("Lemo Studio", gl), "เลโม Studio")
            self.assertEqual(mod.apply_glossary("rainy day", gl), "rainy day")

    def test_gemini_split_batch_empty_slice_guard(self):
        sr = 24000
        # Pure silence safely returns None (triggers single-shot fallback rather than crashing)
        self.assertIsNone(tts_gemini.split_batch_audio(np.zeros(sr, dtype=np.float32), sr, [1.0, 1.0]))
        # Real speech bursts separated by silence splits cleanly into 3 non-empty segments
        t = np.linspace(0, 0.5, int(0.5 * sr), endpoint=False, dtype=np.float32)
        tone = 0.25 * np.sin(2 * np.pi * 220 * t)
        gap = np.zeros(int(0.45 * sr), dtype=np.float32)
        y = np.concatenate([tone, gap, tone, gap, tone])
        segs = tts_gemini.split_batch_audio(y, sr, [1.0, 1.0, 1.0])
        self.assertIsNotNone(segs)
        self.assertEqual(len(segs), 3)
        for seg in segs:
            self.assertGreater(len(seg), 1000)

    def test_sfx_synthesizers_and_bounds(self):
        for fn in (sfx.whoosh, sfx.heartbeat, sfx.ding, sfx.thump, sfx.click):
            buf = fn()
            self.assertGreater(len(buf), 100)
            self.assertTrue(np.all(np.isfinite(buf)))

    def test_story_audio_holds_through_cuts_and_honors_music_rest(self):
        sections = story_score.story_sections(9, [
            {'start': 0, 'scoreBeat': 'open'},
            {'start': 1.25},
            {'start': 2, 'scoreBeat': 'mute'},
            {'start': 4, 'scoreBeat': 'reveal'},
            {'start': 6, 'scoreBeat': 'resolve'},
        ])
        self.assertEqual(sections, [(0, 2, 'open'), (2, 4, 'mute'), (4, 6, 'reveal'), (6, 9, 'resolve')])
        audio = np.ones((9 * sfx.SR, 2), dtype=np.float32)
        story_score.apply_story_space(audio, sections)
        self.assertTrue(np.all(audio[2 * sfx.SR:4 * sfx.SR] == 0))
        self.assertTrue(np.all(audio[5 * sfx.SR] == 1))

    def test_recorded_foley_sync_and_ambient_continuity(self):
        layered, key, counts, unavailable = studio_foley.render({
            'events': [
                {'t': .5, 'type': 'knock', 'material': 'wood', 'accent': True},
                {'t': 1.72, 'type': 'unknown-cue'},
                {'t': 2.25, 'type': 'whoosh', 'autoTransition': True},
            ],
        }, 3)
        self.assertEqual(counts['recorded'], 1)
        self.assertEqual(counts['designed'], 0)
        self.assertEqual(unavailable, {'unknown_cue': 1})
        self.assertIsNotNone(key)
        peak_at = np.argmax(np.max(np.abs(key), axis=1)) / sfx.SR
        self.assertLess(abs(peak_at - .5), 1 / 24)
        self.assertFalse(np.any(layered[sfx.SR * 3 // 2:]))

        continuous, _, _, _ = studio_foley.render({'shots': [
            {'start': 0, 'end': 33, 'ambience': 'rain'},
        ]}, 33)
        across_cuts, _, counts, _ = studio_foley.render({'shots': [
            {'start': 0, 'end': 5, 'ambience': 'rain'},
            {'start': 5, 'end': 20},
            {'start': 20, 'end': 33, 'ambience': 'rain'},
        ]}, 33)
        self.assertEqual(counts['ambience'], 1)
        np.testing.assert_array_equal(continuous, across_cuts)
        self.assertLess(np.corrcoef(continuous.T)[0, 1], .98)

    def test_studio_score_palettes_reverb_and_pluck(self):
        # Exercises S.room(buf, size=..., mix=wet, predelay=0.015) and safe_pluck across 5 diverse palettes
        shots = [{"start": 0.0, "end": 2.5, "mood": "calm"}]
        for pal in ("retro_game", "suspense", "lofi_warm", "cinematic", "eastern"):
            fn = studio_score.PALETTES[pal]
            res = fn(2.5, shots, np.random.default_rng(42))
            stereo = res[0] if isinstance(res, tuple) else res
            mastered = studio_score.master_bgm(stereo, pal)
            self.assertEqual(mastered.ndim, 2)
            self.assertEqual(mastered.shape[1], 2)
            self.assertGreater(mastered.shape[0], 40000)
            self.assertTrue(np.all(np.isfinite(mastered)))

    def test_kinetic_overlay_auto_shrink_long_line(self):
        # Long Thai line must auto-shrink cleanly inside a narrow 9:16 band without overflow
        font = kinetic_overlay.get_font(42)
        grp = [
            {"w": f"คำภาษาไทยยาวพิเศษ{i}", "s": i * 0.1, "e": (i + 1) * 0.1}
            for i in range(8)
        ]
        from PIL import Image

        band_bytes = kinetic_overlay.render_caption_band(720, 180, grp, active_idx=2, font=font, style="kinetic")
        self.assertEqual(len(band_bytes), 720 * 180 * 4)
        band_img = Image.frombytes("RGBA", (720, 180), band_bytes)
        bbox = band_img.getbbox()
        self.assertIsNotNone(bbox)
        self.assertLessEqual(bbox[2] - bbox[0], 720)

    def test_kinetic_overlay_clean_thai_script_and_natural_spacing(self):
        spec = {
            "start": 0.0,
            "duration": 4.0,
            "voiceStart": 0.2,
            "voiceEnd": 3.6,
            "voice": "ในโลกที่โหดร้าย มีแค่ผู้รอดชีวิต",
            "words": [
                {"word": "ใน", "start": 0.2, "end": 0.5},
                {"word": "โลกที่โหด", "start": 0.5, "end": 1.6},
                {"word": "ลู", "start": 1.8, "end": 2.4},
                {"word": "รอดชีวิต", "start": 2.4, "end": 3.6},
            ],
        }
        words = kinetic_overlay.build_word_timeline(spec)
        rebuilt = "".join((" " if (i > 0 and w["space_before"]) else "") + w["w"] for i, w in enumerate(words))
        self.assertEqual(rebuilt, "ในโลกที่โหดร้าย มีแค่ผู้รอดชีวิต")
        self.assertEqual(sum(1 for w in words if w["space_before"]), 1)

    def test_gemini_multi_key_rotation_and_quota_exhausted(self):
        import io
        import json
        import tempfile
        import urllib.error
        from unittest import mock

        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tf:
            json.dump(["KEY_A", "KEY_B", "KEY_A"], tf)
            kf = tf.name
        try:
            parsed = tts_gemini.parse_api_keys("KEY_C", kf)
            self.assertEqual(parsed, ["KEY_A", "KEY_B", "KEY_C"])
        finally:
            Path(kf).unlink(missing_ok=True)

        tts_gemini._DEAD_MODELS.clear()
        tts_gemini._DEAD_PAIRS.clear()
        tts_gemini._DEAD_KEYS.clear()
        tts_gemini._RR_KEY_CURSOR = 0

        calls = []

        def fake_call(key, model, voice, prompt):
            calls.append((key, model))
            if key == "KEY_1":
                raise urllib.error.HTTPError(
                    "https://example.test",
                    429,
                    "Too Many Requests",
                    {},
                    io.BytesIO(b'{"error":{"message":"generate_requests_per_model_per_day exceeded"}}'),
                )
            return np.ones(2400, dtype=np.float32) * 0.1, 24000

        with mock.patch.object(tts_gemini, "_call_gemini_tts", side_effect=fake_call):
            y, sr = tts_gemini.synth_one(["KEY_1", "KEY_2"], "Orus", "hello", model_id="gemini-3.8-flash-tts")
            self.assertEqual(sr, 24000)
            self.assertEqual(len(y), 2400)
            self.assertEqual(calls[0][0], "KEY_1")
            self.assertEqual(calls[1][0], "KEY_2")

        # All keys hitting RPD raises QuotaExhaustedError
        tts_gemini._DEAD_MODELS.clear()
        tts_gemini._DEAD_PAIRS.clear()
        tts_gemini._DEAD_KEYS.clear()
        tts_gemini._RR_KEY_CURSOR = 0

        def all_rpd(key, model, voice, prompt):
            raise urllib.error.HTTPError(
                "https://example.test",
                429,
                "Too Many Requests",
                {},
                io.BytesIO(b'{"error":{"message":"quota per_day RPD exhausted"}}'),
            )

        with mock.patch.object(tts_gemini, "_call_gemini_tts", side_effect=all_rpd):
            with self.assertRaises(tts_gemini.QuotaExhaustedError):
                tts_gemini.synth_one(["KEY_1", "KEY_2"], "Orus", "hello", model_id="gemini-3.8-flash-tts")
        tts_gemini._DEAD_MODELS.clear()
        tts_gemini._DEAD_PAIRS.clear()
        tts_gemini._DEAD_KEYS.clear()


if __name__ == "__main__":
    unittest.main(verbosity=2)
