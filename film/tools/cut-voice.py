"""Cut one voice-over take into phrase files and place each so its first word lands on a cue.

    python3 -I film/tools/cut-voice.py <take.wav> <transcript.json> <cues.json> <out-dir>

cues.json: [{"id": "vo-01", "from": "Today's", "to": "chat.", "at": 4.8}, ...]: the phrase from word `from`
through word `to` (first matches, in order), with its first word placed at film time `at`.
Writes <out-dir>/<id>.wav (10 ms fade in, 60 ms out) and prints one <audio> line per phrase for index.html.
One take keeps the read consistent; cutting it lets the picture set the pauses.
"""
import json, subprocess, sys

take, transcript, cues_path, out = sys.argv[1:5]
words = [w for w in json.load(open(transcript))["words"] if w.get("type", "word") == "word"]
cues = json.load(open(cues_path))
i = 0
for c in cues:
    while words[i]["text"] != c["from"]:
        i += 1
    first = words[i]
    while words[i]["text"] != c["to"]:
        i += 1
    last = words[i]
    i += 1
    a = max(0.0, first["start"] - 0.12)
    b = last["end"] + 0.25
    d = b - a
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", take, "-af",
                    f"atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st={d - 0.06:.3f}:d=0.06",
                    "-c:a", "pcm_s16le", f"{out}/{c['id']}.wav"], check=True)
    start = c["at"] - (first["start"] - a)
    print(f'<audio id="{c["id"]}" class="clip" src="assets/audio/{c["id"]}.wav" data-start="{start:.2f}" '
          f'data-duration="{d:.2f}" data-volume="1" data-audio-group="voiceover"></audio>')
