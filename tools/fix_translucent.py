# 修半透明特效：Seedance 把爱心、幽灵光晕、扇子残影画成“半透明叠在绿幕上”，抠像后发绿 / 发棕。
# 做法：找出身体以外的特效像素（以及指定区域内带绿的像素），把绿幕成分“反混合”掉，
#      必要时按指定颜色重新上色，再按 a*F + (1-a)*绿 写回视频——运行时照常抠像即可得到干净的半透明特效。
# 用法：fix_translucent.py in.mp4 out.mp4 [--recolor R,G,B] [--box x0,y0,x1,y1]（box 为 0~1 的相对坐标）
import argparse, subprocess
import numpy as np
from scipy import ndimage

ap = argparse.ArgumentParser()
ap.add_argument('src'); ap.add_argument('dst')
ap.add_argument('--recolor', help='身体以外的特效统一改成这个颜色（保留明暗），如 255,140,175')
ap.add_argument('--box', action='append', default=[], help='身体内也要去绿的区域')
ap.add_argument('--glow', default='255,255,255', help='光晕本来的颜色（反混合时的目标色），如幽灵 = 白，爱心 = 粉')
a = ap.parse_args()

w, h = [int(x) for x in subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', a.src]).decode().split(',')[:2]]
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', a.src, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
V = np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3)
f0 = V[0].astype(np.float32) / 255
K = np.concatenate([f0[2:8, 2:8].reshape(-1, 3), f0[2:8, -8:-2].reshape(-1, 3), f0[-8:-2, 2:8].reshape(-1, 3), f0[-8:-2, -8:-2].reshape(-1, 3)]).mean(0)
kc = np.array([-0.169 * K[0] - 0.331 * K[1] + 0.5 * K[2], 0.5 * K[0] - 0.419 * K[1] - 0.081 * K[2]])
E = K[1] - max(K[0], K[2])
recolor = np.array([float(x) / 255 for x in a.recolor.split(',')]) if a.recolor else None
T = np.array([float(x) / 255 for x in a.glow.split(',')])
TK = T - K; TK2 = float(TK @ TK)
boxmask = np.zeros((h, w), bool)
for b in a.box:
    x0, y0, x1, y1 = [float(v) for v in b.split(',')]
    boxmask[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)] = True

p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', '60', '-i', '-',
                      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', a.dst], stdin=subprocess.PIPE)
fixed_px = 0
for fr in V:
    c = fr.astype(np.float32) / 255
    cb = -0.169 * c[..., 0] - 0.331 * c[..., 1] + 0.5 * c[..., 2]
    cr = 0.5 * c[..., 0] - 0.419 * c[..., 1] - 0.081 * c[..., 2]
    d = np.hypot(cb - kc[0], cr - kc[1])
    ad = np.clip((d - 0.13) / 0.14, 0, 1)
    # 身体 = 最大的不透明连通块（稍微膨胀，免得啃到描边）
    lab, n = ndimage.label(ad > 0.5)
    if n:
        sizes = ndimage.sum(np.ones_like(ad), lab, range(1, n + 1))
        body = ndimage.binary_dilation(lab == (1 + int(np.argmax(sizes))), iterations=3)
    else:
        body = np.zeros_like(ad, bool)
    e = c[..., 1] - np.maximum(c[..., 0], c[..., 2])
    particle = (ad > 0.02) & ~body
    target = (particle | (boxmask & (e > 0.03))) & (ad > 0.02)
    if target.any():
        # 光晕：带一点绿（e > 0）的像素 = 目标色 T 半透明叠在绿幕上。投影到 K→T 连线上求透明度，颜色就是 T
        glow = target & (e > 0.012)
        a_proj = np.clip(((c - K) @ TK) / TK2, 0, 1)
        alpha = np.where(glow, a_proj, 1.0)
        F = np.where(glow[..., None], T, c)
        if recolor is not None:   # 不带绿的特效（棕色的爱心等）：按明暗改成指定颜色
            lum = c.mean(-1, keepdims=True)
            solid = particle & ~glow
            F = np.where(solid[..., None], np.clip(recolor * (0.55 + 0.75 * lum), 0, 1), F)
        out = alpha[..., None] * F + (1 - alpha[..., None]) * K
        c = np.where(target[..., None], out, c)
        fixed_px += int(target.sum())
    p.stdin.write((np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8).tobytes())
p.stdin.close(); p.wait()
print(f'{a.src} → {a.dst}: {len(V)} 帧，修正像素 {fixed_px}')
