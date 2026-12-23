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
sc.render.resolution_y=int(arg[2]);sc.render.resolution_x=sc.render.resolution_y*5
world=bpy.data.worlds.new("Fill");sc.world=world;world.color=(.48,.5,.56)
def obj(name,data):
 o=bpy.data.objects.new(name,data);sc.collection.objects.link(o);return o
cam=obj("Camera",bpy.data.cameras.new("Cam"));cam.data.type='ORTHO';cam.data.ortho_scale=5*2.3;cam.location=(0,-24,0);cam.rotation_euler=(pi/2,0,0);sc.camera=cam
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
def fire(t):
 for x,y,z,w,h,bend,phase,pal in [
 (0,.12,-.87,.6,1.80,-.145,0,[(1,.032,.001),(1,.008,.001),(.95,.025,0),(1,.11,.001)]),
 (-.38,-.045,-.8,.31,1.13,-.11,2,[(1,.085,0),(1,.024,0),(1,.23,0)]),
 (.36,-.09,-.78,.31,1.34,.19,4,[(1,.085,0),(1,.025,0),(1,.16,0)]),
 (-.02,-.36,-.87,.45,1.37,.11,1,[(1,.25,.001),(1,.19,0),(1,.053,.001)]),
 (-.16,-.54,-.84,.235,.83,-.19,3,[(1,.52,.01),(1,.25,0),(1,.085,.001)]),
 (.19,-.49,-.82,.245,.88,.17,6,[(1,.48,.002),(1,.23,0),(1,.11,0)]),
 (0,-.669,-.84,.24,.77,.013,3,[(1,.98,.44),(1,.81,.062),(1,.41,.005)])]:
  def tongue(u,a):
   b=t+phase
   r=w*max(0,sin(pi*u**.65))**(.53+u*.85)*(1+.05*sin(3*a+u*5-t*2))
   sway=(.238*sin(u*7.9-b*2)+.087*sin(b*3-u*7))*u
   return (x+bend*u**2+sway*h*.6+r*cos(a),y+.54*r*sin(a),z+h*(1+.07*sin(b*2))*u)
  skin(tongue,mat('v',.76,0,.36),lambda u,a:mix(pal,u),n=32,k=32)
 for i in range(10):
  f=(i*.618+t/(2*pi)*(1+i%2))%1
  ball((1 if i%2 else -1)*(.49+.33*sin(8*i+f*2))+.13*sin(t+6*f),-.21,.05+.98*f,(.023+.026*(i%3==0))*sin(pi*f)**.55,bright if i%3==1 else hot,1.7)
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
def bolt(t):
 coords=[(-.05,.96),(.61,.96),(.128,.244),(.65,.244),(-.39,-1.02),(-.156,-.15),(-.62,-.15)]
 vs=[(x,y,z) for y in [-.16,.16] for x,z in coords]
 n=len(coords)
 fs=[list(range(n))[::-1],list(range(n,2*n))]+[[i,(i+1)%n,(i+1)%n+n,i+n] for i in range(n)]
 m=mesh(vs,fs,gold,None,False)
 m.data.materials.append(mat((1,.565,.002),.63,.32))
 m.data.polygons[0].material_index=1
 b=m.modifiers.new('Facet','BEVEL');b.width=.057;b.segments=4;b.material=0
 m.rotation_euler=(.06,-.075+.05*sin(t),-.36+.2*cos(t));m.location.z=.042*sin(t)
 for i in range(2):
  pts=[]
  for j in range(15):
   u=j/14
   a=(i-.02)*pi+(u-.5)*1.58+.18*sin(t*2)
   r=.785+.07*sin(j*4.77+t*6)+.06*cos(j*2.4+t*4)
   pts.append((r*cos(a),.1+.2*sin(a),.8*r*sin(a)))
  tube(pts,lambda u:(.02+.012*sin(t*4+i))*sin(pi*u)**.36,bright)
 for i in range(8):
  a=t+i*pi/4
  ball(.81*cos(a),.01,.71*sin(a),.036*(.67+.33*sin(4*t+i)),bright,1.42)
def siren(t):
 for z,r,w,m in [(-.68,.74,.12,mat((.048,.015,.19),.08,.54)),(-.603,.79,.064,purple),(-.54,.742,.025,white)]:
  ring(0,0,z,r,w,m,.18)
 ball(0,0,-.69,.75,purple,.208,.87,32)
 def dome(u,a):
  r=(.69-.095*u)*(1-max(0,(u-.6)/.4)**2)**.5
  return (r*cos(a),r*sin(a),-.56+u*1.25+.14*r*sin(a))
 def glow(u,a):
  value=.19+.12*cos(a*3+1)+.19*u+.84*max(0,cos(a-t*2))**8
  return mix([(.12,.008,.42),(.38,.012,.99),(.64,.13,1),(.99,.88,1)],value)
 skin(dome,mat('v',.42,.25,.18),glow,n=56,k=32)
 tube([(-.469+.17*(j/15)**3,-.48,.012+.43*j/15) for j in range(16)],lambda u:.051*sin(pi*u)**.4,white)
 for i in range(5):
  a=.28+i*.645;d=.86+.04*cos(t*4)
  tube([((d+u*.198)*cos(a),0,(d+u*.198)*sin(a)) for u in [0,.5,1]],.051,mat((.78,.43,1),.66))
for frame in range(int(arg[0]),int(arg[1])):
 for o in list(sc.objects):
  if o.type=='MESH':
   me=o.data;bpy.data.objects.remove(o,do_unlink=True);bpy.data.meshes.remove(me)
 for i,fun in enumerate([fire,drop,wave,bolt,siren]):
  X=(i-2)*2.3;fun(2*pi*frame/36)
 sc.render.filepath=os.path.abspath('frames/f%02d.png'%frame)
 bpy.ops.render.render(write_still=True)
