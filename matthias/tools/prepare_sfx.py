"""Sound effects of the 5 ads (briefing "Geräusche" per ad), all from assets/sfx/src: Mixkit sound effects (Mixkit
License) and two Pixabay-licensed files (impact-bass-1, pop); commercial use without attribution.

    python3 -I tools/prepare_sfx.py

Every take is trimmed, faded, converted to 48 kHz stereo WAV and levelled so that its loudest 400 ms sit at -26 LUFS
(momentary), i.e. ~12 dB under the -14 LUFS voice. Writes assets/sfx/sfx.json with the moment of the peak, so the builder
can land the hit on the picture. Also makes street.wav (Ad 5, quiet street under the whole ad).
"""
import json, re, subprocess, wave
from pathlib import Path
import numpy as np

OUT = Path(__file__).resolve().parent.parent / "assets" / "sfx"
SRC = OUT / "src"
TARGET_M = -26.0
M = lambda i: f"mixkit-{i}.mp3"
# type -> takes: (source, filters, optional second input "thud": a short low knock mixed underneath)
TAKES = {
    # Ad 1: Reißzwecke, Papier, Stift
    "pin":     [(M(2585), "atrim=0:0.16,asetrate=48000*0.8,aresample=48000,lowpass=f=6500,afade=t=out:st=0.1:d=0.08", "thud")],
    "paper":   [(M(2380), "atrim=0.12:0.72,asetpts=PTS-STARTPTS,afade=t=in:d=0.03,afade=t=out:st=0.4:d=0.2"),
                (M(2384), "afade=t=out:st=0.25:d=0.1")],
    "crumple": [(M(2996), "atrim=0.08:0.9,asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=0.55:d=0.27")],
    "pen":     [(M(2367), "atrim=0:1.0,afade=t=out:st=0.8:d=0.2"), (M(2368), "atrim=0:1.05,afade=t=out:st=0.85:d=0.2")],
    "marker":  [(M(2998), "atrim=0:0.5,afade=t=out:st=0.35:d=0.15"), (M(2369), "atrim=0:0.55,afade=t=out:st=0.4:d=0.15")],
    # Ad 2: Papier reißen, Stift
    "rip":     [(M(3102), "atrim=1.32:1.95,asetpts=PTS-STARTPTS,highpass=f=500,afade=t=in:d=0.02,afade=t=out:st=0.45:d=0.18"),
                (M(3102), "atrim=0.35:1.0,asetpts=PTS-STARTPTS,highpass=f=500,afade=t=in:d=0.02,afade=t=out:st=0.45:d=0.2")],
    "pencil":  [(M(3194), "atrim=0:0.85,afade=t=out:st=0.65:d=0.2"), (M(2376), "atrim=0:0.9,afade=t=out:st=0.7:d=0.2")],
    # Ad 5: Papierklappen, Schritte (leise Straße: street.wav)
    "flap":    [(M(1105), "atrim=0.18:0.62,asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=0.28:d=0.16"),
                (M(1104), "atrim=0.06:0.4,asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=0.2:d=0.14")],
    "steps":   [(M(542), "atrim=0.15:3.1,asetpts=PTS-STARTPTS,atempo=1.32,highpass=f=120,afade=t=in:d=0.05,afade=t=out:st=1.9:d=0.3")],
    # Ad 3: elektrisches Knistern, Stecker, lautes Schalter-Klick
    "crackle": [(M(1455), "atrim=0.25:0.85,asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=0.4:d=0.2")],
    "plug":    [(M(2857), "atrim=0:0.3,asetrate=48000*0.85,aresample=48000,afade=t=out:st=0.22:d=0.1", "thud")],
    "switch":  [(M(2582), "atrim=0:0.3,afade=t=out:st=0.18:d=0.12")],
    # Ad 4: Stiftkappe, Strich, Stempel (Telefonklingeln: Paket)
    "cap":     [("pop.mp3", "atrim=0:0.25,highpass=f=300,afade=t=out:st=0.12:d=0.13")],
    "stroke":  [(M(2998), "atrim=0:0.62,afade=t=out:st=0.45:d=0.17")],
    "stamp":   [("impact-bass-1.mp3", "atrim=0:0.7,afade=t=out:st=0.45:d=0.25")],
}


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, check=True)


def momentary_max(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "apad=pad_dur=0.5,ebur128=framelog=info", "-f", "null", "-"], capture_output=True, text=True)
    return max([v for v in map(float, re.findall(r"M:\s*(-?[\d.]+)", r.stderr)) if v > -70] or [-70.0])


def read_wav(path):
    with wave.open(str(path)) as w:
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, w.getnchannels()).astype(np.float32) / 32768, w.getframerate()


# the knock of a thumbtack / plug: 150 -> 90 Hz in 70 ms, synthesised
THUD = "aevalsrc='0.8*sin(2*PI*(150-430*t)*t)*exp(-38*t)':s=48000:d=0.12"
out = {}
for name, takes in TAKES.items():
    lst = []
    for i, (src, af, *extra) in enumerate(takes):
        dst, tmp = OUT / f"{name}-{i + 1}.wav", OUT / f".tmp-{name}-{i}.wav"
        if extra:
            run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(SRC / src), "-f", "lavfi", "-i", THUD, "-filter_complex",
                 f"[0:a]aresample=48000,aformat=channel_layouts=stereo,{af}[a];[1:a]aformat=channel_layouts=stereo,volume=0.7[b];[a][b]amix=inputs=2:duration=longest:normalize=0[o]",
                 "-map", "[o]", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(tmp)])
        else:
            run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(SRC / src), "-af", f"aresample=48000,{af}", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(tmp)])
        gain = TARGET_M - momentary_max(tmp)
        run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp), "-af", f"volume={gain:.2f}dB,alimiter=limit=0.7:level=false", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(dst)])
        tmp.unlink()
        a, sr = read_wav(dst)
        env = np.abs(a).max(axis=1)
        # hits land with their peak; long sounds (writing, steps, paper) with their first clear sound
        peak = float(np.argmax(env) / sr) if name in ("pin", "plug", "switch", "stamp", "cap") else float(np.argmax(env > env.max() * 0.25) / sr)
        lst.append({"file": dst.name, "peak": round(peak, 3), "dur": round(len(a) / sr, 3), "momentary": round(momentary_max(dst), 1), "gain": round(gain, 1)})
    out[name] = {"takes": lst, "vol": 1, "gainDb": 0}
(OUT / "sfx.json").write_text(json.dumps(out, indent=1))
# street: 90 s, looped with a 4 s crossfade so no seam is heard
run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(SRC / M(375)), "-i", str(SRC / M(375)), "-filter_complex",
     "[0:a]aresample=48000,atrim=0.3:46.5,asetpts=PTS-STARTPTS[a];[1:a]aresample=48000,atrim=0.3:46.5,asetpts=PTS-STARTPTS[b];[a][b]acrossfade=d=4:c1=tri:c2=tri,highpass=f=90[o]",
     "-map", "[o]", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(OUT / "street.wav")])
for k, v in out.items():
    print(k, v["takes"])
