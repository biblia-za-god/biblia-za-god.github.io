import sys;sys.path.insert(0,__file__.rsplit('/',1)[0])
from common import *
k=sys.argv[1];scale=float(sys.argv[2]);spp=int(sys.argv[3]);out=sys.argv[4];only=sys.argv[5].split(',') if len(sys.argv)>5 else None
rng=np.random.default_rng(7);H=13.0
w=reset();s=setup(spp,2,True)
# ---- noise
P=rng.permutation(4096);G=rng.random(4096)*2*np.pi;GX,GY=np.cos(G),np.sin(G)
def h2(i,j):return P[(P[i&4095]+j)&4095]
def noise(x,y):
    i=np.floor(x).astype('i8');j=np.floor(y).astype('i8');u=x-i;v=y-j
    a=u*u*u*(u*(u*6-15)+10);b=v*v*v*(v*(v*6-15)+10)
    def g(di,dj):q=h2(i+di,j+dj);return GX[q]*(u-di)+GY[q]*(v-dj)
    return ((g(0,0)*(1-a)+g(1,0)*a)*(1-b)+(g(0,1)*(1-a)+g(1,1)*a)*b)*1.45
def fbm(x,y,o=6,g=.5):
    r=0;a=1
    for _ in range(o):r=r+a*noise(x,y);a*=g;x,y=1.6*x+1.2*y+17.3,-1.2*x+1.6*y+9.1
    return r
def ridged(x,y,o=9):
    r=0;a=.5;pr=1.
    for _ in range(o):
        n=1-np.abs(noise(x,y));n=n*n*1.0;r=r+a*n*pr;pr=np.clip(n*1.35,0,1);a*=.52;x,y=1.6*x+1.2*y+5.3,-1.2*x+1.6*y+3.1
    return r
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def terrain(x,y):
    d=np.hypot(x,y);az=np.degrees(np.arctan2(x,y))
    wx=x+260*fbm(x/1500,y/1500,3);wy=y+260*fbm(x/1500+40,y/1500+9,3)
    # shoreline: near bank, side banks converge, far shore
    near=62+14*fbm(x/70,y/70,3)+.0035*x*x*(np.abs(x)<200)+140*(np.abs(x)>=200)
    far=3300+500*fbm(x/900,3.3+0*x,3)
    wid=560+.16*y+230*fbm(y/900,7.7+0*y,3)
    outside=np.maximum.reduce([(near-y)*1.0,(y-far),(np.abs(x+80)-wid)*1.0])   # >0 land
    mnt=ridged(wx/2700+.35,wy/2700+1.2)
    def pk(a,r,hh,sr,sa):return hh*np.exp(-((az-a)/sa)**2-((d-r)/sr)**2)
    amp=300+pk(-5,7600,860,2300,4.6)+pk(-15,8600,950,2300,6)+pk(-25,6200,900,2000,7)+pk(4,8800,900,2200,5)+pk(17,6000,900,2200,9)+pk(-40,4600,600,1800,12)+pk(38,4600,600,1800,12)
    big=amp*(mnt*1.32-.12)
    rise=sm(0,2600,outside)
    land=1.2+.22*np.clip(outside,0,60)+big*rise+np.clip(outside,0,900)*.10*(1+.8*fbm(x/300,y/300,5))
    n=near-y;bank=np.clip(n*.2,0,H-2.6)+.35*fbm(x/9,y/9,4)*sm(0,8,n)
    land=np.where((y<near)&(np.abs(x)<190),bank+.15,land)
    return np.where(outside>0,land,np.maximum(-6,outside*.12))
# polar log grid
A=np.radians(np.linspace(-62,62,2300));rr=np.concatenate([np.geomspace(3,300,420,endpoint=False),np.geomspace(300,15000,1700)])
aa,dd=np.meshgrid(A,rr);X=dd*np.sin(aa);Y=dd*np.cos(aa);Z=terrain(X,Y)
n,m=X.shape;I=np.arange(n*m).reshape(n,m);F=np.stack([I[:-1,:-1],I[:-1,1:],I[1:,1:],I[1:,:-1]],-1).reshape(-1,4)
# ---- materials: one shader per pass, driven by a value switch
MODE={}
def mat(name,build):
    mt=bpy.data.materials.new(name);mt.use_nodes=True;MODE[name]=(mt,build);return mt
def wire(mode):
    for mt,b in MODE.values():
        t=mt.node_tree;t.nodes.clear();o=t.nodes.new('ShaderNodeOutputMaterial');N=Nt(t);t.links.new(b(N,mode),o.inputs[0])
class Nt:
    def __init__(s,t):s.t=t
    def n(s,ty,inp={},**p):
        q=s.t.nodes.new('ShaderNode'+ty)
        for a,b in p.items():setattr(q,a,b)
        for a,b in inp.items():
            if hasattr(b,'is_output'):s.t.links.new(b,q.inputs[a])
            else:q.inputs[a].default_value=b
        return q
    def m(s,op,a,b=0.,c=0.):return s.n('Math',{0:a,1:b,2:c},operation=op).outputs[0]
    def rgb(s,r,g,b):return s.n('CombineColor',{0:r,1:g,2:b}).outputs[0]
    def emit(s,c):return s.n('Emission',{'Color':c}).outputs[0]
    def diff(s):return s.n('BsdfDiffuse',{'Color':(.8,.8,.8,1)}).outputs[0]
    def dist(s):
        p=s.n('NewGeometry').outputs['Position'];d=s.n('VectorMath',{0:p},operation='LENGTH').outputs['Value']
        return s.m('POWER',s.m('DIVIDE',d,12000.),.5)
    def up(s,true=False):
        g=s.n('NewGeometry');return s.n('SeparateXYZ',{0:g.outputs['Normal']}).outputs[2],g
def b_ter(N,mode):
    if mode=='m2':return N.emit(N.rgb(N.dist(),0.,0.))
    if mode=='m1':
        z,g=N.up();h=N.n('SeparateXYZ',{0:g.outputs['Position']}).outputs[2]
        nz=N.n('TexNoise',{'Vector':g.outputs['Position'],'Scale':.006,'Detail':9.}).outputs[0]
        hh=N.m('ADD',N.m('DIVIDE',h,1500.),N.m('MULTIPLY',N.m('SUBTRACT',nz,.5),.45))
        st=N.m('MULTIPLY',N.m('SUBTRACT',z,.62),1.5)     # slope
        sn=N.m('ADD',N.m('ADD',.42,N.m('MULTIPLY',hh,.62)),N.m('MINIMUM',N.m('MULTIPLY',st,.5),.12))
        a=N.n('Attribute',attribute_name='forest').outputs['Fac']
        return N.emit(N.rgb(N.m('MULTIPLY',a,.55),0.,N.n('Clamp',{0:sn}).outputs[0]))
    # fine bump, scaled
    g=N.n('NewGeometry').outputs['Position'];nz=N.n('TexNoise',{'Vector':g,'Scale':.02,'Detail':10.}).outputs[0]
    n2=N.n('TexNoise',{'Vector':g,'Scale':2.5,'Detail':6.}).outputs[0]
    b=N.n('Bump',{'Height':nz,'Distance':22.,'Strength':.55}).outputs[0];b2=N.n('Bump',{'Height':n2,'Distance':.12,'Strength':.5,'Normal':b}).outputs[0]
    return N.n('BsdfDiffuse',{'Color':(.8,.8,.8,1),'Normal':b2}).outputs[0]
def b_tree(larch):
    def f(N,mode):
        if mode=='m2':return N.emit(N.rgb(N.dist(),0.,0.))
        if mode=='m1':
            z,g=N.up();r=N.n('ObjectInfo').outputs['Random'];v=N.m('ADD',.6,N.m('MULTIPLY',r,.4))
            sn=N.m('ADD',.14,N.m('MULTIPLY',N.m('ABSOLUTE',z),.34))
            return N.emit(N.rgb(0. if larch else v,v if larch else 0.,sn))
        a=N.n('BsdfTranslucent',{'Color':(.5,.5,.5,1)}).outputs[0]
        return N.n('MixShader',{0:.3,1:N.diff(),2:a}).outputs[0]
    return f
def b_water(N,mode):
    c=(1,1,1,1)
    g=N.n('BsdfAnisotropic' if 0 else 'BsdfGlossy',{'Color':(1,1,0,1) if mode=='m2' else c,'Roughness':0.}).outputs[0]
    return N.n('AddShader',{0:g,1:N.emit((0,0,1,1))}).outputs[0] if mode=='m2' else g
mter=mat('ter',b_ter);mc=mat('con',b_tree(0));ml=mat('lar',b_tree(1));mw=mat('wat',b_water)
o=mesh('ter',np.stack([X,Y,Z],-1).reshape(-1,3),F,mter,True)
gy,gx=np.gradient(Z);dr=np.gradient(dd,axis=0);da=dd*(A[1]-A[0]);slope=np.hypot(gy/dr,gx/da)
dens=sm(-.35,.25,fbm(X/420,Y/420,5))
forest=(Z>1.5)*sm(1.05,.6,slope)*sm(760,420,Z+160*fbm(X/500+5,Y/500,4))*dens
at=o.data.attributes.new('forest','FLOAT','POINT');at.data.foreach_set('value',(forest*sm(1200,2600,dd)).ravel().astype('f4'))
mesh('wat',[(-30000,-50,0),(30000,-50,0),(30000,30000,0),(-30000,30000,0)],[(0,1,2,3)],mw)
# ---- conifers
def conifer(lv,br,tw,nd,seed,droop=.35,wid=.2,ln=.02):
    r=np.random.default_rng(seed);V=[];Fa=[]
    c=0
    def quad(p,q,wd):
        nonlocal c
        V.append(np.stack([p-wd,p+wd,q+wd*.25,q-wd*.25],1).reshape(-1,3));k=len(p);Fa.append(np.arange(c,c+4*k).reshape(-1,4));c+=4*k
    for a in (0,1.05,2.1):  # trunk
        d=np.array([math.cos(a),math.sin(a),0])*.011;quad(np.zeros((1,3)),np.array([[0,0,.97]]),d[None])
    zs=1-(np.linspace(0,1,lv)**.85)*.93
    for z in zs:
        t=1-z;L=wid*(t**.8)*(1+.0*z)
        a=r.random()*6.28+np.arange(br)*6.283/br+r.normal(0,.22,br);l=L*r.uniform(.72,1.12,br);dp=droop*r.uniform(.6,1.3,br)
        for A0,l0,d0 in zip(a,l,dp):
            u=np.linspace(.12,1,tw);dirv=np.array([math.cos(A0),math.sin(A0),0]);sd=np.array([-math.sin(A0),math.cos(A0),0])
            pt=dirv*(u*l0)[:,None]+np.array([0,0,1.])*(z-d0*l0*(u**1.0)+.35*l0*d0*u**3)[:,None]
            quad(pt[:-1],pt[1:],np.tile(np.array([0,0,1.])*.0016,(tw-1,1)))
            for sg in (-1,1):
                tl=l0*.42*(1.12-u)*r.uniform(.7,1.2,tw)
                e=pt+(sd*sg*.8+dirv*.55)*tl[:,None]-np.array([0,0,1.])*(tl*.35)[:,None]
                f=np.linspace(0,1,nd);S=pt[:,None]+(e-pt)[:,None]*f[None,:,None];S=S.reshape(-1,3)
                ax=np.repeat(e-pt,nd,0);ax/=np.linalg.norm(ax,axis=1)[:,None]+1e-9
                q=r.normal(0,1,S.shape);q-=ax*(q*ax).sum(1)[:,None];q/=np.linalg.norm(q,axis=1)[:,None]+1e-9
                q=q+ax*.8-np.array([0,0,.35]);ll=ln*r.uniform(.7,1.3,len(S))[:,None]
                wv=np.cross(q,ax);wv/=np.linalg.norm(wv,axis=1)[:,None]+1e-9
                quad(S,S+q*ll,wv*ln*.13)
    return np.concatenate(V),np.concatenate(Fa)
def proto(nm,mt,*a,**kw):v,f=conifer(*a,**kw);return mesh(nm,v,f,mt,False,False).data
hiC=[proto('hc%d'%i,mc,58,9,16,12,i,droop=.45,wid=.19+.02*i,ln=.013) for i in range(3)]
hiL=[proto('hl%d'%i,ml,42,7,13,9,10+i,droop=.12,wid=.2+.02*i,ln=.014) for i in range(2)]
loC=[proto('lc%d'%i,mc,17,7,5,3,20+i,droop=.45,wid=.17,ln=.05) for i in range(3)]
loL=[proto('ll%d'%i,ml,15,6,5,3,30+i,droop=.15,wid=.19,ln=.05) for i in range(2)]
col=s.collection
def put(me,x,y,z,h):
    t=bpy.data.objects.new('t',me);t.location=(x,y,z);t.scale=(h*rng.uniform(.85,1.15),h*rng.uniform(.85,1.15),h);t.rotation_euler=(rng.normal(0,.02),rng.normal(0,.02),rng.random()*6.28);col.objects.link(t)
def z1(x,y):return float(terrain(np.array([x*1.]),np.array([y*1.]))[0])
# framing trees near the house
for x,y,h,l in [(-19.5,30,15,0),(-24,37,18,0),(-16.5,41,9,1),(-29,33,16,1),(-31,45,20,0),(-13.8,49,5.5,0),(-21,52,10,0),(-26,56,12,1),
                (7.8,40,13,0),(10.5,46,16,1),(4.6,52,6,0),(14,43,17,0),(1.6,57,3.6,0),(-9,56,3.2,0),(18,50,15,0),(12,56,12,0),(-36,38,18,0),(24,44,18,1)]:
    put((hiL if l else hiC)[rng.integers(2)],x,y,z1(x,y)-.2,h)
# forests: sampled uniform in polar grid (screen density)
N=0
for lo,hi,cnt,hm in ((200,1200,9000,17),(1200,2600,16000,19),(2600,5200,36000,22)):
    a=np.radians(rng.uniform(-50,50,cnt*3));d=lo*(hi/lo)**rng.random(cnt*3);x=d*np.sin(a);y=d*np.cos(a);z=terrain(x,y)
    e=8.;sl=np.hypot(terrain(x+e,y)-z,terrain(x,y+e)-z)/e
    f=(z>1.3)*sm(1.1,.65,sl)*sm(760,420,z+160*fbm(x/500+5,y/500,4))*sm(-.35,.25,fbm(x/420,y/420,5))
    ok=np.nonzero(rng.random(len(x))<f)[0][:cnt]
    lar=fbm(x/260+3,y/260+8,3)+rng.normal(0,.3,len(x))>.22
    for i in ok:put((loL if lar[i] else loC)[rng.integers(2)],x[i],y[i],z[i]-.4,hm*rng.uniform(.6,1.25));N+=1
print('trees',N,flush=True)
c=cam(k,scale);c.location=(0,0,H)
# render only the window part, padded
B={'l':(.02,.655,.21,1.0),'p':(0.0,.61,.27,.86)}[k]
s.render.use_border=True;s.render.use_crop_to_border=True;s.render.border_min_x,s.render.border_max_x,s.render.border_min_y,s.render.border_max_y=B
bg=w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
wo=[n for n in w.node_tree.nodes if n.type=='OUTPUT_WORLD'] or [w.node_tree.nodes.new('ShaderNodeOutputWorld')];w.node_tree.links.new(bg.outputs[0],wo[0].inputs[0])
sun=bpy.data.lights.new('s','SUN');so=bpy.data.objects.new('s',sun);col.objects.link(so);sun.angle=R(1.2)
def do(n):return only is None or n in only
for mode in ('m1','m2'):
    if do(mode):
        so.hide_render=True;bg.inputs[0].default_value=(0,1,0,1) if mode=='m2' else (0,0,0,1);s.cycles.use_denoising=False;s.cycles.samples=max(24,spp//2);wire(mode);render(f'{out}/{k}_{mode}.exr')
s.cycles.use_denoising=True;s.cycles.samples=spp
if any(do(f's{i}') for i in range(8)) or do('amb'):wire('lit')
if do('amb'):
    so.hide_render=True;bg.inputs[0].default_value=(1,1,1,1);bg.inputs[1].default_value=1
    # sky itself must be black for camera and mirror
    t=w.node_tree;lp=t.nodes.new('ShaderNodeLightPath');mx=t.nodes.new('ShaderNodeMath');mx.operation='MAXIMUM';t.links.new(lp.outputs['Is Camera Ray'],mx.inputs[0]);t.links.new(lp.outputs['Is Glossy Ray'],mx.inputs[1])
    iv=t.nodes.new('ShaderNodeMath');iv.operation='SUBTRACT';iv.inputs[0].default_value=1;t.links.new(mx.outputs[0],iv.inputs[1]);t.links.new(iv.outputs[0],bg.inputs[1])
    render(f'{out}/{k}_amb.exr')
    for l in list(bg.inputs[1].links):t.links.remove(l)
bg.inputs[0].default_value=(0,0,0,1);so.hide_render=False;sun.energy=math.pi
s.cycles.max_bounces=2;s.cycles.diffuse_bounces=0
Fk=[0,.08,.2,.4,.6,.8,.92,1]
for i,f in enumerate(Fk):
    if not do(f's{i}'):continue
    az=-26-154*(f/.5) if f<=.5 else 3+177*((1-f)/.5);el=5+32*math.sin(math.pi*f)
    from mathutils import Vector
    d=Vector((math.sin(R(az))*math.cos(R(el)),math.cos(R(az))*math.cos(R(el)),math.sin(R(el))))
    so.rotation_euler=d.to_track_quat('Z','Y').to_euler();render(f'{out}/{k}_s{i}.exr')
