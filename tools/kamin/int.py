import sys;sys.path.insert(0,__file__.rsplit('/',1)[0])
from common import *
import bmesh
from mathutils import Vector
k=sys.argv[1];scale=float(sys.argv[2]);spp=int(sys.argv[3]);out=sys.argv[4];only=sys.argv[5].split(',') if len(sys.argv)>5 else None
rng=np.random.default_rng(3);w=reset();s=setup(spp,7,True);s.cycles.transparent_max_bounces=16
WX0,WX1,CH,WY=-4.3,1.15,(3.75 if k=='l' else 5.5),5.0
# ---------- materials
class M:
    def __init__(s,name):
        s.mt=bpy.data.materials.new(name);s.mt.use_nodes=True;s.t=s.mt.node_tree;s.t.nodes.clear();s.o=s.t.nodes.new('ShaderNodeOutputMaterial')
    def n(s,ty,inp={},**p):
        q=s.t.nodes.new('ShaderNode'+ty)
        for a,b in p.items():setattr(q,a,b)
        for a,b in inp.items():
            if hasattr(b,'is_output'):s.t.links.new(b,q.inputs[a])
            else:q.inputs[a].default_value=b
        return q
    def m(s,op,a,b=0.,c=0.):return s.n('Math',{0:a,1:b,2:c},operation=op).outputs[0]
    def pos(s,sc=(1,1,1),obj=True):
        c=s.n('TexCoord').outputs['Object'] if obj else s.n('NewGeometry').outputs['Position'];return s.n('Mapping',{'Vector':c,'Scale':sc}).outputs[0]
    def noise(s,v,sc,d=4.,r=.5):return s.n('TexNoise',{'Vector':v,'Scale':sc,'Detail':d,'Roughness':r}).outputs[0]
    def ramp(s,f,cs):
        q=s.n('ValToRGB',{0:f});e=q.color_ramp.elements
        while len(e)<len(cs):e.new(.5)
        for i,(p,c) in enumerate(cs):e[i].position=p;e[i].color=(*c,1)
        return q.outputs[0]
    def mix(s,a,b,f,op='MIX'):
        q=s.n('Mix',data_type='RGBA',blend_type=op)
        for i,v in((0,f),(6,a),(7,b)):
            if hasattr(v,'is_output'):s.t.links.new(v,q.inputs[i])
            else:q.inputs[i].default_value=v if i==0 else (*v,1)
        return q.outputs[2]
    def bump(s,h,d,st=1.):return s.n('Bump',{'Height':h,'Distance':d,'Strength':st}).outputs[0]
    def out(s,sh):s.t.links.new(sh,s.o.inputs[0]);return s.mt
    def pr(s,col,rough=.6,nor=None,**kw):
        i={'Base Color':(*col,1) if isinstance(col,tuple) else col,'Roughness':rough}
        if nor:i['Normal']=nor
        i.update({a.replace('_',' '):b for a,b in kw.items()});return s.n('BsdfPrincipled',i).outputs[0]
def wood(nm,c1,c2,c3,rough=.45,ax=1,sc=1.,rnd=True):
    q=M(nm);S=[14,14,14];S[ax]=.9;v=q.pos(tuple(a*sc for a in S))
    if rnd:
        r=q.n('ObjectInfo').outputs['Random'];v=q.n('VectorMath',{0:v,1:q.n('CombineXYZ',{0:q.m('MULTIPLY',r,91.),1:q.m('MULTIPLY',r,37.),2:q.m('MULTIPLY',r,53.)}).outputs[0]},operation='ADD').outputs[0]
    a=q.noise(v,1.,8.,.62);b=q.noise(v,6.,3.)
    col=q.ramp(a,[(.28,c1),(.5,c2),(.72,c3)])
    if rnd:col=q.mix(col,q.ramp(q.n('ObjectInfo').outputs['Random'],[(0,(.72,.7,.68)),(1,(1.12,1.08,1.05))]),1.,'MULTIPLY')
    return q.out(q.pr(col,rough,q.bump(q.m('ADD',a,q.m('MULTIPLY',b,.3)),.004,.5)))
def fabric(nm,c,sc=420.,weave=.0012,sheen=.25,var=.12):
    q=M(nm);v=q.pos();a=q.n('TexWave',{'Vector':v,'Scale':sc/6.28,'Distortion':1.5,'Detail':1.},bands_direction='X').outputs['Fac'];b=q.n('TexWave',{'Vector':v,'Scale':sc/6.28,'Distortion':1.5,'Detail':1.},bands_direction='Z').outputs['Fac']
    n=q.noise(v,7.,5.);cl=q.mix(tuple(x*(1-var) for x in c),tuple(min(1,x*(1+var)) for x in c),n)
    h=q.m('ADD',q.m('ADD',a,b),q.m('MULTIPLY',q.noise(v,160.,2.),1.5))
    return q.out(q.pr(cl,.92,q.bump(h,weave,.7),Sheen_Weight=sheen,Sheen_Roughness=.5))
def stone(nm,cs,rough=.8,sc=5.,b=.012):
    q=M(nm);r=q.n('ObjectInfo').outputs['Random'];v=q.pos((1,1,1),False);a=q.noise(v,sc,9.,.6);f=q.noise(v,sc*7,6.,.6)
    col=q.mix(q.ramp(r,cs),q.ramp(a,[(.3,(.55,.52,.5)),(.7,(1.15,1.12,1.08))]),.85,'MULTIPLY')
    return q.out(q.pr(col,rough,q.bump(q.m('ADD',a,q.m('MULTIPLY',f,.35)),b,.9)))
def plain(nm,c,rough=.6,bump=0,**kw):
    q=M(nm);nor=q.bump(q.noise(q.pos(),18.,8.,.6),bump,.6) if bump else None;return q.out(q.pr(c,rough,nor,**kw))
oakF=wood('oakF',(.19,.105,.05),(.33,.2,.105),(.45,.30,.17),.38,1)
oakC=wood('oakC',(.17,.09,.04),(.29,.17,.085),(.38,.24,.13),.6,1)
beam=wood('beam',(.06,.03,.014),(.13,.07,.034),(.2,.115,.06),.65,1)
beamX=wood('beamX',(.055,.028,.013),(.12,.065,.03),(.19,.11,.056),.6,0)
walnut=wood('walnut',(.05,.024,.011),(.115,.06,.028),(.18,.1,.05),.35,0)
sofaM=fabric('sofa',(.60,.50,.39));chairM=fabric('chair',(.30,.175,.095),300.,.0015,.35,.18)
pilA=fabric('pilA',(.36,.2,.105));pilB=fabric('pilB',(.72,.64,.53));pilC=fabric('pilC',(.17,.095,.055))
throwM=fabric('throw',(.42,.27,.16),150.,.004)
rugM=plain('rug',(.70,.62,.51),.95,0,Sheen_Weight=.3)
stoneM=stone('stone',[(0,(.30,.225,.16)),(.35,(.44,.35,.26)),(.7,(.55,.46,.36)),(1,(.36,.30,.24))])
hearth=stone('hearth',[(0,(.50,.42,.33)),(1,(.52,.44,.35))],.5,3.,.003)
mortar=plain('mortar',(.12,.095,.07),.95,.01);wall=plain('wall',(.66,.57,.46),.9,.004);dark=plain('dark',(.03,.024,.02),.95,.02)
frame=plain('frame',(.045,.032,.024),.4,Metallic=.6);iron=plain('iron',(.02,.018,.016),.55,.002,Metallic=.7)
brass=plain('brass',(.55,.36,.16),.28,Metallic=1.);ceramic=plain('cer',(.68,.6,.5),.35,.001);ceramD=plain('cerD',(.14,.08,.05),.45,.002)
wax=plain('wax',(.85,.76,.62),.45,Subsurface_Weight=.4,Subsurface_Scale=.02);paper=plain('paper',(.8,.74,.62),.8)
q=M('curt');n=q.noise(q.pos((60,60,3)),1.,4.);c=q.ramp(n,[(.3,(.62,.54,.44)),(.7,(.76,.68,.57))]);
curt=q.out(q.n('MixShader',{0:.38,1:q.pr(c,.9),2:q.n('BsdfTranslucent',{'Color':c}).outputs[0]}).outputs[0])
q=M('bark');v=q.pos((9,9,2));n=q.noise(v,2.,9.,.65);bark=q.out(q.pr(q.ramp(n,[(.3,(.05,.03,.018)),(.6,(.17,.11,.07)),(.8,(.3,.22,.15))]),.95,q.bump(n,.03,1.)))
q=M('cut');v=q.pos();n=q.n('TexWave',{'Vector':v,'Scale':16.,'Distortion':3.,'Detail':3.},wave_type='RINGS',rings_direction='Z').outputs['Fac'];cut=q.out(q.pr(q.ramp(n,[(.1,(.42,.27,.14)),(.9,(.62,.44,.26))]),.8))
q=M('char');n=q.noise(q.pos((10,10,4)),2.,9.,.7);z=q.n('SeparateXYZ',{0:q.n('NewGeometry').outputs['Normal']}).outputs[2]
crack=q.m('GREATER_THAN',q.m('MULTIPLY',q.n('TexVoronoi',{'Vector':q.pos((16,16,7)),'Scale':1.6},feature='DISTANCE_TO_EDGE').outputs[0],1.),.035)
eg=q.m('MULTIPLY',q.m('SUBTRACT',1.,crack),q.m('MAXIMUM',q.m('SUBTRACT',.75,z),0.));CHAR_E=q.m('MULTIPLY',eg,0.);CHAR_N=CHAR_E.node
char=q.out(q.n('AddShader',{0:q.pr(q.ramp(n,[(.3,(.018,.013,.01)),(.7,(.085,.06,.045))]),.95,q.bump(n,.03,1.)),1:q.n('Emission',{'Color':(1,.75,.5,1),'Strength':CHAR_E}).outputs[0]}).outputs[0])
q=M('glass');lp=q.n('LightPath').outputs['Is Camera Ray'];fr=q.n('Fresnel',{'IOR':1.5}).outputs[0]
glass=q.out(q.n('MixShader',{0:q.m('MULTIPLY',lp,q.m('MULTIPLY',fr,1.0)),1:q.n('BsdfTransparent').outputs[0],2:q.n('BsdfGlossy',{'Color':(1,1,1,1),'Roughness':0.}).outputs[0]}).outputs[0])
q=M('shade');LS=q.n('Emission',{'Color':(1,.86,.7,1),'Strength':0.});shade=q.out(q.n('AddShader',{0:q.n('MixShader',{0:.5,1:q.pr((.74,.63,.48),.9,q.bump(q.noise(q.pos((200,200,8)),1.),.002)),2:q.n('BsdfTranslucent',{'Color':(.74,.63,.48,1)}).outputs[0]}).outputs[0],1:LS.outputs[0]}).outputs[0])
q=M('flame');LF=q.n('Emission',{'Color':(1,.9,.75,1),'Strength':0.});flame=q.out(LF.outputs[0])
# ---------- geometry helpers
def box(c,d,mt,bev=.006,rot=(0,0,0),seg=2,nm='b'):
    m=bpy.data.meshes.new(nm);b=bmesh.new();bmesh.ops.create_cube(b,size=1);bmesh.ops.scale(b,vec=d,verts=b.verts)
    if bev:bmesh.ops.bevel(b,geom=b.edges[:],offset=min(bev,min(d)*.45),segments=seg,affect='EDGES',profile=.5)
    b.to_mesh(m);b.free();m.materials.append(mt);o=bpy.data.objects.new(nm,m);o.location=c;o.rotation_euler=rot;s.collection.objects.link(o)
    if bev:m.polygons.foreach_set('use_smooth',[True]*len(m.polygons));mod=o.modifiers.new('n','WEIGHTED_NORMAL')
    return o
def lathe(prof,c,mt,n=48):
    p=np.array(prof);a=np.linspace(0,2*np.pi,n,endpoint=False);V=np.stack([p[:,0,None]*np.cos(a),p[:,0,None]*np.sin(a),np.repeat(p[:,1,None],n,1)],-1).reshape(-1,3)
    F=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(len(p)-1) for j in range(n)];o=mesh('l',V,F,mt,True);o.location=c;return o
def cyl(a,b,r,mt,n=20,cap=None,rough=0,seed=0):
    a,b=Vector(a),Vector(b);L=(b-a).length;m=bpy.data.meshes.new('c');bm=bmesh.new();r_=np.random.default_rng(seed);nz=10 if rough else 1;ph=r_.random(6)*6.28
    rings=[]
    for i in range(nz+1):
        z=L*i/nz;ring=[]
        for j in range(n):
            t=2*math.pi*j/n;rr=r*(1+rough*(math.sin(2*t+ph[0]+z*3)*.5+math.sin(3*t+ph[1]-z*5)*.4+math.sin(7*t+ph[2]+z*9)*.2));ring.append(bm.verts.new((rr*math.cos(t),rr*math.sin(t),z)))
        rings.append(ring)
    for i in range(nz):
        for j in range(n):f=bm.faces.new((rings[i][j],rings[i][(j+1)%n],rings[i+1][(j+1)%n],rings[i+1][j]));f.smooth=True
    for ring,rv in((rings[0],1),(rings[-1],0)):f=bm.faces.new(ring[::-1] if rv else ring);f.material_index=1 if cap else 0
    bm.to_mesh(m);bm.free();m.materials.append(mt)
    if cap:m.materials.append(cap)
    o=bpy.data.objects.new('c',m);o.location=a;o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler();s.collection.objects.link(o);return o
def cushion(c,d,mt,rot=(0,0,0),puff=.55,seed=0,n=40,p=5.):
    """pillow: rounded-square plan, inflated, wrinkled"""
    r=np.random.default_rng(seed);u=np.linspace(-1,1,n);U,V=np.meshgrid(u,u);e=(1-np.abs(U)**p)*(1-np.abs(V)**p);e=np.clip(e,0,1)**puff
    ph=r.random(8)*6.28;wr=.03*np.sin(5*U+3*V+ph[0]+2*np.sin(2*V+ph[1]))+.02*np.sin(9*V-4*U+ph[2])+.045*np.exp(-((U-.8*V)/.25)**2)*np.sin(11*(U+V)+ph[3])*np.hypot(U,V)
    pin=1-.05*(1-np.abs(U)**2)*np.abs(V)**4;pi2=1-.05*(1-np.abs(V)**2)*np.abs(U)**4
    top=np.stack([U*pi2*d[0]/2,V*pin*d[1]/2,(e*(1+wr))*d[2]/2],-1).reshape(-1,3);bot=np.stack([U*pi2*d[0]/2,V*pin*d[1]/2,-(e*(1-wr))*d[2]/2],-1).reshape(-1,3)
    I=np.arange(n*n).reshape(n,n);F=np.stack([I[:-1,:-1],I[:-1,1:],I[1:,1:],I[1:,:-1]],-1).reshape(-1,4)
    o=mesh('p',np.concatenate([top,bot]),np.concatenate([F,F[:,::-1]+n*n]),mt,True)
    b=bmesh.new();b.from_mesh(o.data);bmesh.ops.remove_doubles(b,verts=b.verts,dist=1e-4);b.to_mesh(o.data);b.free()
    o.location=c;o.rotation_euler=rot;o.modifiers.new('s','SUBSURF').render_levels=1;return o
def sheet(P,mt,th=.004):
    n,m=P.shape[:2];I=np.arange(n*m).reshape(n,m);o=mesh('s',P.reshape(-1,3),np.stack([I[:-1,:-1],I[:-1,1:],I[1:,1:],I[1:,:-1]],-1).reshape(-1,4),mt,True)
    if th:o.modifiers.new('t','SOLIDIFY').thickness=th
    return o
# ---------- shell
y=-5.5;x=-4.6
pw=.19
for i in range(int(9.4/pw)):
    X=-4.5+pw*(i+.5);y=-5.6-rng.random()*2
    while y<WY+.1:
        L=rng.uniform(1.5,2.6);e=min(y+L,WY+.1);box((X,(y+e)/2,-.01),(pw-.003,e-y-.003,.02),oakF,.0025,seg=1);y=e
box((0,0,-.05),(10,12,.04),dark,0)
cw=.16
for i in range(int(9.4/cw)):box((-4.6+cw*(i+.5),-.2,CH+.02),(cw-.008,10.8,.03),oakC,.004,seg=1)
box((0,0,CH+.08),(10,12,.06),dark,0)
for yy in(-3.2,-.9,1.4,3.7):box((0,yy,CH-.11),(9.4,.2,.24),beamX,.012)
box((-4.55,0,CH/2),(.2,12,CH+.2),wall,0);box((4.55,0,CH/2),(.2,12,CH+.2),wall,0);box((0,-5.6,CH/2),(10,.2,CH+.2),wall,0)
box((WX0+.0,WY+.05,CH/2),(.5,.24,CH),wall,.01)
box((3.0,WY+.2,CH/2),(4,.2,CH+.2),wall,0)
# window
def fr(x0,x1,z0,z1,t=.09,mt=frame):box(((x0+x1)/2,WY+.05,(z0+z1)/2),(x1-x0,t,z1-z0),mt,.004)
W0=WX0+.24;fr(W0,WX1+.2,0,.07);fr(W0,WX1+.2,CH-.10,CH);fr(W0,W0+.06,0,CH)
for xm in(-2.25,-.45):fr(xm-.028,xm+.028,.05,CH-.05)
fr(WX1-.03,WX1+.06,0,CH)
g=mesh('g',[(W0,WY+.05,.03),(WX1+.1,WY+.05,.03),(WX1+.1,WY+.05,CH-.05),(W0,WY+.05,CH-.05)],[(0,1,2,3)],glass)
# curtains
def curtain(x0,x1,folds,seed):
    r=np.random.default_rng(seed);u=np.linspace(0,1,folds*22);z=np.linspace(.015,CH-.14,40);U,Z=np.meshgrid(u,z);t=Z/CH;ph=r.random(5)*6.28
    fl=U*folds*6.283+.5*np.sin(U*9+ph[0])+.25*np.sin(Z*1.3+ph[1]+U*5)
    amp=.055*(1.1-.25*t)*(1+.35*np.sin(U*17+ph[2]))
    sheet(np.stack([x0+(x1-x0)*(U+.012*np.sin(Z*1.1+ph[3])*(1-t))+.018*np.sin(2*fl),WY-.18+amp*np.sin(fl),Z],-1),curt,.002)
curtain(-4.2,-3.35,8,1);curtain(.72,1.12,4,2)
cyl((-4.3,WY-.18,CH-.12),(1.15,WY-.18,CH-.12),.014,iron)
# ---------- chimney of stacked stone
CX0,CX1,CY=1.15,4.45,4.15;FX0,FX1,FZ0,FZ1=1.55,2.95,.36,1.22;NX0,NX1,NZ0,NZ1=3.4,4.05,.36,2.05
box(((CX0+FX0)/2+.01,(CY+WY)/2+.12,CH/2),(FX0-CX0-.02,WY-CY,CH),mortar,0);box(((FX1+NX0)/2,(CY+WY)/2+.12,CH/2),(NX0-FX1,WY-CY,CH),mortar,0)
box(((NX1+CX1)/2,(CY+WY)/2+.12,CH/2),(CX1-NX1,WY-CY,CH),mortar,0);box(((FX0+FX1)/2,(CY+WY)/2+.12,(CH+FZ1)/2+.02),(FX1-FX0+.02,WY-CY,CH-FZ1-.02),mortar,0)
box(((NX0+NX1)/2,(CY+WY)/2+.12,(CH+NZ1)/2),(NX1-NX0+.02,WY-CY,CH-NZ1),mortar,0)
z=.0
def rows():
    z=0.
    cuts=[FZ0,FZ1+.02,NZ1,CH]
    for c in cuts:
        while z<c-1e-3:
            h=rng.choice([.06,.075,.09,.11,.13]);h=h if c-z-h>.05 else c-z;yield z,h;z+=h
for z,h in rows():
    zc=z+h/2
    spans=[[CX0-.03,CX1]]
    if FZ0<=zc<FZ1+.02:spans=[[CX0-.03,FX0],[FX1,CX1]]
    if NZ0<=zc<NZ1:
        a=spans.pop();spans+= [[a[0],NX0],[NX1,a[1]]]
    for a,b in spans:
        x=a
        while x<b-1e-3:
            L=rng.uniform(.16,.55);L=L if b-x-L>.12 else b-x;d=rng.uniform(.10,.155)
            box((x+L/2,CY+.12-d/2+.02,zc),(L-.007,d+.05,h-.007),stoneM,.009,(rng.normal(0,.006),rng.normal(0,.004),rng.normal(0,.012)),seg=2);x+=L
    # window-side return
    y=CY
    while y<WY-.05:
        L=min(rng.uniform(.18,.4),WY-y);box((CX0-.0,y+L/2,zc),(.06+rng.uniform(0,.03),L-.007,h-.007),stoneM,.008,seg=1);y+=L
# firebox
q=M('fbrick');bt=q.n('TexBrick',{'Vector':q.n('Mapping',{'Vector':q.n('NewGeometry').outputs['Position'],'Rotation':(R(90),0,0)}).outputs[0],'Color1':(.13,.085,.06,1),'Color2':(.08,.055,.042,1),'Mortar':(.02,.016,.014,1),'Scale':3.2,'Mortar Size':.018});fb=q.out(q.pr(bt.outputs[0],.95,q.bump(q.m('ADD',q.m('MULTIPLY',bt.outputs[1],-1.),q.noise(q.pos(),20.,5.)),.012)))
FY=CY+.62;box(((FX0+FX1)/2,FY+.04,.8),(1.5,.06,1.2),fb,0);box((FX0-.0,CY+.42,.8),(.04,.5,1.1),fb,0,(0,0,-.12));box((FX1+.0,CY+.42,.8),(.04,.5,1.1),fb,0,(0,0,.12));box(((FX0+FX1)/2,CY+.42,FZ1+.12),(1.6,.6,.1),dark,0)
for a in((FX0+.02,FX0-.0),(FX1-.02,FX1)):box((a[0],CY+.03,(FZ0+FZ1)/2),(.03,.05,FZ1-FZ0),iron,.003)
box(((FX0+FX1)/2,CY+.03,FZ1+.0),(FX1-FX0+.02,.05,.045),iron,.003)
# raised hearth running below the window
box((2.8,CY-.16,.31),(3.4,.62,.09),hearth,.012);box((2.8,CY-.1,.13),(3.3,.46,.27),stoneM,.01)
box(((FX0+FX1)/2,CY+.3,.33),(1.5,.7,.06),dark,0)
# mantel
box((2.55,CY-.06,1.58),(3.1,.34,.17),beamX,.02)
# grate + logs
FCX=(FX0+FX1)/2;fy=CY+.33
for i in range(7):cyl((FCX-.36+i*.12,fy-.16,.43),(FCX-.36+i*.12,fy+.18,.43),.009,iron,8)
for yy in(-.14,.16):cyl((FCX-.42,fy+yy,.42),(FCX+.42,fy+yy,.42),.011,iron,8)
for x in(-.4,.4):
    for yy in(-.14,.16):cyl((FCX+x,fy+yy,.36),(FCX+x,fy+yy,.43),.011,iron,8)
for i,(a,b,r) in enumerate([((-.44,-.08,.505),(.42,-.11,.50),.066),((-.40,.10,.51),(.45,.07,.505),.07),((-.36,-.05,.63),(.30,.09,.635),.058),((.38,-.10,.625),(-.08,.12,.64),.05),((-.2,-.0,.735),(.26,.02,.70),.045)]):cyl((FCX+a[0],fy+a[1],a[2]),(FCX+b[0],fy+b[1],b[2]),r,char,24,char,.08,i)
for i in range(60):
    x,yy=rng.normal(0,.22),rng.uniform(-.14,.2);r=rng.uniform(.012,.03);box((FCX+x,fy+yy,.375),(r*2,r*1.6,r*1.3),char,.004,tuple(rng.random(3)*3))
# niche logs
box(((NX0+NX1)/2,CY+.55,1.2),(.8,.04,1.9),dark,0);box(((NX0+NX1)/2,CY+.3,.35),(.7,.6,.03),iron,0)
pl=[];
for it in range(6000):
    r=rng.uniform(.035,.075);x=rng.uniform(NX0+r+.005,NX1-r-.005);z=rng.uniform(NZ0+r+.01,1.86)
    if all((x-a)**2+(z-b)**2>(r+c+.002)**2 for a,b,c in pl):pl.append((x,z,r))
for i,(x,z,r) in enumerate(pl):yy=CY+rng.uniform(.01,.09);cyl((x,yy+.42,z),(x,yy,z),r,bark,18,cut,.06,i)
# ---------- mantel decor
lathe([(0,0),(.055,0),(.085,.05),(.095,.12),(.07,.2),(.035,.25),(.032,.29),(.045,.31),(.038,.31),(.025,.28)],(3.55,CY-.08,1.665),ceramD)
lathe([(0,0),(.05,0),(.075,.04),(.07,.1),(.045,.14),(.05,.155),(.042,.15)],(3.28,CY-.05,1.665),ceramic)
# pampas
q=M('pamp');pamp=q.out(q.n('MixShader',{0:.4,1:q.pr((.66,.52,.36),.9),2:q.n('BsdfTranslucent',{'Color':(.66,.52,.36,1)}).outputs[0]}).outputs[0])
def blades(P,D,L,wd,mt):
    q_=rng.normal(size=P.shape);sd=np.cross(D,q_);sd/=np.linalg.norm(sd,axis=1)[:,None]+1e-9;n=len(P);T=P+D*L[:,None]
    V=np.stack([P-sd*wd,P+sd*wd,T],1).reshape(-1,3);return mesh('bl',V,np.arange(3*n).reshape(-1,3),mt)
def pampas(base,n,h,seed):
    r=np.random.default_rng(seed);Ps=[];Ds=[]
    for i in range(n):
        a=r.random()*6.28;tilt=r.uniform(.08,.38);H=h*r.uniform(.8,1.15);t=np.linspace(0,1,24);cu=np.array(base)+np.stack([np.cos(a)*tilt*H*t**1.8,np.sin(a)*tilt*H*t**1.8*.5,H*t*(1-.12*t)],-1)
        for j in range(23):cyl(cu[j],cu[j+1],.0025,pamp,5) if j%3==0 or 1 else 0
        m=1500;u=r.uniform(.55,1,m);p=np.stack([np.interp(u,t,cu[:,c]) for c in range(3)],-1);ax=cu[-1]-cu[-6];ax/=np.linalg.norm(ax);d=r.normal(size=(m,3));d/=np.linalg.norm(d,axis=1)[:,None];d=d*.75+ax*1.0;Ps.append(p);Ds.append(d/np.linalg.norm(d,axis=1)[:,None]*(np.sin((u-.5)/.5*3.0)*.9+.25)[:,None])
    P=np.concatenate(Ps);blades(P,np.concatenate(Ds),r.uniform(.04,.085,len(P)),.0011,pamp)
pampas((3.55,CY-.08,1.95),6,.62,4)
def candle(x,y,z,r,h,lit=True):
    lathe([(0,0),(r,0),(r,h-.004),(r-.006,h),(r*.5,h-.008),(0,h-.01)],(x,y,z),wax,32);cyl((x,y,z+h-.01),(x,y,z+h+.012),.0015,dark,6)
    lathe([(0,0),(.006,.008),(.0075,.018),(.004,.034),(0,.048)],(x,y,z+h+.008),flame,12)
candle(1.42,CY-.08,1.665,.036,.2);candle(1.55,CY-.13,1.665,.036,.12);candle(1.29,CY-.12,1.665,.03,.07)
# picture leaning on mantel
box((2.45,CY-.005,1.665+.36),(.98,.03,.70),walnut,.004,(-.07,0,0));q=M('art');v=q.pos((1.2,1,3.));n=q.noise(v,1.6,6.);art=q.out(q.pr(q.ramp(n,[(.3,(.2,.115,.065)),(.45,(.45,.3,.19)),(.55,(.66,.54,.42)),(.7,(.76,.68,.57))]),.8,q.bump(q.noise(q.pos(),60.),.002)));box((2.45,CY-.024,1.665+.36),(.9,.012,.62),art,0,(-.07,0,0))
# hearth decor: basket, lantern
box((1.32,CY-.24,.365),(.0,.0,.0),iron,0) if 0 else None
# ---------- sofa along the left, facing fire
def sofa(cx,cy,L,D,rot,mt):
    e=bpy.data.objects.new('S',None);s.collection.objects.link(e);e.location=(cx,cy,0);e.rotation_euler=(0,0,rot);P=[]
    P.append(box((0,0,.21),(L,D,.2),mt,.045,seg=5));P.append(box((0,D/2-.12,.46),(L,.24,.52),mt,.085,seg=6))
    for sx in(-1,1):P.append(box((sx*(L/2-.12),-.02,.36),(.24,D-.04,.46),mt,.085,seg=6))
    n=max(1,round((L-.5)/.85));cw_=(L-.48)/n
    for i in range(n):
        x=-(L-.48)/2+cw_*(i+.5);P.append(cushion((x,-.1,.40),(cw_*1.0,D-.28,.23),mt,(0,0,0),.24,i,46,9.));P.append(cushion((x,D/2-.31,.68),(cw_*.98,.5,.27),mt,(R(74),0,0),.36,i+9,46,6.))
    for sx in(-1,1):
        for sy in(-1,1):P.append(cyl((sx*(L/2-.12),sy*(D/2-.1),0),(sx*(L/2-.12),sy*(D/2-.1),.12),.022,walnut))
    for o in P:o.parent=e
    return e
def kid(o,e):o.parent=e;return o
S=sofa(-2.95,2.75,2.7,1.0,R(90),sofaM)
kid(cushion((-.85,.10,.70),(.5,.5,.2),pilA,(R(66),R(8),R(10)),.5,31),S);kid(cushion((-.50,.02,.67),(.44,.44,.17),pilB,(R(62),R(-10),R(-6)),.5,32),S);kid(cushion((.92,.10,.69),(.48,.48,.19),pilC,(R(66),R(-7),R(-12)),.5,33),S)
# throw over the sofa's near arm/seat
u=np.linspace(0,1,60);v=np.linspace(0,1,50);U,V=np.meshgrid(u,v)
path=np.array([(-.72,.18),(-.70,.45),(-.60,.535),(-.2,.545),(.1,.535),(.40,.545),(.46,.50),(.475,.30),(.48,.14)])[:,:];t=np.linspace(0,1,len(path))
def drape(x0,wd,pts,e,mt,seed,amp=.012):
    pts=np.array(pts);t=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))]);t/=t[-1];yy=np.interp(V,t,pts[:,0]);zz=np.interp(V,t,pts[:,1]);r=np.random.default_rng(seed);ph=r.random(4)*6.28
    k_=np.ones(5)/5
    for a in(yy,zz):
        for j in range(a.shape[1]):b=np.pad(a[:,j],2,mode='edge');a[:,j]=np.convolve(b,k_,'valid')
    wv=amp*np.sin(U*24+ph[0]+2*np.sin(V*4+ph[1]))+amp*.6*np.sin(U*41+V*5+ph[2]);o=sheet(np.stack([x0+wd*(U-.5)+.03*np.sin(V*5+ph[3]),yy-abs(1)*wv*.6,zz+wv+amp],-1),mt,.006);o.parent=e;return o
drape(.12,.62,[(.53,.35),(.53,.70),(.46,.755),(.32,.93),(.2,.90),(.09,.60),(.0,.535),(-.3,.53),(-.46,.51),(-.525,.40),(-.535,.2)],S,throwM,5)
# armchair, back to the window, turned to the fire
A_=bpy.data.objects.new('A',None);s.collection.objects.link(A_);A_.location=(-.62,4.0,0);A_.rotation_euler=(0,0,R(40))
for o in[box((0,0,.30),(.74,.74,.14),chairM,.05,seg=5),cushion((0,-.04,.43),(.64,.68,.2),chairM,(0,0,0),.26,51,46,8.),box((0,.32,.66),(.74,.15,.66),chairM,.07,(R(-10),0,0),6),box((-.36,-.02,.47),(.12,.72,.32),chairM,.055,seg=6),box((.36,-.02,.47),(.12,.72,.32),chairM,.055,seg=6),cushion((0,.17,.66),(.44,.44,.17),pilB,(R(70),0,.05),.5,52)]+[cyl((a*.3,b*.3,0),(a*.27,b*.27,.24),.016,walnut) for a in(-1,1) for b in(-1,1)]:o.parent=A_
# coffee table (round) and props
TX,TY=.55,1.95 if k=='p' else 1.75
lathe([(0,.36),(.50,.36),(.515,.368),(.515,.398),(.50,.405),(0,.405)],(TX,TY,0),walnut,96)
for a in(.4,2.5,4.6):cyl((TX+.36*math.cos(a),TY+.36*math.sin(a),0),(TX+.26*math.cos(a),TY+.26*math.sin(a),.37),.02,walnut)
def book(x,y,z,w_,d_,h,r,mt):box((x,y,z+h/2),(w_,d_,h),mt,.002,(0,0,r));box((x+.004*math.cos(r),y+.004*math.sin(r)-.003,z+h/2),(w_-.004,d_+.002-.008,h-.008),paper,0,(0,0,r))
b1=plain('b1',(.32,.18,.1),.6);b2=plain('b2',(.62,.52,.4),.6);b3=plain('b3',(.12,.075,.05),.5)
book(TX-.16,TY+.12,.405,.3,.21,.032,.35,b2);book(TX-.155,TY+.125,.437,.27,.19,.026,.18,b1);book(TX-.16,TY+.12,.463,.23,.16,.02,.5,b3)
mz=[(0,0),(.034,0),(.041,.01),(.043,.085),(.041,.088),(.038,.085),(.037,.012),(0,.01)];lathe(mz,(TX+.2,TY-.02,.411),ceramic);q=M('tea');lathe([(0,.072),(.0375,.072)],(TX+.2,TY-.02,.411),plain('tea',(.09,.03,.01),.05))
lathe([(0,0),(.075,0),(.078,.005),(.05,.006),(0,.004)],(TX+.2,TY-.02,.405),ceramD)
h_=bpy.ops.mesh.primitive_torus_add(location=(TX+.255,TY-.035,.455),rotation=(R(90),0,-.3),major_radius=.024,minor_radius=.005);bpy.context.object.data.materials.append(ceramic)
candle(TX+.02,TY+.26,.405,.04,.11);candle(TX+.13,TY+.24,.405,.032,.065)
# rug: tufted
RX,RY,RA,RB=-.15,2.2,1.95,1.45
N=int(260000);a=rng.uniform(-1,1,(N,2));P=np.stack([RX+a[:,0]*RA,RY+a[:,1]*RB,np.full(N,.004)],-1);D=rng.normal(0,.42,(N,3));fl=np.sin(P[:,0]*5+2*np.sin(P[:,1]*4))*.25;D[:,0]+=fl;D[:,2]=1;D/=np.linalg.norm(D,axis=1)[:,None]
blades(P,D,rng.uniform(.018,.034,N),.0022,rugM);box((RX,RY,.004),(2*RA,2*RB,.008),rugM,.002)
# floor lamp behind sofa + side table
LX,LY=-3.55,4.42;lathe([(0,0),(.14,0),(.14,.015),(.02,.025),(0,.025)],(LX,LY,0),brass);cyl((LX,LY,.02),(LX,LY,1.62),.009,brass);lathe([(.235,1.44),(.18,1.78)],(LX,LY,0),shade,64)
# baskets w/ blanket right of hearth & big vase
lathe([(0,0),(.12,0),(.19,.12),(.2,.3),(.13,.46),(.075,.53),(.085,.57),(.075,.57),(.06,.52)],(.72,4.55,0),ceramic,64);pampas((.72,4.55,.54),7,.85,11)
# ---------- lights
bg=w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground');wo=w.node_tree.nodes.get('World Output') or w.node_tree.nodes.new('ShaderNodeOutputWorld');w.node_tree.links.new(bg.outputs[0],wo.inputs[0])
bg.inputs[0].default_value=(1,1,1,1);bg.inputs[1].default_value=0;s.render.film_transparent=True
L=[]
def light(tag,ty,loc,e,**kw):
    d=bpy.data.lights.new(tag,ty);o=bpy.data.objects.new(tag,d);o.location=loc;d.energy=e
    for a,b in kw.items():setattr(d,a,b)
    s.collection.objects.link(o);o.visible_camera=False;L.append((tag,o));return o
light('sky','AREA',((W0+WX1)/2,WY+.35,CH/2),1,shape='RECTANGLE',size=WX1-W0,size_y=CH-.1).rotation_euler=(R(-90),0,0)
L[-1][1].data.energy=math.pi*(WX1-W0)*(CH-.1)  # radiance 1
for tag,az,el in(('sunL',-27,9),('sunR',2,9)):
    o=light(tag,'SUN',(0,0,5),math.pi,angle=R(1.0));d=Vector((math.sin(R(az))*math.cos(R(el)),math.cos(R(az))*math.cos(R(el)),math.sin(R(el))));o.rotation_euler=d.to_track_quat('Z','Y').to_euler()
for tag,dx in(('fireL',-.2),('fireR',.2)):
    light(tag,'POINT',(FCX+dx,fy-.05,.80),60,shadow_soft_size=.10);light(tag,'POINT',(FCX+dx*.6,fy-.13,.60),26,shadow_soft_size=.07)
light('lamp','POINT',(LX,LY,1.6),30,shadow_soft_size=.05)
for x in(1.42,1.55,1.29):light('lamp','POINT',(x,CY-.13,1.9),.9,shadow_soft_size=.01)
for x,y_ in((.02,.26),(.13,.24)):light('lamp','POINT',(TX+x,TY+y_,.55),.7,shadow_soft_size=.01)
light('lamp','AREA',(2.6,CY-.3,CH-.02),14,shape='RECTANGLE',size=2.6,size_y=.05)
cam(k,scale)
bpy.context.view_layer.update()
from bpy_extras.object_utils import world_to_camera_view as wc
import json
pt=lambda *p:[round(v,5) for v in wc(s,s.camera,Vector(p))[:2]]
json.dump(dict(fire0=pt(FCX-.62,fy,.37),fire1=pt(FCX+.62,fy,1.22),base=pt(FCX,fy,.50),win0=pt(W0,WY+.05,0),win1=pt(WX1,WY+.05,CH),mug=pt(TX+.2,TY-.02,.5)),open(f'{out}/{k}_geo.json','w'))
print('built',len(s.objects),flush=True)
for tag in('sky','sunL','sunR','fireL','fireR','lamp'):
    if only and tag not in only:continue
    for t_,o in L:o.hide_render=t_!=tag
    CHAR_N.inputs[1].default_value=5. if tag.startswith('fire') else 0.;LS.inputs[1].default_value=2.2 if tag=='lamp' else 0.;LF.inputs[1].default_value=22. if tag=='lamp' else 0.
    render(f'{out}/{k}_{tag}.exr');print('done',tag,flush=True)
