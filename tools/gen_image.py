import json, sys, base64, urllib.request, os, time
# usage: gen_image.py model out.png prompt_file [size] [ref1.png ref2.png ...]
BASE = os.environ.get("YUYU_GEN_BASE", "").rstrip("/")  # 例如 https://your-api.example.com/v1
key = os.environ.get("YUYU_GEN_KEY", "")
if not BASE or not key: sys.exit("set YUYU_GEN_BASE and YUYU_GEN_KEY")
model, out, pf = sys.argv[1], sys.argv[2], sys.argv[3]
size = sys.argv[4] if len(sys.argv) > 4 else "1024x1024"
refs = sys.argv[5:]
prompt = open(pf, encoding="utf-8").read().strip()
t = time.time()
if refs:
    import uuid
    b = uuid.uuid4().hex
    parts = []
    def field(n, v):
        parts.append(f"--{b}\r\nContent-Disposition: form-data; name=\"{n}\"\r\n\r\n{v}\r\n".encode())
    field("model", model); field("prompt", prompt); field("size", size); field("n", "1")
    for r in refs:
        parts.append(f"--{b}\r\nContent-Disposition: form-data; name=\"image[]\"; filename=\"{os.path.basename(r)}\"\r\nContent-Type: image/png\r\n\r\n".encode() + open(r, "rb").read() + b"\r\n")
    parts.append(f"--{b}--\r\n".encode())
    req = urllib.request.Request(BASE + "/images/edits", data=b"".join(parts), headers={"Authorization": "Bearer " + key, "Content-Type": "multipart/form-data; boundary=" + b})
else:
    body = {"model": model, "prompt": prompt, "size": size, "n": 1}
    req = urllib.request.Request(BASE + "/images/generations", data=json.dumps(body).encode(), headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"})
try:
    resp = urllib.request.urlopen(req, timeout=600).read()
except urllib.error.HTTPError as e:
    print("HTTP", e.code, e.read()[:600].decode("utf-8", "replace")); sys.exit(1)
d = json.loads(resp)
item = d["data"][0]
if item.get("b64_json"):
    open(out, "wb").write(base64.b64decode(item["b64_json"]))
else:
    open(out, "wb").write(urllib.request.urlopen(item["url"], timeout=300).read())
print("OK", model, out, round(time.time() - t), "s")
