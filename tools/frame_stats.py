import subprocess, sys, numpy as np
def frames(path, s=96):
    raw = subprocess.run(["ffmpeg","-v","error","-i",path,"-vf",f"scale={s}:{s},format=gray","-f","rawvideo","-"],capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, s, s).astype(np.float32)
def stats(path, thr=0.35):
    f = frames(path)
    d = np.abs(np.diff(f, axis=0)).mean(axis=(1,2))       # 相邻帧差
    head = 0
    while head < len(d) and d[head] < thr: head += 1
    tail = 0
    while tail < len(d) and d[len(d)-1-tail] < thr: tail += 1
    seam = np.abs(f[-1]-f[0]).mean()
    return len(f), head, tail, seam, d
if __name__ == "__main__":
    for p in sys.argv[1:]:
        n, h, t, seam, d = stats(p)
        print(f"{p.split('/')[-1]:14s} frames={n} 静止头={h} 静止尾={t} 首尾差={seam:.2f} 中位运动={np.median(d):.2f}")
