import json,os,re,time,gzip,hashlib,urllib.request,urllib.error
import numpy as np
REPO=os.environ.get('GITHUB_REPOSITORY','');OUT='out';T0=time.time()
def http(url,body=None,hdr={},tries=5):
    for i in range(tries):
        try:
            r=urllib.request.Request(url,data=json.dumps(body).encode() if body else None,headers={'User-Agent':'anime-shelf','Content-Type':'application/json',**hdr})
            return urllib.request.urlopen(r,timeout=120).read()
        except urllib.error.HTTPError as e:
            if e.code==404:return None
            print('HTTP',e.code,url[:60]);time.sleep(int(e.headers.get('Retry-After') or 0) or 15*(i+1))
        except Exception as e:print('net',e);time.sleep(10*(i+1))
def old(name):return http(f'https://raw.githubusercontent.com/{REPO}/moment-index/{name}',tries=2) if REPO else None
def load(name,d):
    b=old(name);return json.loads(gzip.decompress(b)) if b else d
db=json.loads(http('https://github.com/cedya77/anime-offline-database/releases/latest/download/anime-offline-database-minified.json'))['data']
def sid(e,pat):
    for s in e['sources']:
        m=re.search(pat,s)
        if m:return int(m.group(1))
kitsu={}
for e in db:
    a=sid(e,r'anilist\.co/anime/(\d+)')
    if a:kitsu[a]=sid(e,r'kitsu\.(?:app|io)/anime/(\d+)')
ids=sorted(kitsu);print('AniList ids',len(ids))
Q='query($i:[Int]){Page(perPage:50){media(id_in:$i,type:ANIME){id popularity status title{romaji english} synonyms description(asHtml:false) tags{name rank} characters(sort:ROLE,perPage:15){nodes{name{full}}} relations{edges{relationType node{id type}}}}}}'
shows=load('shows.json.gz',{})
fresh=set()
for n in range(0,len(ids),50):
    if time.time()-T0>3600:break
    part=ids[n:n+50]
    b=http('https://graphql.anilist.co',{'query':Q,'variables':{'i':part}})
    if b:
        for m in json.loads(b)['data']['Page']['media']:shows[str(m['id'])]=m
    time.sleep(2.1)
assert len(shows)>min(1000,len(ids)//2),'AniList fetch failed, keeping the old index'
order=sorted(shows.values(),key=lambda m:-(m['popularity'] or 0))
# franchise groups from AniList relations
par={}
def find(x):
    while par.setdefault(x,x)!=x:par[x]=par[par[x]];x=par[x]
    return x
for m in order:
    for r in m['relations']['edges']:
        if r['relationType'] in ('PREQUEL','SEQUEL','PARENT','SIDE_STORY','SPIN_OFF','ALTERNATIVE','SUMMARY') and r['node']['type']=='ANIME' and str(r['node']['id']) in shows:
            par[find(r['node']['id'])]=find(m['id'])
names=[];frid={}
for m in order:
    g=find(m['id'])
    if g not in frid:frid[g]=len(names);names.append([m['title']['romaji'],m['title']['english'] or ''])
# episode synopses from Kitsu, a slice per run
eps=load('eps.json.gz',{});E0=time.time()
for m in sorted(order,key=lambda m:(str(m['id']) in eps and m['status']!='RELEASING',eps.get(str(m['id']),{}).get('t',0))):
    if time.time()-E0>2700:break
    k=kitsu.get(m['id']);i=str(m['id'])
    if not k or (i in eps and time.time()-eps[i]['t']<(6 if m['status']=='RELEASING' else 90)*86400):continue
    url=f'https://kitsu.io/api/edge/episodes?filter%5BmediaId%5D={k}&filter%5BmediaType%5D=Anime&page%5Blimit%5D=20&sort=number';L=[];ok=True
    while url and len(L)<1200:
        b=http(url,hdr={'Accept':'application/vnd.api+json'},tries=3)
        if not b:ok=False;break
        j=json.loads(b)
        for x in j['data']:
            a=x['attributes'];s=(a.get('synopsis') or a.get('description') or '').strip()
            if len(s)>40:L.append([a.get('number') or 0,a.get('canonicalTitle') or '',s[:600]])
        url=j.get('links',{}).get('next');time.sleep(0.4)
    if ok:eps[i]={'t':int(time.time()),'e':L}
clean=lambda s:re.sub(r'<[^>]+>|\s+',' ',s or '').strip()
docs=[]
for m in order:
    t=m['title']['romaji'];f=frid[find(m['id'])]
    head=f"{t} / {m['title']['english'] or ''} / {', '.join(m['synonyms'][:4])}."
    docs.append((f,f"{head} Characters: {', '.join(c['name']['full'] or '' for c in m['characters']['nodes'])}. Tags: {', '.join(x['name'] for x in m['tags'] if x['rank']>=60)}. {clean(m['description'])[:700]}"))
for m in order:
    for n,title,s in eps.get(str(m['id']),{}).get('e',[]):
        docs.append((frid[find(m['id'])],f"{m['title']['romaji']} episode {n}: {title}. {clean(s)}"))
# vectors: reuse by text hash, embed the rest until the time limit
have={}
h_old,v_old=old('hash.json'),old('vec.bin')
if h_old and v_old:
    a=np.frombuffer(v_old,np.uint8).reshape(-1,128)
    have={h:a[i] for i,h in enumerate(json.loads(h_old))}
H=[hashlib.sha1(d[1].encode()).hexdigest()[:16] for d in docs]
todo=[i for i,h in enumerate(H) if h not in have];print('docs',len(docs),'to embed',len(todo))
if todo:
    from sentence_transformers import SentenceTransformer
    model=SentenceTransformer('BAAI/bge-m3');model.max_seq_length=256
    for n in range(0,len(todo),64):
        if time.time()-T0>4.7*3600:break
        part=todo[n:n+64]
        v=model.encode([docs[i][1] for i in part],batch_size=16,normalize_embeddings=True)
        for i,b in zip(part,np.packbits(v>0,axis=1)):have[H[i]]=b
        if n%1280==0:print('embedded',n,flush=True)
keep=[i for i,h in enumerate(H) if h in have]
os.makedirs(OUT+'/docs',exist_ok=True)
np.stack([have[H[i]] for i in keep]).tofile(OUT+'/vec.bin')
shard=[{} for _ in range(256)]
for row,i in enumerate(keep):shard[docs[i][0]%256][row]=docs[i][1][:600]
for n,s in enumerate(shard):json.dump(s,open(f'{OUT}/docs/{n}.json','w'),ensure_ascii=False)
json.dump([H[i] for i in keep],open(OUT+'/hash.json','w'))
json.dump({'v':int(time.time()),'n':len(keep),'names':names,'fr':[docs[i][0] for i in keep]},open(OUT+'/meta.json','w'),ensure_ascii=False)
for name,obj in (('shows.json.gz',shows),('eps.json.gz',eps)):
    gzip.open(f'{OUT}/{name}','wt').write(json.dumps(obj,ensure_ascii=False))
print('rows',len(keep),'franchises',len(names),'pending',len(docs)-len(keep))
