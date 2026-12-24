"""Second, independent check of every cut voice file against the planned text: nothing extra (left-over takes,
slips), nothing lost.

    python3 -I tools/cut/verify.py [--only seg,seg]

voice_words.py listens island by island (≤ 7 s, so Whisper cannot skip a repeat); this check listens to longer
windows (≤ 24 s, cut in the middle of a pause), where short words at the start of a sentence have context.
A word counts as missing only if BOTH did not hear it. Prints one block per segment; writes data/work/verify.md.
"""
import json
import subprocess
import sys
from difflib import SequenceMatcher
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pieces import MODEL, canon  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
SR = 16000


def windows(a, longest=24.0):
    """Cut points in the middle of the longest pause within the last 10 s before the limit."""
    n = SR // 100
    rms = np.sqrt((a[: len(a) // n * n].reshape(-1, n) ** 2).mean(1) + 1e-12)
    quiet = 20 * np.log10(rms) < -55
    cuts, t0, T = [0.0], 0.0, len(a) / SR
    while T - t0 > longest:
        best, i = (0, t0 + longest), int((t0 + longest - 10) * 100)
        end = min(int((t0 + longest) * 100), len(quiet))
        while i < end:
            if quiet[i]:
                j = i
                while j < end and quiet[j]:
                    j += 1
                best = max(best, (j - i, (i + j) / 200)); i = j
            i += 1
        cuts.append(best[1]); t0 = best[1]
    return list(zip(cuts, cuts[1:] + [T]))


def main():
    args = sys.argv[1:]
    only = args[args.index("--only") + 1].split(",") if "--only" in args else None
    from faster_whisper import WhisperModel

    model = WhisperModel(MODEL, device="cpu", compute_type="int8", cpu_threads=4)
    out = ["# Prüfung der Schnitte (neu transkribiert vs. geplant)\n"]
    for wj in sorted((ROOT / "data/timing").glob("*.words.json")):
        seg = wj.name.replace(".words.json", "")
        if only and seg not in only:
            continue
        wav = ROOT / "assets/media" / f"{seg}.voice.wav"
        if not wav.exists():
            continue
        raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"], capture_output=True).stdout
        a = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768
        heard, stamps = [], []
        for t0, t1 in windows(a):
            segs, _ = model.transcribe(a[int(t0 * SR): int(t1 * SR)], language="de", beam_size=5, vad_filter=False, condition_on_previous_text=False, word_timestamps=True)
            for w in (x for s in segs for x in (s.words or [])):
                if w.word.strip():
                    heard.append(w.word.strip()); stamps.append(round(t0 + w.start, 2))
        plan = [w["text"] for w in json.loads(wj.read_text()) if w["text"]]
        P, H = [canon(x) for x in plan], [canon(x) for x in heard]
        sm = SequenceMatcher(None, P, H, autojunk=False)
        issues = []
        for op, i1, i2, j1, j2 in sm.get_opcodes():
            if op == "equal":
                continue
            t = stamps[min(j1, len(stamps) - 1)] if stamps else 0
            issues.append(f"{t:6.2f} s  geplant: {' '.join(plan[i1:i2]) or '-':<40} gehört: {' '.join(heard[j1:j2]) or '-'}")
        block = f"## {seg}: {len(plan)} Wörter geplant, {len(heard)} gehört, {len(issues)} Abweichungen\n" + "\n".join(issues) + "\n"
        print(block, flush=True)
        out.append(block); out.append("Gehört: " + " ".join(heard) + "\n")
    (ROOT / "data/work").mkdir(parents=True, exist_ok=True)
    (ROOT / "data/work/verify.md").write_text("\n".join(out))


if __name__ == "__main__":
    main()
