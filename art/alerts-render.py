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
sc.render.resolution_y=int(arg[2]);sc.render.resolution_x=sc.render.resolution_y*4
world=bpy.data.worlds.new("Fill");sc.world=world;world.color=(.48,.5,.56)
def obj(name,data):
 o=bpy.data.objects.new(name,data);sc.collection.objects.link(o);return o
cam=obj("Camera",bpy.data.cameras.new("Cam"));cam.data.type='ORTHO';cam.data.ortho_scale=4*2.3;cam.location=(0,-24,0);cam.rotation_euler=(pi/2,0,0);sc.camera=cam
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
violet=mat((.31,.014,.96),.33,.33,.23)
purple=mat((.178,.002,.664),.32,.39,.19)
lav=mat((.575,.291,1),.43,.32,.23)
purpleLight=mat((.755,.54,1),.6,.19,.28)
amber=mat((1,.335,.014),.61,.12)
rim=mat((.945,.862,1),.32,.5,.21)
coral=mat((1,.037,.006),.53,.23,.26)
def solid(coords,d,m,y=0,r=.047):
 vs=[(x,dy,z) for dy in [-d/2,d/2] for x,z in coords]
 n=len(coords)
 fs=[list(range(n)),list(range(n,2*n))[::-1]]+[[i,i+n,(i+1)%n+n,(i+1)%n] for i in range(n)]
 o=mesh(vs,fs,m,None,False)
 o.location.y=y
 b=o.modifiers.new('Edges','BEVEL');b.width=r;b.segments=5
 return o
def bang(z,y,r):
 bar(0,y,z+.155*r,.208*r,.145,.702*r,white,r=.076)
 ball(0,y,z-.422*r,.135*r,white,1,.68,24)
def shield(t):
 z=.045*sin(t)
 path=[(-.856,.653),(-.425,.765),(0,.973),(.425,.765),(.856,.653),(.815,-.035),(.712,-.36),(.526,-.606),(.278,-.825),(0,-.972),(-.278,-.825),(-.526,-.606),(-.712,-.36),(-.815,-.035)]
 path.reverse()
 solid([(x,a+z)for x,a in path],.335,purple,.042,.076)
 solid([(x*.966,a*.951+z)for x,a in path],.148,rim,-.106,.054)
 solid([(x*.85,a*.844+z)for x,a in path],.213,violet,-.15,.064)
 bang(.041+z,-.321,1.08+.068*sin(t*2))
def antenna(t):
 bar(0,0,-.833,1.35,.49,.185,purple,r=.081)
 bar(0,-.097,-.737,1.125,.36,.15,lav,r=.058)
 for s in [-1,1]:
  tube([(s*.402,0,-.716),(0,0,.371)],.089,violet)
  tube([(s*.243,-.04,-.187),(-s*.34,-.037,-.66)],.059,rim)
 bar(0,0,.149,.174,.232,.649,violet,r=.064)
 ball(0,-.08,.357,.204+.029*sin(2*t),amber,steps=32)
 for j in range(2):
  f=.5+.5*sin(t*2-j*1.35)
  radius=.408+.269*j+.029*sin(t*2)
  for s in [-1,1]:
   points=[(s*radius*cos(a),-.13,.357+radius*sin(a))for a in [-.846+.0604*i for i in range(29)]]
   width=.078+.026*f
   m=mat(mix([(.31,.014,.96),(.581,.24,1)],f),.36,.3,.2)
   tube(points,width,m)
   for i in [0,-1]:ball(*points[i],width,m)
def triangle(t):
 path=[(-1.049,-.773),(1.049,-.773),(0,1.033)]
 solid(path,.374,purple,.096,.155)
 solid([(x*.979,z*.97)for x,z in path],.229,lav,-.026,.111)
 solid([(x*.86,z*.85-.033)for x,z in path],.232,violet,-.115,.1)
 bang(-.084+.04*sin(t*2),-.306,.897)
def speaker(t):
 z=.045*sin(t)
 bar(-.524,.043,-.405+z,.286,.368,.793,purple,rot=-.31,r=.1)
 bar(-.575,.041,-.674+z,.28,.388,.16,lav,rot=-.31,r=.063)
 bar(-.64,0,.105+z,.601,.608,.623,violet,rot=-.237,r=.164)
 bar(-.86,0,.05+z,.272,.5,.465,lav,rot=-.21,r=.113)
 def xyz(x,a,r):
  return x-.32*r*sin(a),x*.375+r*cos(a),.25+z+.235*x+r*sin(a)
 def cone(u,a):return xyz(-.487+u*.932,a,.281+.385*u**1.67)
 skin(cone,mat('v',.39,.24,.23),lambda u,a:mix([(.51,.349,.859),(.93,.899,1),(.749,.632,1)],u),n=44,k=28)
 skin(lambda u,a:xyz(.458+.093*cos(2*pi*u),a,.619+.095*sin(2*pi*u)),violet,n=44,k=14)
 skin(lambda u,a:xyz(.457-.254*u,a,.544*(1-u)),purple,n=44,k=15)
 ball(.409,-.048,.379+z,.177,amber,1.1,steps=24)
 for i in [-1,0,1]:
  f=.5+.5*sin(2*t+i*.268)
  p=[(.77+.04*f,-.41,.335+z+i*.283),(.953+.082*f-.063*abs(i),-.41,.356+z+i*(.493+.056*f))]
  tube(p,.057,amber)
  for pt in p:ball(*pt,.057,amber)

for frame in range(int(arg[0]),int(arg[1])):
 for o in list(sc.objects):
  if o.type=='MESH':
   me=o.data;bpy.data.objects.remove(o,do_unlink=True);bpy.data.meshes.remove(me)
 for i,fun in enumerate([shield,antenna,triangle,speaker]):
  X=(i-1.5)*2.3;fun(2*pi*frame/36)
 sc.render.filepath=os.path.abspath('variants/a%02d.png'%frame)
 bpy.ops.render.render(write_still=True)
