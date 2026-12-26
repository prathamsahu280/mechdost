# bash stills.sh <folder> "<opening scene>" "<keep>" "<b>" "<c>" "<d>"
TOOLS="$(cd "$(dirname "$0")" && pwd)"; W="${REELS_DIR:-$HOME/Downloads/mechdost/new-reels/source/ads}"; cd "$W" || exit 1
Q="Photorealistic vertical smartphone-ad photo, cinematic natural light, shallow depth of field, sharp, realistic skin, natural hands with five fingers. No text, no logos, no brand names, no badges, number plates blank, no watermark. Clear empty space in the upper third of the frame."
python3 "$TOOLS/hf.py" run $1/a meta/muse-image-2.0/text-to-image "$(python3 -c 'import json,sys;print(json.dumps({"prompt":sys.argv[1],"resolution":"2k","aspect_ratio":"9:16"}))' "$2 $Q")" || exit 1
U=$(cat $1/a.png.url); n=0
for s in "$4" "$5" "$6"; do n=$((n+1)); k=$(echo bcd | cut -c$n); python3 "$TOOLS/hf.py" run $1/$k meta/muse-image-2.0/edit "$(python3 -c 'import json,sys;print(json.dumps({"prompt":sys.argv[1],"image_urls":[sys.argv[2]],"resolution":"2k","aspect_ratio":"9:16"}))' "$3 New moment: $s $Q" "$U")" & done; wait
ffmpeg -nostdin -v error -y -i $1/a.png -i $1/b.png -i $1/c.png -i $1/d.png -filter_complex "[0]scale=450:-2[a];[1]scale=450:-2[b];[2]scale=450:-2[c];[3]scale=450:-2[d];[a][b][c][d]hstack=4" -frames:v 1 $1/sheet.jpg
