# bash unpack.sh <ad>
TOOLS="$(cd "$(dirname "$0")" && pwd)"; W="${REELS_DIR:-$HOME/Downloads/mechdost/new-reels/source/ads}"; cd "$W" || exit 1
cd "$1" || exit 1
# talking Reels: only the talk clips
if ls talk-*.mp4 >/dev/null 2>&1; then
  for f in talk-*.mp4; do n=${f%.mp4}; mkdir -p "frames/$n"; ffmpeg -nostdin -v error -y -i "$f" -vf "fps=30,scale=1080:1920:flags=lanczos" -q:v 2 "frames/$n/%03d.jpg" & done
  wait; exit
fi
ffmpeg -nostdin -v error -y -i c.png -vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920" -q:v 2 c.jpg &
for n in a b d; do mkdir -p frames/$n; ffmpeg -nostdin -v error -y -i $n-clip.mp4 -vf "fps=30,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920" -q:v 2 frames/$n/%03d.jpg & done; wait; for n in a b d; do ls frames/$n | wc -l; done
# car: the glass shows false lines from 1.2 to 3 s, so only the clean end is used, slowed smoothly
if [ "$1" = car ]; then rm -f frames/d/*; ffmpeg -nostdin -v error -y -ss 3.15 -i d-clip.mp4 -vf "setpts=1.7*(PTS-STARTPTS),minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:vsbmc=1,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920" -q:v 2 frames/d/%03d.jpg; ls frames/d | wc -l; fi
