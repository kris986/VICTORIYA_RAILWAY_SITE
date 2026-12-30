#!/usr/bin/env bash
set -euo pipefail

# Offline build step. Requires FFmpeg with libsvtav1 and MJPEG encoders.
# Original images stay intact and are not requested by the responsive markup.
cd "$(dirname "$0")/../public/assets"

make_avif() {
  local source="$1" stem="$2" width="$3"
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$source" \
    -vf "scale=$width:-2:flags=lanczos:out_color_matrix=bt709:out_range=tv" \
    -frames:v 1 -an -map_metadata -1 -c:v libsvtav1 -crf 30 -preset 8 \
    -svtav1-params tune=0 -pix_fmt yuv420p -colorspace bt709 \
    -color_primaries bt709 -color_trc iec61966-2-1 -color_range tv \
    "$stem-$width.avif"
}

make_fallback() {
  local source="$1" stem="$2" width="$3"
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$source" \
    -vf "scale=$width:-2:flags=lanczos" -frames:v 1 -an -map_metadata -1 \
    -c:v mjpeg -q:v 4 -pix_fmt yuvj444p -update 1 "$stem-$width.jpg"
}

for stem in tarot-world-v2 tarot-wheel-v2 tarot-empress-v2; do
  for width in 320 480 640; do
    make_avif "$stem.jpg" "$stem" "$width"
  done
  make_fallback "$stem.jpg" "$stem" 640
done

for width in 480 768 1152; do
  make_avif viktoria-photo-source.png viktoria-photo "$width"
done
make_fallback viktoria-photo-source.png viktoria-photo 1152
