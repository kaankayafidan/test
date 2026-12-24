"""Editorial cut from explicit time ranges of the raw recording (chosen from the island transcript).

    python3 -I tools/cut/ranges.py <raw16k.wav> <ranges.json> <out_dir> [--only seg,seg]

ranges.json: {"<seg>": {"ranges": [[a, b], ...], "text": "what these ranges say (spelling for captions)"}}
Loom gates the room noise (pauses sit near -90 dB, breaths near -76 dB, speech above -70 dB), so the true speech
edges are found from the level: every range starts 0.15 s before its first sound and ends 0.15 s after its last one
(first range of an ad: 0.03 s, the voice starts with the first frame). Inside a range, every pause longer than
0.42 s is shortened to 0.30 s (cut in its middle). Writes <out_dir>/<seg>.edl.json with the intended text.
Word timings for captions come later from the cut voice itself (tools/cut/voice_words.py).
"""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from takes import rms_frames  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
MAX_PAUSE, KEEP_PAUSE = 0.42, 0.30   # s of the raw recording
PAD, PAD_FIRST = 0.15, 0.03
SOUND_DB = -70.0                     # above: speech; below: breath, room
REACH = 0.45                         # how far the true edge may lie from the rough time


def onset(db, hop, t):
    """First sound of the sentence that starts near t."""
    i, r, g = int(t / hop), int(REACH / hop), int(0.10 / hop)
    c = [j for j in range(max(g, i - r), min(len(db), i + r)) if db[j] > SOUND_DB and not (db[j - g:j] > SOUND_DB).any()]
    if not c:
        raise SystemExit(f"no speech onset near {t:.2f} s")
    return min(c, key=lambda j: abs(j - i)) * hop


def offset(db, hop, t):
    """End of the last sound of the sentence that ends near t."""
    i, r, g = int(t / hop), int(REACH / hop), int(0.10 / hop)
    c = [j for j in range(max(1, i - r), min(len(db) - g, i + r)) if db[j] > SOUND_DB and not (db[j + 1:j + 1 + g] > SOUND_DB).any()]
    if not c:
        raise SystemExit(f"no speech end near {t:.2f} s")
    return (min(c, key=lambda j: abs(j - i)) + 1) * hop


def silent_runs(rms, hop, a, b, floor_db):
    i0, i1 = int(a / hop), int(b / hop)
    db = 20 * np.log10(rms[i0:i1] + 1e-9)
    quiet = db < floor_db
    runs, start = [], None
    for k, q in enumerate(quiet):
        if q and start is None:
            start = k
        if (not q or k == len(quiet) - 1) and start is not None:
            end = k if not q else k + 1
            if (end - start) * hop > MAX_PAUSE:
                runs.append(((i0 + start) * hop, (i0 + end) * hop))
            start = None
    return runs


def main():
    args = sys.argv[1:]
    only = args[args.index("--only") + 1].split(",") if "--only" in args else None
    if "--only" in args:
        i = args.index("--only"); del args[i : i + 2]
    wav, spec_path, out = Path(args[0]), Path(args[1]), Path(args[2])
    out.mkdir(parents=True, exist_ok=True)
    rms, hop = rms_frames(wav)
    db_all = 20 * np.log10(rms + 1e-9)
    thr = SOUND_DB  # quiet enough to count as a pause
    spec = json.loads(spec_path.read_text())
    seg_def = {a["key"]: a for a in json.loads((ROOT / "src/segments.json").read_text())["ads"]}
    report = ["# Schnitt (Zeitbereiche)\n"]
    for seg, s in spec.items():
        if seg.startswith("_"):
            continue
        ad = seg_def[seg]
        if only and seg not in only:  # keep the other segments in edit.md as they are on disk
            old = out / f"{seg}.edl.json"
            if old.exists():
                dur = sum(y - x for x, y in json.loads(old.read_text())["edl"])
                report.append(f"## {seg}  ({len(json.loads(old.read_text())['edl'])} Stücke, {dur / ad['tempo']:.1f} s nach Tempo {ad['tempo']}×)\n\n{s['text']}\n")
            continue
        edl = []
        for k, (a, b) in enumerate(s["ranges"]):
            a2 = max(0.0, onset(db_all, hop, a) - (PAD if k else PAD_FIRST))
            b2 = offset(db_all, hop, b) + PAD
            pieces = [[a2, b2]]
            for ra, rb in silent_runs(rms, hop, a2 + PAD + 0.01, b2 - PAD - 0.01, thr):
                s0, e0 = pieces.pop()
                pieces += [[s0, ra + KEEP_PAUSE / 2], [rb - KEEP_PAUSE / 2, e0]]  # keep KEEP_PAUSE of the pause
            edl += [[round(x, 3), round(y, 3)] for x, y in pieces if y - x > 0.05]
        (out / f"{seg}.edl.json").write_text(json.dumps({"segment": seg, "tempo": ad["tempo"], "tail": ad.get("tail", 1.2), "edl": edl, "words": [], "text": s["text"]}, ensure_ascii=False, indent=1))
        dur = sum(y - x for x, y in edl)
        report.append(f"## {seg}  ({len(edl)} Stücke, {dur / ad['tempo']:.1f} s nach Tempo {ad['tempo']}×)\n\n{s['text']}\n")
    (out / "edit.md").write_text("\n".join(report) + "\n")
    print("\n".join(report))


if __name__ == "__main__":
    main()
