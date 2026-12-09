#!/bin/bash
# 把 Seedance 24fps 视频运动补偿插帧到 60fps，并缩到 512px
in="$1"; out="$2"; size="${3:-512:512}"
[ -s "$out" ] && exit 0
ffmpeg -v error -y -i "$in" -vf "scale=${size}:flags=lanczos,minterpolate=fps=60:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none" -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -an -movflags +faststart "$out.tmp.mp4" && mv "$out.tmp.mp4" "$out" && echo "done $(basename $out)"
