# bash check.sh <ad> <final name> <L> <scratch dir>  : cover, decode, loudness, music lift, contact sheet
TOOLS="$(cd "$(dirname "$0")" && pwd)"; W="${REELS_DIR:-$HOME/Downloads/mechdost/new-reels/source/ads}"; cd "$W" || exit 1
F="$W/../../../final"/$2; ffmpeg -nostdin -v error -y -ss 1.3 -i $F.mp4 -frames:v 1 -q:v 2 $F-cover.jpg &
ffmpeg -nostdin -v error -y -i $F.mp4 -vf "fps=1/1.5,scale=200:-2,tile=6x2" -frames:v 1 $4/chk-$1.jpg &
echo "$2 $(ffprobe -v error -show_entries stream=width,height:format=duration -of csv=p=0 $F.mp4 | tr '\n' ' ') errors:[$(ffmpeg -nostdin -v error -i $F.mp4 -f null - 2>&1)] $(ffmpeg -nostdin -hide_banner -i $F.mp4 -af ebur128=peak=true -f null - 2>&1 | grep -E '^ +(I:|Peak:)' | tr -s ' \n' ' ')" &
python3 -I "$TOOLS/lift.py" $F.mp4 $3 & wait
