# 让循环动画无缝：把片尾最后 L 帧淡入到片头前 L 帧，输出 = 正文 + （片尾→片头的过渡）
# 播放到结尾时，画面已经过渡成片头的样子，接回正文第一帧完全连续，不会“跳一下”
# 用法：seamless_loop.py in.mp4 out.mp4 [L=20]
import subprocess, sys

src, dst = sys.argv[1], sys.argv[2]
L = int(sys.argv[3]) if len(sys.argv) > 3 else 20
n = int(subprocess.check_output(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", src]).decode().strip())
if n < 4 * L:
    L = max(6, n // 6)
fc = (
    f"[0:v]split=3[a][b][c];"
    f"[a]trim=start_frame={L}:end_frame={n - L},setpts=PTS-STARTPTS,settb=AVTB,fps=60[body];"
    f"[b]trim=start_frame={n - L},setpts=PTS-STARTPTS,settb=AVTB,fps=60[tail];"
    f"[c]trim=end_frame={L},setpts=PTS-STARTPTS,settb=AVTB,fps=60[head];"
    f"[tail][head]xfade=transition=fade:duration={(L - 1) / 60:.4f}:offset=0[x];"
    f"[body][x]concat=n=2:v=1:a=0[out]"
)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-filter_complex", fc, "-map", "[out]", "-fps_mode", "cfr",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart", dst], check=True)
print(f"{src} → {dst}  ({n} → {n - L} 帧, 过渡 {L} 帧)")
