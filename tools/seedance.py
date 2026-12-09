import json, sys, base64, urllib.request, os, time, io
# usage: seedance.py first.png out.mp4 prompt_file [duration] [last.png]
from PIL import Image
BASE = os.environ.get("JUJU_GEN_BASE", "").rstrip("/")  # 例如 https://your-api.example.com/v1
key = os.environ.get("JUJU_GEN_KEY", "")
if not BASE or not key: sys.exit("set JUJU_GEN_BASE and JUJU_GEN_KEY")
first, out, pf = sys.argv[1], sys.argv[2], sys.argv[3]
dur = int(sys.argv[4]) if len(sys.argv) > 4 else 4
last = sys.argv[5] if len(sys.argv) > 5 else first
def uri(p):
    im = Image.open(p).convert("RGB"); im.thumbnail((1024, 1024))
    b = io.BytesIO(); im.save(b, "JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()
prompt = open(pf, encoding="utf-8").read().strip()
body = {"model": "doubao-seedance-2.5", "prompt": prompt, "duration": dur, "size": "720p",
        "images": [uri(first), uri(last)],
        "metadata": {"resolution": "720p", "ratio": "adaptive", "watermark": False, "generate_audio": False}}
H = {"Authorization": "Bearer " + key, "Content-Type": "application/json"}
def call(url, data=None):
    try:
        return json.loads(urllib.request.urlopen(urllib.request.Request(url, data=data, headers=H), timeout=120).read())
    except urllib.error.HTTPError as e:
        print("HTTP", e.code, e.read()[:800].decode("utf-8", "replace")); sys.exit(1)
r = call(BASE + "/video/generations", json.dumps(body).encode())
tid = r.get("id") or r.get("task_id") or (r.get("data") or {}).get("task_id")
print("task", tid, flush=True)
t = time.time()
while True:
    time.sleep(10)
    q = call(BASE + "/video/generations/" + tid)
    d = q.get("data") or q
    st = d.get("status")
    if st == "SUCCESS":
        url = d.get("result_url"); break
    if st == "FAILURE":
        print("FAILURE", json.dumps(q, ensure_ascii=False)[:800]); sys.exit(1)
    if time.time() - t > 1500:
        print("TIMEOUT"); sys.exit(1)
open(out, "wb").write(urllib.request.urlopen(url, timeout=300).read())
print("OK", out, round(time.time() - t), "s")
