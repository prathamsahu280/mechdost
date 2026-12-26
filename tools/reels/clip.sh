# bash clip.sh <folder> <a|b|d> "<movement>"   (5 s, full HD, about $0.26)
TOOLS="$(cd "$(dirname "$0")" && pwd)"; W="${REELS_DIR:-$HOME/Downloads/mechdost/new-reels/source/ads}"; cd "$W" || exit 1
python3 "$TOOLS/hf.py" run $1/$2-clip kling-video/v2.5-turbo/pro/image-to-video "$(python3 -c 'import json,sys;print(json.dumps({"prompt":sys.argv[2]+" Realistic motion, stable face and hands, nothing else changes.","image_url":open(sys.argv[1]).read(),"duration":5}))' $1/$2.png.url "$3")" --max 0.30 > $1/$2.log 2>&1
