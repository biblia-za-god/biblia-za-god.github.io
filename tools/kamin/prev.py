import OpenEXR,numpy as np,sys
from PIL import Image
def load(p):
    with OpenEXR.File(p) as f:
        c=f.channels();q=c.get('RGBA') or c.get('RGB')
        return np.asarray(q.pixels,'f4') if q else np.stack([c[a].pixels for a in 'RGB'],-1)
if __name__=='__main__':
    ims=[np.clip(load(p)[...,:3],0,1)**.4545 for p in sys.argv[2:]];w=int(np.ceil(len(ims)**.5));h,W=ims[0].shape[:2]
    g=np.zeros((h*int(np.ceil(len(ims)/w)),W*w,3))
    for i,m in enumerate(ims):g[i//w*h:i//w*h+h,i%w*W:i%w*W+W]=m
    Image.fromarray((g*255).astype('u1')).save(sys.argv[1])
