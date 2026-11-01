#!/usr/bin/env bash
# Break a reference film down before writing a beat sheet.
#   film/tools/analyze-reference.sh <video> <out-dir>
# Writes: probe.txt (size, fps, duration), sheet-1fps-*.jpg and sheet-4fps-*.jpg (contact sheets), cuts.txt
# (scene changes), audio.mp3, and transcript.json + words.txt (word timings, via fal speech-to-text; needs
# FAL_API_KEY and costs about $0.06). Read the 4 fps sheets for motion; the transcript is the voice's clock.
set -euo pipefail
src="$1"; out="$2"
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$out"

ffprobe -v error -show_entries format=duration:stream=codec_type,width,height,r_frame_rate -of compact "$src" > "$out/probe.txt"
ffmpeg -v error -y -i "$src" -vf "fps=1,scale=400:-2,tile=6x6" "$out/sheet-1fps-%02d.jpg"
ffmpeg -v error -y -i "$src" -vf "fps=4,scale=320:-2,tile=8x8" "$out/sheet-4fps-%02d.jpg"
ffmpeg -v error -i "$src" -filter:v "select='gt(scene,0.25)',showinfo" -f null - 2>&1 \
  | grep -o "pts_time:[0-9.]*" | cut -d: -f2 > "$out/cuts.txt" || true
ffmpeg -v error -y -i "$src" -vn -ac 1 -b:a 64k "$out/audio.mp3"

if [ -n "${FAL_API_KEY:-}" ]; then
  echo '{"language_code":"eng","tag_audio_events":true}' > "$out/stt.json"
  node "$here/run.mjs" fal-ai/elevenlabs/speech-to-text "$out/stt.json" "$out/transcript.json" "audio_url=$out/audio.mp3" >/dev/null
  python3 -I -c "
import json,sys
w=[x for x in json.load(open(sys.argv[1]))['words'] if x.get('type')=='word']
open(sys.argv[2],'w').write(' '.join(f\"{x['text']}@{x['start']:.2f}\" for x in w)+'\n')" "$out/transcript.json" "$out/words.txt"
fi
cat "$out/probe.txt"; echo "cuts: $(wc -l < "$out/cuts.txt")"; ls "$out"
