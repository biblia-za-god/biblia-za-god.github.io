import bpy,math,numpy as np,sys
R=math.radians
# interior/exterior share the cameras. (room coords: x right, y towards window, z up)
CAMS={'l':dict(loc=(0.0,-2.7,1.45),aim=0.0,w=1920,h=1080,hfov=61,shy=-0.012),
      'p':dict(loc=(0.75,-3.1,1.5),aim=0,w=1080,h=2160,hfov=36,shy=0.11)}
def cam(k,scale=1,off=(0,0,0),ortho=None):
    c=CAMS[k];s=bpy.context.scene
    d=bpy.data.cameras.new('c');o=bpy.data.objects.new('c',d);s.collection.objects.link(o)
    o.location=[a+b for a,b in zip(c['loc'],off)];o.rotation_euler=(R(90),0,R(-c['aim']))
    d.sensor_fit='HORIZONTAL';d.angle=R(c['hfov']);d.shift_y=c['shy']*(1 if k=='l' else 1);d.clip_end=60000;d.clip_start=.05
    s.camera=o;s.render.resolution_x=c['w'];s.render.resolution_y=c['h'];s.render.resolution_percentage=int(100*scale)
    return o
def setup(spp,bounces=6,denoise=True):
    s=bpy.context.scene;s.render.engine='CYCLES';c=s.cycles;c.device='CPU';c.samples=spp;c.use_adaptive_sampling=True;c.adaptive_threshold=.012
    c.max_bounces=bounces;c.diffuse_bounces=bounces;c.glossy_bounces=min(3,bounces);c.transparent_max_bounces=24;c.use_denoising=denoise
    c.caustics_reflective=c.caustics_refractive=False;c.sample_clamp_indirect=4
    s.view_settings.view_transform='Raw';s.render.image_settings.file_format='OPEN_EXR';s.render.image_settings.color_depth='16'
    s.render.use_persistent_data=True
    return s
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    w=bpy.data.worlds.new('w');bpy.context.scene.world=w;w.use_nodes=True;return w
def mesh(name,v,f,mat=None,smooth=False,link=True):
    m=bpy.data.meshes.new(name);v=np.asarray(v,'f4');f=np.asarray(f,'i4');n=f.shape[1]
    m.vertices.add(len(v));m.vertices.foreach_set('co',v.ravel());m.loops.add(f.size);m.loops.foreach_set('vertex_index',f.ravel())
    m.polygons.add(len(f));m.polygons.foreach_set('loop_start',np.arange(0,f.size,n,dtype='i4'))
    m.update(calc_edges=True);m.validate()
    m.polygons.foreach_set('use_smooth',np.full(len(m.polygons),smooth))
    o=bpy.data.objects.new(name,m)
    if mat:m.materials.append(mat)
    if link:bpy.context.scene.collection.objects.link(o)
    return o
def render(path):
    s=bpy.context.scene;s.render.filepath=path;bpy.ops.render.render(write_still=True)
