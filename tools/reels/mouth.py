# When the character speaks in each talking clip: python3 mouth.py <ad>
# Prints the clip's own speech start and end next to the voice file's, to set `at` and `tempo` in config.js.
import json
import os
import subprocess
import sys

import numpy as np

W = os.environ.get('REELS_DIR') or os.path.expanduser('~/Downloads/mechdost/new-reels/source/ads')


def speech(path):
    cmd = ['ffmpeg', '-nostdin', '-v', 'error', '-i', path, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-']
    x = np.frombuffer(subprocess.run(cmd, capture_output=True).stdout, np.float32)
    level = np.sqrt(np.convolve(x**2, np.ones(480) / 480, 'same'))
    loud = np.where(level > 0.12 * level.max())[0] / 16000
    return round(float(loud[0]), 2), round(float(loud[-1]), 2), round(len(x) / 16000, 2)


for line in json.load(open(f'{W}/{sys.argv[1]}/script.json'))['lines']:
    base = f"{W}/{sys.argv[1]}/"
    if not os.path.exists(base + f"talk-{line['id']}.mp4"):
        print(line['id'], 'no clip yet')
        continue
    clip, voice = speech(base + f"talk-{line['id']}.mp4"), speech(base + f"{line['id']}.mp3")
    tempo = (voice[1] - voice[0]) / (clip[1] - clip[0])
    print(line['id'], 'clip speaks', clip, 'voice speaks', voice, 'tempo to fit', round(tempo, 2))
