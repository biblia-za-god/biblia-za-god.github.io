# EXR layers -> 8-bit sqrt-encoded JPEG 4:4:4 for the page
import sys,os,json,numpy as np;sys.path.insert(0,os.path.dirname(__file__))
from prev import load
from PIL import Image
src,dst=sys.argv[1:3];os.makedirs(dst,exist_ok=True);meta={}
def save(n,a,q=90):Image.fromarray((np.clip(a,0,1)*255+.5).astype('u1')).save(f'{dst}/{n}.jpg',quality=q,subsampling=0,optimize=True,progressive=True)
for k in 'lp':
    if not os.path.exists(f'{src}/{k}_sky.exr'):continue
    E=lambda n:load(f'{src}/{k}_{n}.exr');sc={}
    save(k+'_m1',E('m1')[...,:3],92);save(k+'_m2',E('m2')[...,:3],92)
    g=lambda n:np.sqrt(np.clip(E(n)[...,1],0,1))
    S={i:g(f's{i}') if os.path.exists(f'{src}/{k}_s{i}.exr') else None for i in range(8)};Z=next(v for v in S.values() if v is not None)
    S={i:(v if v is not None else Z) for i,v in S.items()}
    save(k+'_sa',np.stack([S[0],S[1],S[2]],-1),86);save(k+'_sb',np.stack([S[3],S[4],S[5]],-1),86);save(k+'_sc',np.stack([S[6],S[7],g('amb')],-1),86)
    for t in('sky','sunL','sunR','fireL','fireR','lamp'):
        p=f'{src}/{k}_{t}.exr'
        a=load(p) if os.path.exists(p) else load(f'{src}/{k}_fireL.exr')
        m={'sky':.5,'sunL':1.2,'sunR':1.2,'fireL':2.5,'fireR':2.5,'lamp':3.}[t];sc[t]=m
        save(f'{k}_{t}',np.sqrt(np.clip(a[...,:3]/m,0,1)),90)
        if t=='sky':Image.fromarray((np.clip(a[...,3],0,1)*255+.5).astype('u1')).save(f'{dst}/{k}_mask.png',optimize=True)
        print(k,t,np.percentile(a[...,:3],[50,95,99.5]))
    meta[k]=json.load(open(f'{src}/{k}_geo.json'));meta[k]['scale']=sc
print(json.dumps(meta))
