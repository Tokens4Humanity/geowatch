import bpy,math,random,sys,os
from math import sin,cos,pi,sqrt
from mathutils import Vector,Matrix
from mathutils.geometry import tessellate_polygon
arg=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.render.engine='CYCLES';sc.cycles.samples=30;sc.cycles.use_denoising=False;sc.cycles.max_bounces=2
sc.cycles.transparent_max_bounces=2
sc.render.film_transparent=True
sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGBA'
sc.view_settings.view_transform='Standard'
sc.render.resolution_y=int(arg[2]);sc.render.resolution_x=sc.render.resolution_y*1
world=bpy.data.worlds.new("Fill");sc.world=world;world.color=(.48,.5,.56)
def obj(name,data):
 o=bpy.data.objects.new(name,data);sc.collection.objects.link(o);return o
cam=obj("Camera",bpy.data.cameras.new("Cam"));cam.data.type='ORTHO';cam.data.ortho_scale=1*2.3;cam.location=(0,-24,0);cam.rotation_euler=(pi/2,0,0);sc.camera=cam
for pos,w,s,col in [((-3,-4,6),520,4,(1,.97,.92)),((3,1,4),720,3,(.8,.93,1)),((5,-3,-1),140,2,(1,.86,.75))]:
 l=bpy.data.lights.new('Softbox','AREA');l.energy=w;l.shape='RECTANGLE';l.size=s;l.size_y=.5*s;l.color=col
 a=obj('Light',l);a.location=pos;a.rotation_euler=(-Vector(pos)).to_track_quat('-Z','Y').to_euler()
mt={}
def mat(c,glow=.22,metal=.12,rough=.23):
 k=str((c,glow,metal,rough))
 if k in mt:return mt[k]
 m=bpy.data.materials.new('Satin');m.use_nodes=True;nt=m.node_tree;bs=nt.nodes.get('Principled BSDF')
 bs.inputs['Metallic'].default_value=metal;bs.inputs['Roughness'].default_value=rough
 if c=='v':
  v=nt.nodes.new('ShaderNodeVertexColor');v.layer_name='Color'
  for slot in ['Base Color','Emission Color']:nt.links.new(v.outputs[0],bs.inputs[slot])
 else:
  for slot in ['Base Color','Emission Color']:bs.inputs[slot].default_value=(*c,1)
 bs.inputs['Emission Strength'].default_value=glow
 bs.inputs['Specular IOR Level'].default_value=.28
 mt[k]=m
 return m
def mesh(v,f,m,c=None,smooth=True):
 me=bpy.data.meshes.new('sculpt')
 me.from_pydata(v,[],f);me.update()
 if c:
  attr=me.color_attributes.new(name="Color",type='FLOAT_COLOR',domain='POINT')
  attr.data.foreach_set('color',[q for rgb in c for q in (*rgb,1)])
 if smooth:me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
 o=obj("fx",me);o.location=(X,0,0);o.data.materials.append(m)
 return o
def mix(palette,t):
 t=max(0,min(.999999,t))*(len(palette)-1);i=int(t)
 return tuple(a+(b-a)*(t-i) for a,b in zip(palette[i],palette[i+1]))
def skin(fn,m,color=None,n=36,k=24,invert=False):
 v=[];f=[];c=[]
 for j in range(k+1):
  u=j/k
  for i in range(n):
   a=2*pi*i/n;v.append(fn(u,a))
   if color:c.append(color(u,a))
   if j>0:
    l=(j-1)*n+i;r=(j-1)*n+(i+1)%n;quad=[l,r,r+n,l+n];f.append(quad[::-1] if invert else quad)
 return mesh(v,f,m,c)
def ball(x,y,z,r,m,kz=1,ky=1,steps=12):
 return skin(lambda u,a:(x+r*sin(pi*u)*cos(a),y+ky*r*sin(pi*u)*sin(a),z-kz*r*cos(pi*u)),m,n=steps,k=max(6,steps//2))
def ring(x,y,z,r,w,m,tilt=.32,rad=1):
 return skin(lambda u,a:(x+(r+w*cos(u*2*pi))*cos(a),y+rad*(r+w*cos(u*2*pi))*sin(a),z+(r+w*cos(u*2*pi))*sin(a)*tilt+w*sin(u*2*pi)),m,n=56,k=10)
def tube(coords,w,m):
 def path(u,a):
  i=round(u*(len(coords)-1));p=Vector(coords[i])
  d=(Vector(coords[min(len(coords)-1,i+1)])-Vector(coords[max(0,i-1)])).normalized()
  e=d.cross(Vector((0,1,0))).normalized();b=d.cross(e)
  return p+(e*cos(a)+b*sin(a))*(w(u) if callable(w) else w)
 return skin(path,m,n=10,k=len(coords)-1)
hot=mat((1,.41,.018),1.25)
white=mat((.82,1,1),.43)
ice=mat((.05,.72,1),.61)
gold=mat((1,.46,.009),.3,.55)
bright=mat((1,.87,.21),1.45)
blue=mat((.006,.115,.96),.24,.25)
aqua=mat((.005,.52,1),.17,.23)
purple=mat((.27,.011,.87),.35,.35)
mist=mat((.85,.933,1),.37,.17,.22)
silver=mat((.39,.519,.721),.3,.24,.31)
deep=mat((.075,.134,.265),.29,.21,.23)
warm=mat((1,.088,.035),.86,.19)
def twister(t):
 def center(u):
  return .11*sin(7*u+t)-.26*(1-u)**1.85,.09*cos(7*u+t),-1+u*1.72
 def radius(u):return .049+.74*u**1.65
 def funnel(u,a):
  x,y,z=center(u);r=radius(u)*(1+.047*cos(a*3+9*u+3*t))
  return x+r*cos(a),y+.72*r*sin(a),z+.083*sin(a)*u
 skin(funnel,mat('v',.22,.19,.28),lambda u,a:mix([(.055,.107,.166),(.18,.286,.462),(.51,.647,.78)],.38+.25*u+.36*sin(u*33+a*2+t*2)),n=40,k=56)
 for i in range(2):
  pts=[funnel((j+2)/104,2*pi*(j/37+i/2)-t*2)for j in range(101)]
  tube(pts,lambda u:(.025+.092*u)*sin(pi*u)**.29,mist if i==0 else silver)
 x,y,z=center(1)
 for i in range(14):
  a=i*2*pi/14-t
  ball(x+.655*cos(a),y+.39*sin(a),.705+.074*sin(a*3+t*2),.247+.033*sin(i*7),silver if i%2 else mist,.83,steps=22)
 ball(x,0,.758,.694,deep,.34,.7,32)
 for i in range(5):
  u=(i*.213+t/(2*pi))%1
  pts=[funnel(.19+i*.159+j*.0015,j*.063-2*t+3*i) for j in range(32)]
  tube([(x*1.18,y*1.86,z)for x,y,z in pts],lambda v:.023*sin(pi*v)**.44,warm if i%2 else mist)
 for i in range(12):
  u=(i*.219+t/(2*pi))%1;a=i*1.37-t*3
  ball(-.17+(.38+.45*u)*cos(a),.531*sin(a),-.943+.65*u,.056*sin(u*pi)**.46,mist if i%3 else warm,1.08)
for frame in range(int(arg[0]),int(arg[1])):
 for o in list(sc.objects):
  if o.type=='MESH':
   me=o.data;bpy.data.objects.remove(o,do_unlink=True);bpy.data.meshes.remove(me)
 X=0;twister(2*pi*frame/36)
 sc.render.filepath=os.path.abspath('variants/t%02d.png'%frame)
 bpy.ops.render.render(write_still=True)
