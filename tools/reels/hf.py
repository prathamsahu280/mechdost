# Higgsfield helper: checks the price before every request and refuses to pass the cap. Never prints the key.
# python3 hf.py price <model> '<json>' | run <name> <model> '<json>' [--max 1.50] [--again] | upload <file> | fetch <name> <request id>
import glob,json,os,re,sys,time,uuid,urllib.request,urllib.error,mimetypes,fcntl
# CAP: all videos together; the owner allowed 10 in total
CAP=9.9;API='https://api.higgsfield.ai';TOOLS=os.path.dirname(os.path.abspath(__file__));HERE=os.environ.get('REELS_DIR') or os.path.expanduser('~/Downloads/mechdost/new-reels/source/ads');LED=os.path.expanduser('~/Downloads/mechdost/new-reels/source/ads/spend.json') # one ledger, also with another REELS_DIR
def key():
    d=dict(l.strip().split('=',1) for l in open(TOOLS+'/.env.reels') if '=' in l)
    k,s=d.get('HF_API_KEY',''),d.get('HF_API_SECRET','');return k if ':' in k else k+':'+s
def call(m,u,b=None,h={},n=0):
    assert u.startswith(API+'/'),'the key goes to Higgsfield only'
    r=urllib.request.Request(u,method=m,data=None if b is None else json.dumps(b).encode(),headers={'Authorization':'Key '+key(),'Content-Type':'application/json','User-Agent':'curl/8.7.1',**h})
    try: return json.loads(urllib.request.urlopen(r,timeout=60).read() or b'{}')
    except urllib.error.HTTPError as e:
      if m=='GET' and e.code>=500 and n<20: time.sleep(6);return call(m,u,b,h,n+1) # only reading a status is retried, never a paid request
      sys.exit(f'HTTP {e.code} {u[len(API):]}: '+e.read().decode()[:600])
    except urllib.error.URLError:
      if m=='GET' and n<20: time.sleep(6);return call(m,u,b,h,n+1) # network drop: safe to read again
      raise
def price(m,b):
    r=call('POST',f'{API}/estimate/{m}',b)
    if 'usd' in r: return float(r['usd'])
    m2=re.findall(re.escape(b.get('resolution','?'))+r':?\s*\$(\d+\.\d+)',r['pricing_description'])
    if m2: return round(max(map(float,m2))*b['duration'],4) # dearest rate for this resolution
    rates=[float(x) for x in re.findall(r'\$(\d+\.\d+)',r['pricing_description'])]
    return round(max(rates)*b['duration'],4) # dearest rate the model lists, so never too low
def ledger(f):
    with open(LED,'a+') as fh:
        fcntl.flock(fh,fcntl.LOCK_EX);fh.seek(0);t=fh.read();L=json.loads(t) if t else [];r=f(L);fh.seek(0);fh.truncate();fh.write(json.dumps(L,indent=1));return r
def run(name,m,b,mx,again=False):
    if not again and [f for f in glob.glob(f'{HERE}/{name}.*') if f.endswith(('.png','.jpg','.webp','.mp4'))]: sys.exit(f'{name}: already made, nothing paid (--again pays for a new one)')
    book_id=str(uuid.uuid4())
    p=price(m,b)
    if p>mx: sys.exit(f'{name}: ${p} is over the ${mx} limit of this request, not sent')
    def book(L):
        s=sum(x['usd'] for x in L)
        if s+p>CAP: sys.exit(f'{name}: ${s:.2f} used + ${p} passes ${CAP}, not sent')
        L.append({'name':name,'model':m,'usd':p,'status':'sent','booking':book_id})
    ledger(book);r=call('POST',f'{API}/{m}',b,{'Idempotency-Key':book_id});rid=r['request_id'];ledger(lambda L:[x.update(id=rid) for x in L if x.get('booking')==book_id]);print(name,f'${p}',rid,flush=True)
    finish(name,rid,p,r)
def finish(name,rid,p,r):
    while r['status'] not in('completed','failed','nsfw','canceled'): time.sleep(4);r=call('GET',f'{API}/requests/{rid}/status')
    def done(L):
        for x in L:
            if x.get('id')==rid: x.update(status=r['status'],usd=p if r['status']=='completed' else 0)
    ledger(done)
    if r['status']!='completed': sys.exit(f"{name}: {r['status']} {json.dumps(r)[:400]}")
    for i,o in enumerate(r.get('images') or [r['video']]):
        u=o['url'];ext=os.path.splitext(u.split('?')[0])[1] or '.bin';f=f"{HERE}/{name}{'-'+str(i) if i else ''}{ext}"
        urllib.request.urlretrieve(u,f);print('saved',f);open(f+'.url','w').write(u)
def fetch(name,rid): # a request already paid for, whose download was cut off
    p=[x['usd'] for x in ledger(lambda L:list(L)) if x.get('id')==rid][-1]
    finish(name,rid,p,call('GET',f'{API}/requests/{rid}/status'))
def upload(f):
    r=call('POST',API+'/files/generate-upload-url',{'content_type':mimetypes.guess_type(f)[0]});q=urllib.request.Request(r['upload_url'],method='PUT',data=open(f,'rb').read(),headers=r.get('upload_headers',{}));urllib.request.urlopen(q,timeout=120);print(r['public_url'])
a=sys.argv
if a[1]=='price': print(a[2],a[3][:90],'$',price(a[2],json.loads(a[3])))
elif a[1]=='upload': upload(a[2])
elif a[1]=='fetch': fetch(a[2],a[3])
else: run(a[2],a[3],json.loads(a[4]),float(a[a.index('--max')+1]) if '--max' in a else 1.5,'--again' in a)
