"""Contact sheet of one ad: stills at chosen times, each labelled with time, cue and spoken words.

    python3 -I tools/sheet.py ad1 4x5 --out /tmp/x.jpg                 # every cue + 0.6 s (motion finished)
    python3 -I tools/sheet.py ad1 9x16 --at 0.1,1.5,C.job+0.3 --out …  # own times; C.<cue> / E.<cue> allowed
    options: --after 0.6  --cols 6  --width 300  --from 20 --to 45  --raw <dir> (keep full-size stills)
    python3 -I tools/sheet.py ad1 4x5 --pairs 1=0,2=C.jeder+1.2 --out …  # briefing preview N (left) next to our still

Builds the ad first (tools/build.mjs into build-sheet/<ad>-<fmt>), so the sheet always shows the current scene.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def main():
    a = sys.argv[1:]
    ad, fmt = a[0], a[1]
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    outdir = f"build-sheet/{ad}-{fmt}"
    b = subprocess.run(["node", "tools/build.mjs", "--only", ad, "--formats", fmt, "--out", outdir], cwd=ROOT, capture_output=True, text=True)
    for line in (b.stdout + b.stderr).splitlines():
        if "⚠" in line and "package graphics" not in line or "rror" in line:
            print(line)
    if b.returncode:
        sys.exit(b.stderr[-1500:])
    name = json.loads((ROOT / outdir / "manifest.json").read_text())[0]
    d = ROOT / name["dir"]
    mix = json.loads((d / "mix.json").read_text())
    C, dur = mix["cues"], mix["duration"]
    words = json.loads((ROOT / "data/timing" / f"{ad}.words.json").read_text())
    t0, t1 = float(opt("--from", 0)), float(opt("--to", dur))
    shots = []
    refs = []
    if opt("--pairs"):
        for x in opt("--pairs").split(","):
            refs.append(x.split("=")[0].strip())
        a += ["--at", ",".join(x.split("=")[1] for x in opt("--pairs").split(","))]
    if opt("--at"):
        for x in opt("--at").split(","):
            m = re.fullmatch(r"C\.(\w+)([+-][\d.]+)?", x.strip())
            shots.append((C[m[1]] + float(m[2] or 0), m[1]) if m else (float(x), ""))
    else:
        after = float(opt("--after", 0.6))
        shots = sorted((c + after, k) for k, c in C.items() if c is not None)
        shots = [s for s in shots if t0 <= s[0] <= t1]
    shots = [(min(max(0, round(t, 3)), dur - 0.02), k) for t, k in shots]
    times = sorted({t for t, _ in shots})
    env = dict(os.environ)
    shell = "/opt/pw-browsers/chromium_headless_shell"
    if os.path.exists(shell):
        env.setdefault("HYPERFRAMES_BROWSER_PATH", shell)
    raw = Path(opt("--raw") or tempfile.mkdtemp(prefix="sheet-"))
    raw.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(["npx", "hyperframes", "snapshot", str(d), "--at", ",".join(f"{t:.3f}" for t in times), "--no-end", "-o", str(raw)], cwd=ROOT, env=env, capture_output=True, text=True)
    files = sorted(raw.glob("frame-*.png"), key=lambda p: int(re.match(r"frame-(\d+)", p.name)[1]))
    if len(files) != len(times):
        sys.exit(f"snapshot failed: {len(files)} of {len(times)} stills\n" + (r.stdout + r.stderr)[-2500:])
    img = dict(zip(times, files))
    W, cols = int(opt("--width", 420 if refs else 300)), int(opt("--cols", 4 if refs else 6))
    if refs:  # preview left, our still right
        both = []
        for r, s in zip(refs, shots):
            both += [(s[0], f"BRIEFING {r}", ROOT / "briefing/vorschau" / (f"{ad}_{r}.png")), (s[0], s[1], img[s[0]])]
    else:
        both = [(t, k, img[t]) for t, k in shots]
    im0 = Image.open(files[0]); H = round(W * im0.height / im0.width); LAB = 40
    rows = -(-len(both) // cols)
    sheet = Image.new("RGB", (cols * (W + 8), rows * (H + LAB + 8)), "white")
    dr = ImageDraw.Draw(sheet); f = ImageFont.truetype(FONT, 13)
    for i, (t, k, src) in enumerate(both):
        x, y = (i % cols) * (W + 8), (i // cols) * (H + LAB + 8)
        sheet.paste(Image.open(src).convert("RGB").resize((W, H), Image.LANCZOS), (x, y + LAB))
        said = " ".join(w["text"] for w in words if w["start"] - 0.05 <= t and w["end"] > t - 0.9)
        dr.text((x + 2, y + 3), f"{t:.2f} s  {k}", fill="#C00000", font=f)
        dr.text((x + 2, y + 21), said[-38:], fill="#222222", font=f)
    out = Path(opt("--out", f"/tmp/{ad}-{fmt}.jpg"))
    sheet.save(out, quality=88)
    if not opt("--raw"):
        shutil.rmtree(raw, ignore_errors=True)
    print(f"{out}  {sheet.width}x{sheet.height}  {len(shots)} stills, video {dur} s")


if __name__ == "__main__":
    main()
