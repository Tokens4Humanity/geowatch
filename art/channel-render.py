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
sc.render.resolution_y=int(arg[2]);sc.render.resolution_x=sc.render.resolution_y*2
world=bpy.data.worlds.new("Fill");sc.world=world;world.color=(.48,.5,.56)
def obj(name,data):
 o=bpy.data.objects.new(name,data);sc.collection.objects.link(o);return o
cam=obj("Camera",bpy.data.cameras.new("Cam"));cam.data.type='ORTHO';cam.data.ortho_scale=2*2.3;cam.location=(0,-24,0);cam.rotation_euler=(pi/2,0,0);sc.camera=cam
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
def drop(t):
 z=-.03+.048*cos(t)
 def curve(u,a):
  r=.53*(sin(pi*u**.71)**(.5+u*.92))
  return (r*cos(a),r*sin(a),z-.54+1.51*u)
 pal=[(.01,.58,1),(.001,.13,.92),(.002,.25,.98),(.004,.62,1),(.23,.94,1)]
 skin(curve,mat('v',.28,.25,.18),lambda u,a:mix(pal,u),n=48,k=36)
 ball(-.275,-.44,z+.09,.069,white,1.84,.6).rotation_euler[1]=.42
 ball(-.344,-.41,z-.158,.042,white)
 for i in range(2):
  r=.61+.23*i+.035*sin(t+.6*i)
  ring(0,0,-.68,r,.061-.023*i,ice if i else aqua,.265)
 ball(0,0,-.675,.56,blue,.19,.85,32)
 for i in range(3):ball(.5*(-1 if i==1 else 1)+.19*cos(i*3),0,-.4+.22*sin(t+4*i),.065+.012*i,ice,1.18)
def wave(t):
 # A swept, curling 3D crest, tapering into the foam
 def spine(u):
  a=-.72-4.45*u
  return (.115+(.79-.485*u)*sin(a),.055-(.9-.513*u)*cos(a))
 def arc(u):
  x,z=spine(u)
  return x+.03*sin(t-u*4),z+.06*sin(t*2+u*5)
 # top left rising and turning right
 def curl(u,a):
  x,z=arc(u);x1,z1=arc(u+.001);dx,dz=x1-x,z1-z;l=math.hypot(dx,dz)
  r=.139+.311*(1-u)**1.85
  return x+dz*r*cos(a)/l,.88*r*sin(a),z-dx*r*cos(a)/l
 pal=[(.005,.046,.53),(.001,.104,.92),(.003,.39,1),(.008,.82,.99),(.58,.98,1)]
 skin(curl,mat('v',.27,.21,.23),lambda u,a:mix(pal,u+.13*cos(a)+.045*sin(a*8+t*2-7*u)),k=52,n=48)
 for i in range(4):
  pts=[curl(.046+j*.026,-pi/2+(i-1.6)*.46+.085*sin(t+.5*j)) for j in range(36)]
  tube(pts,lambda u:.024*sin(pi*u)**.5,ice if i%2 else aqua)
 for i in range(30):
  u=.45+i*.018;x,z=arc(u)
  ball(x+.078*sin(i*3+t),-.174+.038*cos(i*5),z+.083*sin(i+t),.072+.035*sin(8*i+t),white if i%4!=0 else ice)
 for i in range(9):
  x=-.73+i*.177
  ball(x,.14,-.664+.093*cos(i*.88-t),.265-.073*abs(x),aqua if i%2 else blue,.87,1.08)
 for i in range(3):
  pts=[(-.91+j*.061,-.34+i*.085,-.735+i*.099+.058*sin(j*.39-t*2+i)) for j in range(31)]
  tube(pts,lambda u:(.067+.01*i)*sin(pi*u)**.45,[blue,ice,white][i])
 for i in range(14):
  f=(i*.618+t/(2*pi))%1;x=.397+.48*f
  ball(x,-.1,.2+.43*sin(f*3.9)-.65*f+.17*sin(i*2),(.038+.031*(i%3==0))*sin(pi*f)**.5,white if i%3==1 else ice,1.15)
red=mat((1,.055,.018),.28,.25)
navy=mat((.012,.045,.22),.15,.22)
teal=mat((.002,.7,.76),.35,.2)
amber=mat((1,.32,.014),.61,.12)
def bar(x,y,z,w,d,h,m,rot=0,slant=0,r=.032):
 v=[(a*w/2,b*d/2,c*h/2) for c in [-1,1] for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]]
 o=mesh(v,[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]],m,None,False)
 o.location=(X+x,y,z);o.rotation_euler=(.06,rot,slant)
 b=o.modifiers.new('Edges','BEVEL');b.width=r;b.segments=4
 return o
def river(t,level,variant):
 high=level==1
 palettes=[
 [(.008,.04,.32),(.013,.142,.57),(.03,.443,.95),(.40,.81,1)],
 [(.003,.051,.121),(.003,.166,.233),(.004,.431,.492),(.40,.865,.842)],
 [(.162,.044,.008),(.322,.132,.029),(.665,.327,.103),(.972,.696,.28)]
 ]
 palette=palettes[variant]
 edge=mat((.97,.855,.56) if variant==2 else (.68,.88,.958),.32,.12,.27)
 surface=mat('v',.19,.25,.28)
 sparkle=mat(palette[-1],.43,.2,.3)
 def mid(u):
  return (.362 if not high else .303)*sin((u-.167)*2.34*pi)+.103*sin(u*3.1)-.065
 def hz(u):return .943-1.839*u
 def depth(u):return .68-1.23*u
 def waterwidth(u):
  return (.084+.351*u**1.4+.047*sin(6.7*u)**2+.017*sin(t+11*u)) if not high else (.171+.458*u+.043*sin(t+7*u)+.033*sin(t))
 def branch(u):return -.934+.78*u+.026*u-.07*sin(8*u)
 def path(u,arm):
  if arm:return branch(u),depth(.456*u+.098)+.09,hz(.456*u+.098),.034+.084*u if not high else .072+.141*u
  return mid(u),depth(u),hz(u),waterwidth(u)
 for arm in [False]:
  def edgecurve(u,a):
   x,y,z,w=path(u,arm)
   return x+(w+(.036 if arm else .046))*cos(a),y+.053*sin(a),z+.033*sin(a)+.045*cos(3*a)*u**11
  skin(edgecurve,edge,n=24,k=72)
  def surfacecurve(u,a):
   x,y,z,w=path(u,arm)
   return x+w*cos(a),y-.036+.12*sin(a),z+.045*sin(a)+.045*cos(3*a)*u**11
  def scol(u,a):return mix(palette,.23+.34*(1-abs(cos(a)))+.18*cos(a*3+u*5+.68*sin(t))+.073*sin(t+12*u))
  skin(surfacecurve,surface,scol,n=40,k=80)
  for j in range(1 if arm else (3 if high else 2)):
   a=-pi/2+(0 if arm else ((j-1)*.436 if high else (j-.5)*.71))
   pts=[surfacecurve(i/78,a+.164*sin(t-i/7+j)) for i in range(79)]
   tube([(x,y-.021,z)for x,y,z in pts],lambda u:(.009 if arm else .015)*sin(pi*u)**.52*max(.001,.4+.62*sin(u*13+t+j*4)),sparkle)
  for j in range(1 if arm else 4):
   f=(j*.234+t/(2*pi))%1
   pts=[surfacecurve((f+i*.009)*.9,-pi/2+.38*(-1)**j) for i in range(11)]
   tube([(x,y-.055,z)for x,y,z in pts],lambda u:(.014 if arm else .021)*sin(u*pi)**.39*sin(pi*f)**.3,edge)
 if high:
  x=.512;y=-.88;z=.57+.039*sin(t)
  coords=[(-.459,-.322),(.459,-.322),(0,.464)]
  vs=[(a,b,c) for b in [-.092,.092] for a,c in coords];n=3
  fs=[[0,1,2],[5,4,3]]+[[i,i+n,(i+1)%n+n,(i+1)%n] for i in range(3)]
  m=mesh(vs,fs,mat((1,.126,.002),.38,.19),None,False)
  m.location=(X+x,y,z)
  b=m.modifiers.new('Edges','BEVEL');b.width=.067;b.segments=5
  bar(x,y-.125,z+.075,.106,.092,.271,white,r=.039)
  ball(x,y-.151,z-.158,.065,white)
def one(t):river(t,0,0)
def two(t):river(t,1,0)
def three(t):river(t,0,1)
def four(t):river(t,1,1)
def five(t):river(t,0,2)
def six(t):river(t,1,2)

for frame in range(int(arg[0]),int(arg[1])):
 for o in list(sc.objects):
  if o.type=='MESH':
   me=o.data;bpy.data.objects.remove(o,do_unlink=True);bpy.data.meshes.remove(me)
 for i,fun in enumerate([three,four]):
  X=(i-.5)*2.3;fun(2*pi*frame/36)
 sc.render.filepath=os.path.abspath('variants/d%02d.png'%frame)
 bpy.ops.render.render(write_still=True)
