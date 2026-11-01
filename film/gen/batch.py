"""Run a batch of fal jobs in parallel through run.mjs.
Usage: python3 -I batch.py <jobs.json> <outdir>
jobs.json: [{"id", "endpoint", "input": {...}, "files": {"field[]": "path", ...}}]
Prompts get style.txt appended when "style": true.
"""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
jobs = json.load(open(sys.argv[1]))
out = sys.argv[2]
os.makedirs(out, exist_ok=True)
style = open(os.path.join(HERE, "style.txt")).read().strip()


def run(job):
    inp = dict(job["input"])
    if job.get("style"):
        inp["prompt"] = inp["prompt"].strip() + " " + style
    ipath = os.path.join(out, job["id"] + ".in.json")
    json.dump(inp, open(ipath, "w"), indent=2)
    args = ["node", os.path.join(HERE, "run.mjs"), job["endpoint"], ipath, os.path.join(out, job["id"] + ".json")]
    for field, paths in job.get("files", {}).items():
        for p in paths if isinstance(paths, list) else [paths]:
            args.append(f"{field}={p}")
    r = subprocess.run(args, capture_output=True, text=True)
    return job["id"], r.returncode, (r.stdout + r.stderr).strip()[-400:]


with ThreadPoolExecutor(max_workers=int(os.environ.get("PAR", "6"))) as ex:
    for jid, code, msg in ex.map(run, jobs):
        print(("ok  " if code == 0 else "FAIL"), jid, msg)
