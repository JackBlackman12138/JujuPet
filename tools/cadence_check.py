# 检查 60fps 成品是否“均匀流畅”：统计卡顿帧（运动中突然几乎不动的帧）
# 用法：cadence_check.py dir_or_files...
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from smooth60 import gray_frames


def stalls(path):
    v = gray_frames(path)
    d = np.abs(np.diff(v, axis=0)).mean(axis=(1, 2))
    fps_ok = len(v)
    s = 0
    for i in range(len(d)):
        w = d[max(0, i - 6): i + 7]
        m = np.median(w)
        if m > 0.2 and d[i] < 0.45 * m:
            s += 1
    return s, len(v)


if __name__ == "__main__":
    files = []
    for a in sys.argv[1:]:
        files += [os.path.join(a, f) for f in sorted(os.listdir(a)) if f.endswith('.mp4')] if os.path.isdir(a) else [a]
    bad = 0
    for f in files:
        s, n = stalls(f)
        flag = '  <<<' if s > 4 else ''
        bad += s > 4
        print(f"{os.path.basename(f)[:-4]:10s} frames={n:3d} 卡顿帧={s:3d}{flag}")
    print(f"\n{len(files)} 个文件，{bad} 个有明显卡顿")
    sys.exit(1 if bad else 0)
