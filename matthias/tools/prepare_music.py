"""Music beds: calm, licence-free, no vocals, a different piece per ad (briefing page 4). Source: Mixkit (Mixkit License).
The pieces were checked for voices (Silero VAD: none) and start at full level, so music is there from the first frame.

    python3 -I tools/prepare_music.py        # assets/music/src/mixkit-<id>.mp3 -> assets/music/<ad>.wav

Each bed is cut to the ad's length and evened out a little, so quiet passages do not disappear under the voice.
The mix (tools/mix.py) sets the level: -34 LUFS, 20 dB under the voice.
"""
import json, re, subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MUSIC = {  # ad: (Mixkit id, title, artist)
    "ad1": (529, "Walking in the Park", "Diego Nava"),
    "ad2": (440, "Infinity", "Arulo"),
    "ad3": (749, "Relaxation 05", "Lily J"),
    "ad4": (27, "Serene Moments", "Ahjay Stelino"),
    "ad5": (532, "A Happy Child", "Diego Nava"),
}


def bed(ad):
    mid, title, artist = MUSIC[ad]
    dur = json.loads((ROOT / f"data/media/{ad}.json").read_text())["duration"] + 3
    src, dst = ROOT / f"assets/music/src/mixkit-{mid}.mp3", ROOT / f"assets/music/{ad}.wav"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(src), "-af",
                    f"aresample=48000,silenceremove=start_periods=1:start_threshold=-45dB,atrim=0:{dur:.2f},"
                    "acompressor=threshold=-26dB:ratio=2.5:attack=60:release=900:makeup=1",
                    "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(dst)], check=True)
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(dst), "-af", "ebur128=framelog=info", "-f", "null", "-"], capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r"S:\s*(-?[\d.]+)", r) if float(x) > -100]
    i, lra = re.findall(r"I:\s*(-?[\d.]+) LUFS", r)[-1], re.findall(r"LRA:\s*(-?[\d.]+) LU", r)[-1]
    return f"{ad}: {title} ({artist}, Mixkit {mid}), {dur:.1f} s, {i} LUFS, LRA {lra}, first 3 s {st[0]:.1f}, quietest 3 s {min(st):.1f}"


if __name__ == "__main__":
    with ThreadPoolExecutor(4) as ex:
        print("\n".join(ex.map(bed, MUSIC)))
