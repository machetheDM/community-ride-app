import bpy, math
from mathutils import Vector, Matrix
C=dict(deep='#06281D',brand='#0B6B4B',live='#3FD18F',spark='#F5C400',cream='#F6F4EE',white='#FFFFFF',ink='#15181B',forest='#08573D',street='#14553F',red='#C4362B')
def lin(h):
    v=[int(h[i:i+2],16)/255 for i in (1,3,5)]
    return tuple(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in v)+(1,)
_m={}
def mat(name,color,rough=.4,metal=0,coat=0,emit=0):
    if name in _m: return _m[name]
    m=bpy.data.materials.new(name); m.use_nodes=True
    b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); c=lin(C.get(color,color))
    b.inputs['Base Color'].default_value=c; b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.08
    if emit: b.inputs['Emission Color'].default_value=c; b.inputs['Emission Strength'].default_value=emit
    _m[name]=m; return m
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); _m.clear()
def link(o,m=None,parent=None,smooth=True):
    bpy.context.scene.collection.objects.link(o)
    if m: o.data.materials.append(m)
    if parent: o.parent=parent
    if smooth and o.type=='MESH':
        for p in o.data.polygons: p.use_smooth=True
    return o
def mesh(name,v,f,m,parent=None,smooth=True):
    d=bpy.data.meshes.new(name); d.from_pydata(v,[],f); d.update()
    return link(bpy.data.objects.new(name,d),m,parent,smooth)
def mod(o,t,**k):
    x=o.modifiers.new(t,t)
    for a,b in k.items(): setattr(x,a,b)
    return o
def loft(name,secs,m,n=24,sub=1,parent=None):
    """secs: (centre, half width along Y, half height, tilt of the section normal in the XZ plane in degrees, squareness)"""
    v=[];f=[]
    for sec in secs:
        c,hw,hh,tilt,sq=sec[:5]; tp=sec[5] if len(sec)>5 else 1
        t=math.radians(tilt); up=Vector((-math.sin(t),0,math.cos(t)))
        for i in range(n):
            a=2*math.pi*i/n; ca,sa=math.cos(a),math.sin(a); e=2/sq
            y=math.copysign(abs(ca)**e,ca)*hw; h=math.copysign(abs(sa)**e,sa)*hh
            y*=1+(tp-1)*(h/hh+1)/2 if hh else 1
            v.append(Vector(c)+Vector((0,y,0))+up*h)
    for s in range(len(secs)-1):
        for i in range(n):
            j=(i+1)%n; f.append((s*n+i,s*n+j,(s+1)*n+j,(s+1)*n+i))
    f.append(tuple(range(n))[::-1]); f.append(tuple(range((len(secs)-1)*n,len(secs)*n)))
    o=mesh(name,v,f,m,parent)
    import bmesh
    b=bmesh.new(); b.from_mesh(o.data); bmesh.ops.recalc_face_normals(b,faces=b.faces); b.to_mesh(o.data); b.free()
    if sub: mod(o,'SUBSURF',levels=sub,render_levels=sub+1)
    return o
def box(name,c,size,m,r=.03,parent=None,seg=5):
    x,y,z=[s/2 for s in size]
    v=[(a*x,b*y,d*z) for a in(-1,1) for b in(-1,1) for d in(-1,1)]
    o=mesh(name,v,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],m,parent); o.location=c
    mod(o,'BEVEL',width=r,segments=seg,harden_normals=False); return o
def lathe(name,prof,m,c=(0,0,0),axis='Y',n=64,parent=None):
    """prof: (radius, offset along the axis), closed"""
    v=[];f=[];k=len(prof)
    for i in range(n):
        a=2*math.pi*i/n
        for r,h in prof:
            p=(r*math.cos(a),h,r*math.sin(a)) if axis=='Y' else (h,r*math.cos(a),r*math.sin(a)) if axis=='X' else (r*math.cos(a),r*math.sin(a),h)
            v.append(p)
    for i in range(n):
        for j in range(k):
            f.append((i*k+j,i*k+(j+1)%k,((i+1)%n)*k+(j+1)%k,((i+1)%n)*k+j))
    o=mesh(name,v,f,m,parent); o.location=c
    import bmesh
    b=bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b,verts=b.verts,dist=1e-5); bmesh.ops.recalc_face_normals(b,faces=b.faces); b.to_mesh(o.data); b.free()
    mod(o,'EDGE_SPLIT',split_angle=math.radians(40)); return o
def torus(name,R,r,m,c=(0,0,0),axis='Y',parent=None,sq=1):
    return lathe(name,[(R+r*math.cos(2*math.pi*i/20),sq*r*math.sin(2*math.pi*i/20)) for i in range(20)],m,c,axis,72,parent)
def ball(name,c,r,m,parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=24,radius=1,location=c); o=bpy.context.object
    o.name=name; o.scale=r if isinstance(r,tuple) else (r,)*3; o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth=True
    if parent: o.parent=parent
    return o
def tube(name,pts,r,m,parent=None,smooth=False):
    d=bpy.data.curves.new(name,'CURVE'); d.dimensions='3D'; d.bevel_depth=r; d.bevel_resolution=8; d.use_fill_caps=True; d.resolution_u=16
    s=d.splines.new('NURBS' if smooth else 'POLY'); s.points.add(len(pts)-1)
    for p,q in zip(s.points,pts): p.co=(*q,1)
    if smooth: s.use_endpoint_u=True; s.order_u=3
    return link(bpy.data.objects.new(name,d),m,parent,False)
def shape(name,loops,m,extrude=.1,bevel=.03,parent=None,loc=(0,0,0)):
    """a flat filled shape in XY, thickened along Z"""
    d=bpy.data.curves.new(name,'CURVE'); d.dimensions='2D'; d.fill_mode='BOTH'; d.extrude=extrude; d.bevel_depth=bevel; d.bevel_resolution=5
    for l in loops:
        s=d.splines.new('POLY'); s.points.add(len(l)-1); s.use_cyclic_u=True
        for p,q in zip(s.points,l): p.co=(q[0],q[1],0,1)
    o=link(bpy.data.objects.new(name,d),m,parent,False); o.location=loc; return o
def circle(cx,cy,r,n=72,a0=0,a1=360,rev=False):
    p=[(cx+r*math.cos(math.radians(a0+(a1-a0)*i/n)),cy+r*math.sin(math.radians(a0+(a1-a0)*i/n))) for i in range(n+(0 if a1-a0==360 else 1))]
    return p[::-1] if rev else p
def aim(o,at): o.rotation_euler=(Vector(at)-o.location).to_track_quat('-Z','Y').to_euler()
def area(c,at,size,power,color='#FFFFFF'):
    l=bpy.data.lights.new('area','AREA'); l.shape='DISK'; l.size=size; l.energy=power; l.color=lin(color)[:3]
    o=bpy.data.objects.new('area',l); bpy.context.scene.collection.objects.link(o); o.location=c; aim(o,at); return o
def camera(c,at,lens=85,ortho=None):
    d=bpy.data.cameras.new('cam'); d.lens=lens
    if ortho: d.type='ORTHO'; d.ortho_scale=ortho
    o=bpy.data.objects.new('cam',d); bpy.context.scene.collection.objects.link(o); o.location=c; aim(o,at); bpy.context.scene.camera=o; return o
def setup(w,h,samples,world=.5,transparent=True):
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=samples; s.cycles.use_denoising=True
    s.cycles.use_adaptive_sampling=True; s.cycles.adaptive_threshold=.03; s.cycles.max_bounces=6
    s.render.threads_mode='FIXED'; s.render.threads=3; s.render.use_persistent_data=True
    s.render.resolution_x=w; s.render.resolution_y=h; s.render.resolution_percentage=100; s.render.film_transparent=transparent
    s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'
    s.view_settings.view_transform='Standard'
    W=bpy.data.worlds.new('w'); s.world=W; W.use_nodes=True
    b=next(n for n in W.node_tree.nodes if n.type=='BACKGROUND'); b.inputs[0].default_value=lin('#EEF4F0'); b.inputs[1].default_value=world
    return s
def still(path): bpy.context.scene.render.filepath=path; bpy.ops.render.render(write_still=True)

def fit(yaw,elev,lens=95,pad=1.04,skip=()):
    """place the camera at an angle and fit every mesh and curve in frame"""
    s=bpy.context.scene; a,e=math.radians(yaw),math.radians(elev); d=Vector((-math.cos(a)*math.cos(e),math.sin(a)*math.cos(e),math.sin(e)))
    cam=camera(d*8,(0,0,0),lens); bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); co=[]
    for o in s.objects:
        if o.type in('MESH','CURVE') and o.name not in skip:
            ev=o.evaluated_get(dg); m=ev.to_mesh()
            st=max(1,len(m.vertices)//400)
            for i in range(0,len(m.vertices),st): co+=list(ev.matrix_world@m.vertices[i].co)
            ev.to_mesh_clear()
    loc,_=cam.camera_fit_coords(dg,co); c=sum((Vector(co[i:i+3]) for i in range(0,len(co),3)),Vector())/(len(co)//3)
    cam.location=c+(loc-c)*pad; return cam
def lights(k=1):
    area((-2.2,-3.2,3.6),(0,0,.6),2.6,165*k,'#FFF4E4'); area((-3.6,1.6,1.8),(0,0,.6),1.8,60*k,'#E6F5EE'); area((2.4,2.6,2.6),(0,0,.8),1.4,170*k); area((1.8,-3.4,1.0),(.3,0,.6),2.0,16*k,'#DDF5E9')
