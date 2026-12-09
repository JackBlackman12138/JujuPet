# 剪掉视频首尾“几乎不动”的帧，避免循环/单次播放时多停几帧
import subprocess, sys, os, numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from frame_stats import frames
src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
names = sys.argv[3:] or sorted(f[:-4] for f in os.listdir(src) if f.endswith('.mp4'))
for k in names:
    inp, out = f"{src}/{k}.mp4", f"{dst}/{k}.mp4"
    f = frames(inp)
    d = np.abs(np.diff(f, axis=0)).mean(axis=(1, 2))
    thr = max(0.03, min(0.3, 0.35 * float(np.median(d))))
    h = 0
    while h < len(d) and d[h] < thr: h += 1
    t = 0
    while t < len(d) and d[len(d) - 1 - t] < thr: t += 1
    h = min(max(h - 1, 0), 36)            # 留一帧静止，最多剪 0.6 秒
    t = min(max(t - 1, 0), 48)
    end = len(f) - t                       # 不含
    if np.abs(f[end - 1] - f[h]).mean() < thr and end - h > 60: end -= 1   # 首尾同一帧时去掉重复
    if end - h < 90: h, end = 0, len(f)    # 太短就不剪
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", inp, "-vf", f"trim=start_frame={h}:end_frame={end},setpts=PTS-STARTPTS",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart", out], check=True)
    print(f"{k:10s} 剪头 {h:2d} 帧 剪尾 {len(f)-end:2d} 帧 → {(end-h)/60:.2f}s")
