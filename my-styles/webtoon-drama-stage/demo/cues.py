"""Export and validate the subtitle cues from the one film timeline."""
import json
import sys
from pathlib import Path

import soundfile as sf

here = Path(__file__).resolve().parent
timeline = json.loads((here / "timeline.json").read_text(encoding="utf-8"))
cues = timeline["subtitles"]
for cue in cues:
    assert 0 <= cue["t0"] < cue["t1"] <= timeline["duration"]
for earlier, later in zip(cues, cues[1:]):
    assert earlier["t1"] <= later["t0"]
for line, cue in zip(timeline["dialogue"], cues):
    audio, sample_rate = sf.read(here / "vo" / f"{line['id']}.wav")
    assert cue["t0"] <= line["start"]
    assert cue["t1"] >= line["start"] + len(audio) / sample_rate + .5
    assert cue["t1"] - cue["t0"] >= 3
destination = Path(sys.argv[1])
destination.parent.mkdir(parents=True, exist_ok=True)
destination.write_text(json.dumps(cues, ensure_ascii=False, indent=2), encoding="utf-8")
print(destination)
