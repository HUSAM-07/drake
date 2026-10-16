#!/usr/bin/env bash
# Re-extract the reference lecture (slides + transcript) once the network allows YouTube.
# The build environment that produced docs/ARCHITECTURE.md could not reach YouTube, so the
# architecture was reconstructed from secondary sources; run this to verify it against the
# actual slides.
#
# Requires: yt-dlp, ffmpeg.   Usage: scripts/extract-video.sh [outDir]
set -euo pipefail
URL="https://youtu.be/L1OBRtfPS34"
OUT="${1:-video-extract}"
mkdir -p "$OUT/frames"
yt-dlp -f "bv*[height<=1080]+ba/b" -o "$OUT/lecture.%(ext)s" --write-auto-subs --write-subs --sub-langs "en.*" --convert-subs srt "$URL"
VIDEO=$(ls "$OUT"/lecture.* | grep -v '\.srt$' | head -1)
# One frame per slide change (scene detection) plus one every 30s as a safety net.
ffmpeg -loglevel error -i "$VIDEO" -vf "select='gt(scene,0.25)',showinfo" -vsync vfr "$OUT/frames/scene-%04d.png"
ffmpeg -loglevel error -i "$VIDEO" -vf fps=1/30 "$OUT/frames/t-%04d.png"
# Plain-text transcript with timestamps.
SRT=$(ls "$OUT"/*.srt | head -1)
awk 'BEGIN{RS="";FS="\n"} {t=substr($2,1,8); $1="";$2=""; gsub(/\n/," "); print t" "$0}' "$SRT" > "$OUT/transcript.txt"
echo "frames: $(ls "$OUT/frames" | wc -l) · transcript: $OUT/transcript.txt"
