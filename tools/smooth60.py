# 把 Seedance 原片（标称 24fps）做成真正均匀流畅的 60fps
#
# 问题：Seedance 的输出节奏不均匀——
#   * 有的片子每 2 帧或每 4 帧重复一帧（实际只有 12~18fps）；
#   * 有的在大动作中间突然“几乎不动”一两帧，然后再跳一大步。
#   直接插帧到 60fps 会把这些停顿拉成一小段静止，看起来一顿一顿的。
#
# 做法（按运动量重新分配时间）：
#   1. 算相邻原始帧的运动量 d[i]，以及它附近 7 帧的中位数 m[i]（局部节奏）；
#   2. 每个帧间隔的时长按 d[i] / m[i] 分配：停顿的间隔被压短，跳太大的间隔被拉长；
#      整体的快慢起伏（m 的变化）保持不变，总时长也不变；
#   3. 按新时间戳用运动补偿插帧到 60fps。
#
# 用法：smooth60.py in.mp4 out.mp4 [宽:高] [both|dedup|retime]
import json
import os
import subprocess
import sys
import tempfile

import numpy as np

SRC_FPS = 24
NOISE = 0.15          # 压缩噪声导致的“帧差地板”（256px 灰度平均绝对差）


def gray_frames(path, w=256):
    W, H = [int(x) for x in subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", path]).decode().split(',')[:2]]
    h = int(round(H * w / W / 2) * 2)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w).astype(np.int16)


def retime(d):
    """返回每个帧间隔的新时长（秒），总和等于原时长"""
    n = len(d)
    base = 1.0 / SRC_FPS
    dt = np.full(n, base)
    for i in range(n):
        m = float(np.median(d[max(0, i - 3): i + 4]))
        if m < NOISE * 1.5:
            continue                                   # 本来就几乎静止的段落，保持原速
        w = max(d[i] - NOISE * 0.5, 0) / max(m - NOISE * 0.5, 1e-3)
        dt[i] = base * min(max(w, 0.08), 2.2)
    return dt * (n * base / dt.sum())


def duplicates(d):
    """完全重复的帧（帧差远小于前后两侧，或按周期出现）"""
    n = len(d)
    r = np.array([d[i] / max(1e-3, min(d[i - 1], d[i + 1])) if 0 < i < n - 1 else 9 for i in range(n)])
    moving = np.array([0 < i < n - 1 and min(d[i - 1], d[i + 1]) > 0.12 for i in range(n)])
    drop = set(i + 1 for i in range(n) if moving[i] and r[i] < 0.4)
    for P in (2, 3, 4, 5):
        for ph in range(P):
            idx = [i for i in range(1, n - 1) if i % P == ph and moving[i]]
            rest = [i for i in range(1, n - 1) if i % P != ph and moving[i]]
            if len(idx) >= 6 and rest and np.median(r[idx]) < 0.7 and np.median(r[rest]) > 1.0:
                drop.update(i + 1 for i in idx if r[i] < 0.8)
    out, last = [], -9
    for k in sorted(drop):
        if k - last > 1:
            out.append(k); last = k
    return out


def smooth(src, dst, size="512:512", mode="both"):
    g = gray_frames(src)
    d = np.abs(np.diff(g, axis=0)).mean(axis=(1, 2))
    drop = set(duplicates(d)) if mode in ("both", "dedup") else set()
    keep = [i for i in range(len(g)) if i not in drop]
    # 丢帧后：每个保留帧的间隔 = 原始间隔之和；运动量按保留帧重新算
    gaps = np.diff(keep).astype(float) / SRC_FPS
    dk = np.abs(np.diff(g[keep], axis=0)).mean(axis=(1, 2))
    if mode in ("both", "retime"):
        rt = retime(dk) * SRC_FPS            # 相对系数（均值约 1）
        dt = gaps * rt
        dt *= gaps.sum() / dt.sum()
    else:
        dt = gaps
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-vf", f"scale={size}:flags=lanczos", os.path.join(tmp, "f%04d.png")], check=True)
        allf = sorted(f for f in os.listdir(tmp) if f.endswith(".png"))
        files = [allf[i] for i in keep if i < len(allf)][:len(dt) + 1]
        lst = os.path.join(tmp, "list.txt")
        with open(lst, "w") as fh:
            for f, t in zip(files, list(dt) + [1.0 / SRC_FPS]):
                fh.write(f"file '{os.path.join(tmp, f)}'\nduration {t:.6f}\n")
            fh.write(f"file '{os.path.join(tmp, files[-1])}'\n")   # concat 要求最后一帧再写一次
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst,
                        "-vf", "minterpolate=fps=60:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none",
                        "-fps_mode", "cfr", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                        "-an", "-movflags", "+faststart", dst], check=True)
    return len(drop), len(g)


if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    size = sys.argv[3] if len(sys.argv) > 3 else "512:512"
    mode = sys.argv[4] if len(sys.argv) > 4 else "both"     # both | dedup | retime | none
    dropped, n = smooth(src, dst, size, mode)
    print(json.dumps({"src": src, "frames": n, "dropped": dropped, "mode": mode}))
