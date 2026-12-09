import json, os, sys, urllib.request, glob, re
BASE = os.environ.get("YUYU_GEN_BASE", "").rstrip("/")  # 例如 https://your-api.example.com/v1
key = os.environ.get("YUYU_GEN_KEY", "")
if not BASE or not key: sys.exit("set YUYU_GEN_BASE and YUYU_GEN_KEY")
H = {"Authorization": "Bearer " + key}
d = sys.argv[1]
for log in sorted(glob.glob(os.path.join(d, "*.log"))):
    k = os.path.basename(log)[:-4]; mp4 = os.path.join(d, k + ".mp4")
    if os.path.exists(mp4): print(k, "done"); continue
    m = re.search(r"task (\S+)", open(log).read())
    if not m: print(k, "no task"); continue
    try:
        q = json.loads(urllib.request.urlopen(urllib.request.Request(BASE + "/video/generations/" + m.group(1), headers=H), timeout=60).read())
    except Exception as e:
        print(k, "err", e); continue
    x = q.get("data") or q; st = x.get("status")
    if st == "SUCCESS":
        open(mp4, "wb").write(urllib.request.urlopen(x["result_url"], timeout=300).read()); print(k, "DOWNLOADED")
    else:
        print(k, st, (x.get("progress") or x.get("fail_reason") or ""))
