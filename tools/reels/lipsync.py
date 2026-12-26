# Talking clips: python3 lipsync.py <ad> [line ids...]
# <ad>/script.json: lines with id, who, text, act; <ad>/<who>.png(.url) is the picture, <ad>/<id>.mp3 the voice.
# The model keeps the words but makes its own timing, so the voice is fitted to the mouth afterwards.
import json
import math
import os
import subprocess
import sys

TOOLS = os.path.dirname(os.path.abspath(__file__))
W = os.environ.get('REELS_DIR') or os.path.expanduser('~/Downloads/mechdost/new-reels/source/ads')
HF = [sys.executable, TOOLS + '/hf.py']
MODEL = 'alibaba/happy-wan/reference-to-video'
ad = sys.argv[1]
script = json.load(open(f'{W}/{ad}/script.json'))
jobs = []
# a line with a clip is skipped; naming its id pays for a new clip
for x in script['lines']:
    if sys.argv[2:] and x['id'] not in sys.argv[2:]:
        continue
    if not sys.argv[2:] and os.path.exists(f"{W}/{ad}/talk-{x['id']}.mp4"):
        print(x['id'], 'already made')
        continue
    mp3 = f"{W}/{ad}/{x['id']}.mp3"
    probe = ['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp3]
    voice = float(subprocess.check_output(probe))
    seconds = max(3, math.ceil(voice + 0.9))
    # Recordings under 2 s made the request fail (2026-12-26), so silence fills the voice up to the clip's length.
    full = f"{W}/{ad}/{x['id']}-full.mp3"
    pad = f'adelay=300:all=1,apad=whole_dur={seconds}'
    subprocess.check_call(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', mp3, '-af', pad, '-b:a', '192k', full])
    url = subprocess.check_output([*HF, 'upload', full], text=True).strip()
    body = {
        'prompt': f"{x['act']} The character from the image speaks only the Hindi words in the audio, once: \"{x['text']}\" "
        'The mouth moves in exact lip sync with the audio and is closed before and after. Same character, clothes, room '
        'and framing as the image. Static camera. No other sound, no music, no text.',
        'image_urls': [open(f"{W}/{ad}/{x['who']}.png.url").read()],
        'audio_urls': [url],
        'duration': seconds,
        'resolution': '720p',
        'aspect_ratio': '9:16',
    }
    log = open(f"{W}/{ad}/talk-{x['id']}.log", 'w')
    cmd = [*HF, 'run', f"{ad}/talk-{x['id']}", MODEL, json.dumps(body), '--max', '0.60', *(['--again'] if sys.argv[2:] else [])]
    jobs.append((x['id'], body['duration'], subprocess.Popen(cmd, stdout=log, stderr=log)))
for i, length, job in jobs:
    print(i, f'{length} s', 'done' if job.wait() == 0 else 'FAILED')
