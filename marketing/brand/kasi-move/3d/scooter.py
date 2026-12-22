import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit import *; import kmark
A=dict(x.split('=') for x in sys.argv[sys.argv.index('--')+1:])
reset(); s=setup(int(A.get('w',1100)),int(A.get('h',900)),int(A.get('n',96)),.34)
root=bpy.data.objects.new('scooter',None); s.collection.objects.link(root)
body=mat('paint','cream',.28,coat=.8); green=mat('green','brand',.3,coat=.6); live=mat('live','live',.35,coat=.4)
ink=mat('rubber','ink',.62); seat=mat('seat','#22262A',.5); chrome=mat('chrome','#D5D9DA',.18,1); dark=mat('plastic','#2A2F33',.42); glass=mat('lamp','#FFE9A8',.12,emit=.75); amber=mat('amber','spark',.3,coat=.6)
FX,RX,WZ=-.70,.60,.262
def wheel(x):
    e=bpy.data.objects.new('wheel',None); s.collection.objects.link(e); e.location=(x,0,WZ); e.parent=root
    lathe('tyre',[(.165,-.045),(.185,-.066),(.225,-.070),(.248,-.052),(.260,-.02),(.262,0),(.260,.02),(.248,.052),(.225,.070),(.185,.066),(.165,.045)],ink,parent=e)
    lathe('rim',[(.0,-.03),(.045,-.045),(.06,-.022),(.12,-.012),(.150,-.05),(.170,-.05),(.170,.05),(.150,.05),(.12,.012),(.06,.022),(.045,.045),(0,.03)],body,parent=e)
    for i in range(5):
        a=2*math.pi*i/5
        for y in(-.017,.017): ball('hole',(.095*math.cos(a),y,.095*math.sin(a)),(.022,.006,.022),dark,e)
    lathe('hub',[(0,-.062),(.026,-.06),(.03,-.04),(.03,.04),(.026,.06),(0,.062)],chrome,parent=e); return e
wheels=[wheel(FX),wheel(RX)]
# front fender hugging the wheel
F=[]
for i in range(15):
    a=math.radians(28+i*(172-28)/14); t=i/14; w=.105*math.sin(math.pi*(.10+.80*t))**.45
    F.append(((FX+.300*math.cos(a),0,WZ+.300*math.sin(a)),w,.030,math.degrees(a)-90,2.6))
loft('fender',F,body,parent=root)
for y in(-.092,.092): tube('fork',[(FX,y,WZ),(-.655,y*.95,.47)],.021,chrome,root); ball('axle',(FX,y*1.05,WZ),(.03,.016,.03),chrome,root)
# steering column / nose, leg shield, floor, rear body
loft('nose',[((-.655,0,.50),.055,.05,-68,2.2),((-.628,0,.58),.085,.068,-70,2.3),((-.590,0,.70),.092,.070,-72,2.4),((-.552,0,.82),.082,.062,-73,2.4),((-.52,0,.92),.066,.055,-74,2.2)],body,parent=root)
loft('shield',[((-.32,0,.235),.15,.028,-30,3),((-.40,0,.27),.17,.028,-52,3),((-.455,0,.36),.19,.028,-70,3),((-.480,0,.50),.215,.028,-78,3),((-.488,0,.66),.225,.028,-80,3),((-.480,0,.80),.20,.028,-84,3),((-.470,0,.885),.14,.024,-88,2.6),((-.467,0,.905),.09,.015,-88,2.4)],body,parent=root)
tube('trim',[(-.500,-.227,.46),(-.503,-.234,.58),(-.500,-.232,.70),(-.492,-.205,.82),(-.482,-.14,.90),(-.478,0,.925),(-.482,.14,.90),(-.492,.205,.82),(-.500,.232,.70),(-.503,.234,.58),(-.500,.227,.46)],.011,chrome,root,True)
loft('floor',[((-.40,0,.245),.16,.03,0,4),((-.25,0,.225),.185,.032,0,4),((-.02,0,.225),.185,.034,0,4),((.12,0,.24),.17,.05,0,4),((.2,0,.27),.15,.06,0,4)],body,parent=root)
for i in range(4): box('grip',(-.17,-.11+i*.073,.268),(.30,.028,.012),ink,.005,root,3)
loft('rear',[((.055,0,.40),.10,.13,-8,3),((.08,0,.42),.135,.19,-8,3),((.16,0,.445),.165,.215,-4,2.8),((.30,0,.46),.190,.215,0,2.6),((.46,0,.475),.205,.205,0,2.4),((.62,0,.495),.200,.180,2,2.3),((.78,0,.53),.170,.135,5,2.2),((.90,0,.565),.120,.085,8,2.1),((.965,0,.585),.06,.04,10,2)],body,sub=1,parent=root)
for y in(-1,1):
    loft('cowl',[((.20,y*.150,.43),.03,.05,0,2.2),((.27,y*.170,.435),.05,.105,0,2.3),((.40,y*.185,.445),.062,.140,0,2.4),((.56,y*.185,.465),.060,.140,2,2.4),((.72,y*.165,.500),.048,.105,5,2.3),((.83,y*.140,.53),.028,.05,8,2.2)],green,parent=root)
    tube('cowltrim',[(.27,y*.232,.47),(.40,y*.252,.485),(.56,y*.250,.505),(.71,y*.217,.535)],.0085,live,root,True)
loft('seat',[((.075,0,.665),.05,.022,0,2.4),((.11,0,.680),.105,.042,0,2.6),((.22,0,.695),.140,.052,0,2.8),((.38,0,.700),.155,.056,0,2.8),((.50,0,.712),.158,.060,0,2.8),((.60,0,.725),.150,.056,0,2.8),((.64,0,.728),.12,.04,0,2.6)],seat,parent=root)
tube('piping',[(.10,-.112,.658),(.22,-.146,.664),(.38,-.160,.668),(.52,-.162,.676),(.62,-.140,.690)],.007,live,root,True)
# headset, lamp, bars
ball('headset',(-.520,0,.985),(.105,.118,.092),green,root)
for i in range(4): box('vent',(-.690+i*.012,0,.635+i*.034),(.02,.075-.006*i,.011),dark,.004,root,3)
lamp=bpy.data.objects.new('lampset',None); s.collection.objects.link(lamp); lamp.parent=root; lamp.location=(-.600,0,.985); lamp.scale=(1.18,)*3; lamp.rotation_euler=(0,math.radians(-6),0)
lathe('lampring',[(.0,-.030),(.066,-.030),(.078,-.022),(.080,0),(.074,.04),(0,.04)],chrome,axis='X',parent=lamp); ball('lampglass',(-.026,0,0),(.022,.062,.062),glass,lamp)
tube('bar',[(-.38,-.325,1.02),(-.43,-.25,1.03),(-.49,-.12,1.015),(-.50,0,1.01),(-.49,.12,1.015),(-.43,.25,1.03),(-.38,.325,1.02)],.017,chrome,root,True)
for y in(-1,1):
    tube('handgrip',[(-.445,y*.225,1.031),(-.372,y*.338,1.019)],.026,ink,root); ball('bulb',(-.370,y*.341,1.0187),.027,ink,root)
    tube('lever',[(-.49,y*.17,1.015),(-.50,y*.23,1.005),(-.455,y*.31,.995)],.008,chrome,root,True)
    tube('mirrorstem',[(-.465,y*.165,1.02),(-.47,y*.205,1.11),(-.455,y*.255,1.175)],.008,chrome,root,True)
    ball('mirror',(-.450,y*.275,1.205),(.020,.060,.045),dark,root)
    ball('blinker',(-.525,y*.155,.79),(.016,.032,.018),amber,root)
# rack and delivery box
for y in(-.13,.13): tube('rack',[(.40,y,.755),(.92,y,.755)],.013,chrome,root); tube('strut',[(.84,y*.8,.60),(.86,y,.755)],.013,chrome,root)
for x in(.48,.66,.84): tube('rackx',[(x,-.13,.755),(x,.13,.755)],.011,chrome,root)
BX,BZ,BS=.665,1.005,.47
box('crate',(BX,0,BZ),(BS,BS,BS),green,.045,root); box('lid',(BX,0,BZ+BS/2+.012),(BS+.03,BS+.03,.075),mat('lid','forest',.35,coat=.5),.03,root)
box('band',(BX,0,BZ+BS/2-.045),(BS+.008,BS+.008,.022),live,.004,root,3); box('latch',(BX-BS/2-.008,0,BZ+BS/2-.055),(.03,.09,.07),dark,.012,root)
def badge(loc,rot,size):
    e=bpy.data.objects.new('badge',None); s.collection.objects.link(e); e.parent=root; e.location=loc; e.rotation_euler=rot; e.scale=(size,size,size*.35)
    kmark.build(e,rings=False,emit=.9)
badge((BX,-BS/2-.004,BZ-.03),(math.pi/2,0,0),.047); badge((BX-BS/2-.004,0,BZ-.05),(math.pi/2,0,-math.pi/2),.040)
tube('stand',[(.18,-.12,.24),(.24,-.20,.02)],.012,dark,root)
if A.get('shadow','0')=='1':
    bpy.ops.mesh.primitive_plane_add(size=14); bpy.context.object.is_shadow_catcher=True
ang=math.radians(float(A.get('yaw',-52))); R=6.2
camera((-R*math.cos(ang)+.06,R*math.sin(ang),1.75),(.0,0,.63),float(A.get('lens',98)))
area((-2.2,-3.2,3.6),(0,0,.6),2.6,165,'#FFF4E4'); area((-3.6,1.6,1.8),(0,0,.6),1.8,60,'#E6F5EE'); area((2.4,2.6,2.6),(0,0,.8),1.4,170,'#FFFFFF'); area((1.8,-3.4,1.0),(.3,0,.6),2.0,16,'#DDF5E9')
if 'frames' in A:
    N=int(A['frames'])
    for i in range(N):
        t=i/N
        for w in wheels: w.rotation_euler=(0,-2*math.pi*t*2/5,0)
        root.location.z=.010*math.sin(2*math.pi*t); root.rotation_euler=(0,math.radians(.5)*math.sin(2*math.pi*t+1),0)
        still(f"{A['out']}{i:03d}.png")
else: still(A['out'])
