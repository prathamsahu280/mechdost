# Sarvam voices. python3 tts.py check | say <out.mp3> <speaker> <pace> "<text>" | all <ad>
# The key is read from .env.reels (ignored by git), sent only to api.sarvam.ai and never printed.
import base64,json,os,sys,urllib.request,urllib.error
TOOLS=os.path.dirname(os.path.abspath(__file__));HERE=os.environ.get('REELS_DIR') or os.path.expanduser('~/Downloads/mechdost/new-reels/source/ads')
def key():
    d=dict(l.strip().split('=',1) for l in open(TOOLS+'/.env.reels') if '=' in l)
    k=d.get('SARVAM_API_KEY','').strip().strip('"\'')
    if not k: sys.exit('no key saved yet')
    return k
def say(out,speaker,pace,text):
    b={'text':text,'language_code':'hi-IN','model':'bulbul:v3','speaker':speaker,'pace':pace,'temperature':0.8,'speech_sample_rate':44100,'output_audio_codec':'mp3'}
    r=urllib.request.Request('https://api.sarvam.ai/text-to-speech',data=json.dumps(b).encode(),headers={'api-subscription-key':key(),'Content-Type':'application/json'})
    try: j=json.loads(urllib.request.urlopen(r,timeout=60).read())
    except urllib.error.HTTPError as e: sys.exit(f'HTTP {e.code}: '+e.read().decode()[:400])
    open(out,'wb').write(base64.b64decode(j['audios'][0]));print('saved',out,len(text),'characters')
if sys.argv[1]=='check': print('key saved' if key() else '')
elif sys.argv[1]=='say': say(sys.argv[2],sys.argv[3],float(sys.argv[4]),sys.argv[5])
else:
    L=json.load(open(f'{HERE}/{sys.argv[2]}/script.json'))
    for x in L['lines']:
        if os.path.exists(f"{HERE}/{sys.argv[2]}/{x['id']}.mp3"): print(x['id'],'already made (delete the file for a new one)');continue
        say(f"{HERE}/{sys.argv[2]}/{x['id']}.mp3",L['voices'][x['who']],x.get('pace',1.0),x['text'])
