"""Blender Cycles, matching the Geowatch alert artwork.
blender -b -t 6 -P art/generation.py -- 0 36 192
"""
from pathlib import Path
# Reuse the studio, lighting, mesh helpers and materials of the original set.
base = Path(__file__).with_name('tornado.py').read_text()
exec(base[:base.index("def twister")])
primitives = Path(__file__).with_name('alerts-render.py').read_text()
exec(primitives[primitives.index('def bar'):primitives.index('violet=mat')])
sc.cycles.samples=18
sc.render.resolution_x=sc.render.resolution_y*7
cam.data.ortho_scale=7*2.3
teal=mat((.003,.46,.39),.34,.38)
cyan=mat((.035,.76,.98),.45,.22)
orange=mat((1,.128,.018),.47,.35)
navy=mat((.011,.036,.235),.38,.22)
steel=mat((.201,.29,.45),.23,.43)
lavender=mat((.56,.36,1),.43,.2)
def wind(t):
    # Tapered mast and three swept blades. One third turn closes the loop.
    ball(0,0,-.904,.45,teal,.318,.75,32)
    skin(lambda u,a:((.135-.065*u)*cos(a),(.135-.065*u)*sin(a),-.91+1.098*u),mist)
    bar(.07,0,.197,.429,.355,.221,teal,slant=.51,r=.087)
    for i in range(3):
        q=2*pi*i/3+t/3+.26
        def blade(u,a):
            w=(.032+.093*sin(pi*u**.68)**1.62)
            x=w*cos(a)-.11*u*u
            z=.064+u*.823
            return (.95*(x*cos(q)+z*sin(q)),-.245+.46*w*sin(a)+.21*z*sin(q),.193+z*cos(q)-x*sin(q))
        skin(blade,mat('v',.32,.21),lambda u,a:(.98,.125,.006) if .825<u<.94 else (.005,.54,.52) if cos(a)>.53 else (.87,.95,1),n=18,k=32)
    ball(0,-.279,.194,.154,teal,steps=28)
    ball(-.017,-.385,.201,.105,white,steps=28)
def hydro(t):
    # Curved apron, spillway piers and three flowing chutes.
    for i in [-1,0,1]:
        bar(.505*i,.065,.016,.59,.56,1.22,steel,slant=i*.13,r=.09)
        def flow(u,a):
            return (.489*i+(.173+.037*u)*cos(a),-.275-.43*u*u+.063*sin(a),.31-1.10*u)
        skin(flow,mat('v',.31,.26),lambda u,a:mix([(.002,.117,.52),(.0,.54,.98),(.31,.91,1)],.39+.32*sin(u*13+2*a-2*t)+u*.28),n=28,k=34)
        for j in range(3):
            u=(t/pi+j/3+.16*i)%1
            ball(.489*i+.055*sin(j*77),-.355-.43*u*u,.31-1.10*u,.031,white,2.25,1.35)
    for i in [-1.5,-.5,.5,1.5]:
        bar(.49*i,-.236,.015,.154,.324,1.45,silver,rot=-.078*i,r=.068)
    bar(0,-.075,.65,1.884,.71,.225,mist,r=.092)
    bar(0,-.326,.752,1.76,.23,.09,teal,r=.042)
    ball(0,-.32,-.814,.987,aqua,.207,.69,36)
    for i in range(11):
        ball(-.82+.161*i,-.79,-.749+.057*sin(2*t+i),.156+.024*cos(i+t),cyan if i%2 else mist,.759,steps=16)
def solar(t):
    for i in range(10):
        q=2*pi*i/10+t/10
        x,z=.454+.448*sin(q),.55+.448*cos(q)
        bar(x,.04,z,.072,.089,.148,hot,rot=q,r=.032)
    ball(.454,0,.55,.339,gold,steps=32)
    ball(.454,-.126,.565,.247,bright,steps=24)
    ball(-.05,0,-.878,.46,steel,.26,.74,30)
    bar(-.05,0,-.615,.229,.27,.54,mist,r=.053)
    def panel(x,y,z,w,d,h,m,r):
        b=bar(x-.052,y-.19-.57*z,z-.12,w,d,h,m,r=r)
        b.rotation_euler[0]=.518
    panel(0,0,0,1.899,.139,1.216,mist,.076)
    for i in range(4):
        for j in range(3):
            k=.165+.834*max(0,cos(t-i*.97+j*.44))**6
            panel((i-1.5)*.443,-.105,(j-1)*.321,.406,.08,.335,mat(mix([(.014,.032,.45),(.014,.33,1)],k),.36,.41),.036)
def thermal(t,tint=orange,roof=gold,chimney=(1,.073,.015)):
    for i in [0,1]:
        x=.211+i*.482
        h=1.02+i*.22
        skin(lambda u,a:(x+(.174-.042*u)*cos(a),.185+(.174-.042*u)*sin(a),-.56+h*u),mat('v',.33,.16),lambda u,a:chimney if int(u*7)%2==0 else (.855,.93,.97),k=42)
        ring(x,.185,h-.56,.127,.039,tint,.15)
        for j in range(3):
            u=(j/3+t/(2*pi)+i*.22)%1
            ball(x-u*.264,.181,h-.492+.294*u,.117*sin(u*pi)**.56,mist,.935,steps=16)
    bar(0,0,-.56,1.912,.794,.755,tint,slant=-.09,r=.092)
    for i in range(3):
        x=-.607+i*.575
        bar(x,-.29,-.168,.676,.394,.35,roof,rot=-.326,r=.056)
        bar(x,-.475,-.569,.29,.098,.26,navy,r=.045)
        bar(x,-.539,-.562,.204,.044,.176,bright,r=.022)
    bar(0,-.202,-.876,1.96,.622,.175,steel,r=.081)
def gas(t):
    thermal(t,teal,cyan,(.025,.535,.41))
    # Blue-green combustion jet
    def jet(u,a):
        r=.226*sin(pi*u**.676)**.78
        return (-.54+r*cos(a)+.11*u*sin(t+3*u),-.03+r*sin(a),.024+.864*u+.04*u*sin(2*t))
    skin(jet,mat('v',.51,.19),lambda u,a:mix([(.055,1,.62),(.006,.404,.946),(.097,.982,.696)],u),n=20,k=22)
    ball(-.54,-.197,.253,.107,white,1.42)
def coal(t):
    thermal(t,steel,silver,(.085,.134,.225))
    for j in range(3):
        bar(-.737+.336*j,-.652,-.826,.428,.369,.32,deep,rot=.36*sin(3*j+2),r=.091)
    bar(-.452,-.641,-.621,.37,.325,.302,steel,rot=-.56,r=.066)
def nuclear(t):
    # Atom and orbiting electrons above a pair of flared cooling towers.
    for x in [-.392,.392]:
        def tower(u,a):
            r=.242+.218*((u-.64)/.667)**2
            return (x+r*cos(a),r*sin(a),-.914+u*.974)
        skin(tower,mat('v',.276,.19),lambda u,a:(.341,.026,.851) if .62<u<.81 else (.774,.737,1))
        ring(x,0,.047,.318,.052,purple,.116)
        ball(x,0,-.875,.467,purple,.248,.972,22)
    for i in range(3):
        def orbit(q):
            a=pi*i/3
            return (.775*cos(q)*cos(a)-.223*sin(q)*sin(a),-.38+.284*sin(q),.523+.52*cos(q)*sin(a)+.165*sin(q)*cos(a))
        tube([orbit(2*pi*j/64) for j in range(65)],.044,lavender if i==0 else purple)
        ball(*orbit(t+i*1.713),.095,hot,steps=18)
    ball(0,-.5,.52,.188,bright,steps=30)

for frame in range(int(arg[0]),int(arg[1])):
    for o in list(sc.objects):
        if o.type=='MESH':
            me=o.data
            bpy.data.objects.remove(o,do_unlink=True)
            bpy.data.meshes.remove(me)
    for i,fun in enumerate([hydro,wind,solar,thermal,nuclear,gas,coal]):
        X=(i-3)*2.3
        fun(2*pi*frame/36)
    sc.render.filepath=os.path.abspath('variants/g%02d.png'%frame)
    bpy.ops.render.render(write_still=True)
