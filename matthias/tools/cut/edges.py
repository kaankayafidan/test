"""True speech edges around given raw times, from the 10 ms level envelope (Whisper word times are off by 0.1-0.3 s).

    python3 -I tools/cut/edges.py <raw16k.wav> a-b [a-b ...]

For each sentence range a-b (rough): the first sound above the room noise near a and the last sound near b, plus the
silence before and after, so a cut can leave the whole word in. "sound" = room noise + 8 dB (catches s, f, t, -en).
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from takes import rms_frames  # noqa: E402


def levels(wav):
    rms, hop = rms_frames(Path(wav))
    db = 20 * np.log10(rms + 1e-9)
    # smooth over 30 ms so a single click does not count as sound
    k = np.convolve(db, np.ones(3) / 3, mode="same")
    floor = float(np.percentile(k, 8))
    return k, hop, floor


def edge(db, hop, thr, t, side, reach=0.6, gap=0.12):
    """side 'on': onset of the speech that starts near t; side 'off': end of the speech that ends near t."""
    n = len(db)
    i = int(t / hop)
    loud = db > thr
    g = int(gap / hop)
    if side == "on":
        # walk to the first loud frame at or after t-reach whose previous `gap` is quiet, closest to t
        best = None
        for j in range(max(g, int((t - reach) / hop)), min(n, int((t + reach) / hop))):
            if loud[j] and not loud[j - g:j].any():
                if best is None or abs(j - i) < abs(best - i):
                    best = j
        return best * hop if best is not None else None
    best = None
    for j in range(max(1, int((t - reach) / hop)), min(n - g, int((t + reach) / hop))):
        if loud[j] and not loud[j + 1:j + 1 + g].any():
            if best is None or abs(j - i) < abs(best - i):
                best = j
    return (best + 1) * hop if best is not None else None


def main():
    db, hop, floor = levels(sys.argv[1])
    thr = floor + 8
    print(f"room noise {floor:.1f} dB, sound > {thr:.1f} dB, 70th pct {np.percentile(db, 70):.1f} dB")
    for r in sys.argv[2:]:
        a, b = map(float, r.split("-"))
        on, off = edge(db, hop, thr, a, "on"), edge(db, hop, thr, b, "off")
        print(f"{r:>18}  on {on if on is None else round(on, 2)}  off {off if off is None else round(off, 2)}")


if __name__ == "__main__":
    main()
