#!/bin/bash
# Downloads the sound sources (Mixkit License: free for commercial videos, no attribution; the files themselves must not be
# passed on, so they stay out of git). Slowly, one file every 6 s, because the site refuses quick requests.
#   bash tools/fetch_sounds.sh && python3 -I tools/prepare_sfx.py && python3 -I tools/prepare_music.py
cd "$(dirname "$0")/.." && mkdir -p assets/sfx/src assets/music/src
get() { [ -s "$2" ] && return; for try in 1 2 3; do curl -sSf -A "Mozilla/5.0" -o "$2" "$1" && break; rm -f "$2"; sleep 20; done; sleep 6; }
for id in 2585 2380 2384 2996 2367 2368 2998 2369 3102 3194 2376 1105 1104 542 375 1455 2582 2857; do
  get "https://assets.mixkit.co/active_storage/sfx/$id/$id-preview.mp3" "assets/sfx/src/mixkit-$id.mp3"
done
for id in 529 440 749 27 532; do get "https://assets.mixkit.co/music/$id/$id.mp3" "assets/music/src/mixkit-$id.mp3"; done
cp -n ../.agents/skills/media-use/audio/assets/sfx/impact-bass-1.mp3 ../.agents/skills/media-use/audio/assets/sfx/pop.mp3 assets/sfx/src/
ls assets/sfx/src assets/music/src
