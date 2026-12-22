import sys,os,random; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit import *; import kmark
A=dict(x.split('=') for x in sys.argv[sys.argv.index('--')+1:])
def rot(o,x=0,y=0,z=0): o.rotation_euler=(math.radians(x),math.radians(y),math.radians(z)); return o
def mark(loc,k,rotz=0,emit=.6):
    e=bpy.data.objects.new('mark',None); bpy.context.scene.collection.objects.link(e); e.rotation_euler=(math.pi/2,0,math.radians(rotz)); e.location=loc; e.scale=(k,k,k*.6); kmark.build(e,rings=False,emit=emit)
def leaf(c,size,m,rx,ry,rz):
    v=[];f=[];n=10
    for i in range(n+1):
        t=i/n; w=.42*math.sin(math.pi*min(1,t*.93+.05))**.8
        for j in range(7): q=(j-3)/3; v.append((q*w,.16*abs(q)-.10*math.sin(t*3)+.03*math.sin(t*22+j)*abs(q),t*1.15))
    for i in range(n):
        for j in range(6): k=i*7+j; f.append((k,k+1,k+8,k+7))
    o=mesh('leaf',v,f,m); o.location=c; o.scale=(size,)*3; rot(o,rx,ry,rz); mod(o,'SOLIDIFY',thickness=.03); mod(o,'SUBSURF',levels=1,render_levels=2); return o
def sack(c,sz,m,top=1.04,th=.012,inner=None,zig=True):
    """an open-topped paper bag: walls with folded sides, the top edge cut in small teeth"""
    w,d,h=sz; ring=[(-w/2,-d/2),(0,-d/2),(w/2,-d/2),(w/2-.05*w,0),(w/2,d/2),(0,d/2),(-w/2,d/2),(-w/2+.05*w,0)]; P=[]
    for a,b in zip(ring,ring[1:]+ring[:1]):
        for i in range(8): P.append((a[0]+(b[0]-a[0])*i/8,a[1]+(b[1]-a[1])*i/8))
    v=[];f=[];n=len(P);H=6
    for k in range(H+1):
        for i,(x,y) in enumerate(P):
            s=1+(top-1)*k/H; v.append((x*s,y*s,h*k/H+(.02*h*(i%2) if zig and k==H else 0)+(.0 if k else 0)))
    for k in range(H):
        for i in range(n): j=(i+1)%n; f.append((k*n+i,k*n+j,(k+1)*n+j,(k+1)*n+i))
    f.append(tuple(range(n))[::-1]); o=mesh('sack',v,f,m,None,False); o.location=c; mod(o,'SOLIDIFY',thickness=th,offset=-1); return o
def grocery():
    KR=mat('kraft','#C99A62',.8); GR=mat('leafy','#3E8E3A',.5); GD=mat('leafy2','#2C7434',.5); RD=mat('tomato','#D8402F',.25,coat=.7); CR=mat('crust','#B8692B',.6); MK=mat('milk','white',.4); BL=mat('milkb','brand',.4); OR=mat('orange','#F08A1C',.45); ST=mat('stem','#3B6B2C',.6)
    sack((0,0,0),(1.05,.68,1.12),KR); box('back',(0,.02,.50),(.98,.60,.9),mat('shade','#7A5730',.9),.02)
    mark((0,-.352,.50),.082)
    b=loft('loaf',[((-.24,.10,0),.10,.10,0,2.6),((-.21,.10,0),.17,.15,0,2.8),((.0,.10,0),.19,.17,0,2.8),((.5,.10,0),.19,.17,0,2.8),((.72,.10,0),.17,.15,0,2.8),((.76,.10,0),.10,.10,0,2.6)],CR,24,2); b.location=(.20,.02,1.0); rot(b,0,-76,0)
    for i in range(4): s=ball('slash',(.0,0,0),(.13,.022,.035),mat('crumb','#F0CF93',.7)); s.location=(.225+.035*i,-.085,1.17+.145*i); rot(s,0,-28,0)
    box('milk',(-.12,.12,1.15),(.30,.28,.62),MK,.02); box('milkband',(-.12,.12,1.22),(.306,.286,.20),BL,.02)
    mesh('gable',[(-.27,-.02,1.45),(.03,-.02,1.45),(.03,.26,1.45),(-.27,.26,1.45),(-.27,.12,1.60),(.03,.12,1.60)],[(0,1,5,4),(2,3,4,5),(0,4,3),(1,2,5)],MK,None,False); box('fin',(-.12,.12,1.635),(.30,.025,.09),MK,.008)
    for c,s,r in(((-.40,-.02,.98),.52,(4,-24,20)),((-.36,.08,1.0),.60,(-6,-12,-15)),((-.44,-.14,.96),.46,(20,-34,30)),((-.30,-.16,.98),.42,(24,-8,-10))): leaf(c,s,GR if r[0]!=4 else GD,*r)
    ball('tom',(-.08,-.18,1.17),(.155,.155,.135),RD); ball('or',(.20,-.20,1.15),(.145,.145,.14),OR)
    for i in range(5): a=i*1.257; q=ball('sep',(-.08+.05*math.cos(a),-.18+.05*math.sin(a),1.30),(.05,.018,.010),ST); rot(q,0,12,math.degrees(a))
    return dict(yaw=-66,elev=12)
def food():
    """a kota: a quarter loaf, hollowed and packed"""
    CR=mat('crust','#B4622A',.55,coat=.15); CB=mat('crumb','#F6DFB0',.85); CH=mat('chip','#F2B93B',.55,coat=.15); CZ=mat('cheese','#FFC02A',.55,coat=.1); PL=mat('polony','#E88C86',.4,coat=.3); GR=mat('lett','#58A63C',.45,coat=.2); RD=mat('tom','#D63A2A',.25,coat=.6); PP=mat('paper','#FBF8F0',.8); GN=mat('paperg','brand',.7)
    w,d,h=1.0,.92,.80
    box('crustb',(0,0,h/2),(w,d,h),CR,.085,seg=6); box('crumb',(0,0,h-.02),(w-.09,d-.09,.10),CB,.035); 
    box('hole',(0,0,h+.012),(w-.32,d-.32,.05),mat('hole','#7A3E1C',.9),.02)
    box('polony',(-.05,-.26,h+.085),(.66,.40,.045),PL,.02); lathe('pol1',[(0,-.022),(.29,-.022),(.29,.022),(0,.022)],PL,(-.20,-.17,h+.10),'Z',48); lathe('pol2',[(0,-.022),(.27,-.022),(.27,.022),(0,.022)],PL,(.20,-.12,h+.125),'Z',48)
    q=[]
    n=12; v=[];f=[]; W=.74
    for i in range(n+1):
        for j in range(n+1):
            x=(i/n-.5)*W; y=(j/n-.5)*W; X=x*.707-y*.707; Y=x*.707+y*.707; e=max(0,-(Y+.30)); z=-1.5*e if e else 0; v.append((X,Y+e*.75,z+.012*math.sin(9*X)))
    for i in range(n):
        for j in range(n): k=i*(n+1)+j; f.append((k,k+n+1,k+n+2,k+1))
    c=mesh('cheese',v,f,CZ); c.location=(.02,-.12,h+.165); mod(c,'SOLIDIFY',thickness=.03); mod(c,'SUBSURF',levels=1,render_levels=2)
    for x,y,s,r in((-.36,-.20,.40,(74,0,38)),(.36,-.18,.42,(74,0,-36)),(-.40,.12,.42,(66,0,80)),(.42,.14,.40,(66,0,-82))): leaf((x*.55,y*.4,h+.11),s,GR,*r)
    random.seed(4)
    for i in range(30):
        a=random.uniform(-math.pi,math.pi); k=random.uniform(.05,.34); o=box('chip',(k*math.cos(a),.10+k*.75*math.sin(a),h+.21+random.uniform(-.03,.09)),(.082,.082,random.uniform(.34,.50)),CH,.014,seg=3); rot(o,random.uniform(-48,30),random.uniform(-52,52),random.uniform(0,90))
    for x,y in((-.20,-.27),(.10,-.31)): lathe('tom',[(0,-.02),(.125,-.02),(.14,0),(.125,.02),(0,.02)],RD,(x,y,h+.215),'Z',40)
    box('sheet',(0,0,.0),(1.62,1.42,.02),PP,.008); rot(bpy.data.objects['sheet'],0,0,9)
    # wrapper: a paper band round the bread with our mark
    box('wrap',(0,0,.22),(w+.035,d+.035,.40),GN,.06,seg=6); box('wrapl',(0,0,.41),(w+.050,d+.050,.045),mat('live','live',.35),.022); mark((0,-d/2-.022,.20),.043)
    return dict(yaw=-62,elev=27)
def pharmacy():
    W=mat('pouch','white',.6); G=mat('cross','brand',.35,coat=.4); AM=mat('amber','#8A4310',.12,coat=.9); LB=mat('label','cream',.6); CP=mat('cap','white',.4); LV=mat('live','live',.35); SV=mat('silver','#D9DEDE',.3,.3); BL=mat('scr','#24292C',.3)
    sack((-.16,.12,0),(.98,.50,1.20),W,1.0,zig=False); box('fold',(-.16,.12,1.17),(.97,.44,.16),W,.05); box('flap',(-.16,-.155,1.08),(1.0,.022,.26),W,.01); lathe('seal',[(0,-.02),(.085,-.02),(.085,.01),(0,.015)],LV,(-.16,-.168,.98),'Y',40)
    shape('cr',[[(-.078,-.23),(.078,-.23),(.078,-.078),(.23,-.078),(.23,.078),(.078,.078),(.078,.23),(-.078,.23),(-.078,.078),(-.23,.078),(-.23,-.078),(-.078,-.078)]],G,.014,.014,None,(-.16,-.142,.50)).rotation_euler=(math.pi/2,0,0)
    c=(.52,-.24,0); lathe('bottle',[(0,0),(.20,0),(.225,.03),(.225,.50),(.20,.58),(.115,.65),(.105,.72),(0,.72)],AM,c,'Z',64); lathe('label',[(.2255,.12),(.232,.12),(.232,.42),(.2255,.42)],LB,c,'Z',64); lathe('stripe',[(.2325,.30),(.2345,.30),(.2345,.36),(.2325,.36)],G,c,'Z',64)
    lathe('cap',[(0,.68),(.135,.68),(.145,.70),(.145,.84),(.13,.86),(0,.86)],CP,c,'Z',64)
    for i in range(20): a=i*2*math.pi/20; tube('rib',[(c[0]+.145*math.cos(a),c[1]+.145*math.sin(a),.71),(c[0]+.145*math.cos(a),c[1]+.145*math.sin(a),.83)],.008,CP)
    e=bpy.data.objects.new('therm',None); bpy.context.scene.collection.objects.link(e); box('tb',(0,0,0),(.62,.13,.075),SV,.035,e); box('ts',(-.04,0,.036),(.20,.085,.014),BL,.008,e); box('td',(-.05,0,.044),(.12,.04,.006),LV,.002,e); box('tt',(.17,0,.036),(.07,.06,.02),G,.01,e); tube('tp',[(-.30,0,0),(-.48,0,0)],.024,mat('tip','#B9C0C0',.2,1),e); ball('te',(-.48,0,0),(.03,.024,.024),mat('tip','#B9C0C0',.2,1),e)
    e.location=(-.14,-.50,.04); rot(e,0,0,8)
    return dict(yaw=-68,elev=13)
def fashion():
    HT=mat('hat','#F1E6CC',.85); BD=mat('band','brand',.6); ST=mat('stitch','#B79F6E',.8); BG=mat('bag','brand',.5,coat=.3); RP=mat('rope','cream',.7); IN=mat('inner','forest',.9)
    sack((.28,.26,0),(.92,.40,1.05),BG,1.0,zig=False); box('tissue',(.28,.26,.98),(.86,.33,.05),mat('tis','spark',.8),.02)
    for y in(.045,.475): tube('rope',[(.05,y,1.02),(.06,y,1.22),(.16,y,1.40),(.40,y,1.40),(.50,y,1.22),(.51,y,1.02)],.017,RP,None,True)
    mark((.36,.052,.60),.075)
    e=bpy.data.objects.new('hat',None); bpy.context.scene.collection.objects.link(e)
    o=lathe('hat',[(0,.36),(.24,.36),(.285,.335),(.30,.29),(.335,.05),(.36,.02),(.56,-.13),(.575,-.15),(.555,-.155),(.34,-.01),(.31,.03),(.27,.28),(0,.325)],HT,(0,0,0),'Z',80,e); torus('piping',.292,.010,mat('pipe','#D9C79C',.8),(0,0,.325),'Z',e)
    lathe('band',[(.333,.075),(.343,.07),(.327,.165),(.318,.165)],BD,(0,0,0),'Z',80,e)
    for q,z in((.42,-.022),(.47,-.060),(.52,-.097)): torus('st',q,.0035,ST,(0,0,z),'Z',e)
    e.location=(-.30,-.38,.20); rot(e,9,-10,0); e.scale=(1.12,)*3
    return dict(yaw=-70,elev=17)
def hardware():
    TN=mat('tin','#CDD3D3',.22,.85); LB=mat('lab','brand',.4,coat=.4); PT=mat('paint','spark',.18,coat=.9); WD=mat('wood','#C98B4B',.55,coat=.3); ST=mat('steel','#A9B1B3',.25,.9); BR=mat('bris','#3A2A1E',.9); GR=mat('grip','ink',.6); LV=mat('live','live',.35)
    c=(.16,.12,0); lathe('tin',[(0,0),(.46,0),(.46,.92),(.43,.94),(.43,.88),(0,.86)],TN,c,'Z',72); lathe('lab',[(.461,.10),(.468,.10),(.468,.80),(.461,.80)],LB,c,'Z',72); lathe('ls',[(.4685,.66),(.471,.66),(.471,.72),(.4685,.72)],LV,c,'Z',72)
    for z in(.03,.90): torus('rim',.465,.022,TN,(c[0],c[1],z),'Z')
    lathe('pt',[(0,.80),(.43,.80),(.43,.905),(0,.905)],PT,c,'Z',72); torus('ptr',.452,.022,PT,(c[0],c[1],.935),'Z')
    for a,l in((-118,.34),(-104,.20),(-88,.42),(-72,.16),(-131,.14)):
        x,y=c[0]+.478*math.cos(math.radians(a)),c[1]+.478*math.sin(math.radians(a)); tube('drip',[(x,y,.94),(x,y,.94-l)],.030,PT); ball('dr',(x,y,.94-l),(.040,.036,.055),PT)
    tube('bail',[(c[0]-.47,c[1],.82),(c[0]-.50,c[1]+.10,1.12),(c[0]-.20,c[1]+.22,1.42),(c[0]+.20,c[1]+.22,1.42),(c[0]+.50,c[1]+.10,1.12),(c[0]+.47,c[1],.82)],.014,ST,None,True)
    # brush resting on the tin
    e=bpy.data.objects.new('brush',None); bpy.context.scene.collection.objects.link(e); loft('hd',[((-.02,0,0),.02,.03,0,2.4),((.03,0,0),.05,.045,0,2.6),((.30,0,0),.045,.036,0,2.4),((.44,0,0),.13,.045,0,3.4),((.52,0,0),.15,.045,0,4)],WD,20,2,e); box('fer',(.58,0,0),(.14,.32,.10),ST,.014,e); box('br',(.76,0,0),(.24,.30,.085),BR,.03,e); box('bp',(.88,0,0),(.14,.305,.092),PT,.035,e)
    e.location=(.86,-.02,1.62); rot(e,60,140,20)
    # hammer leaning at the front
    h=bpy.data.objects.new('hammer',None); bpy.context.scene.collection.objects.link(h); loft('hh',[((0,0,-.62),.045,.060,90,2.6),((0,0,-.55),.052,.070,90,2.6),((0,0,-.10),.044,.058,90,2.6),((0,0,.50),.036,.050,90,2.8)],WD,20,2,h); loft('gr',[((0,0,-.64),.050,.066,90,2.6),((0,0,-.60),.060,.076,90,2.6),((0,0,-.22),.054,.068,90,2.6),((0,0,-.20),.046,.060,90,2.6)],GR,20,2,h)
    box('eye',(0,0,.52),(.17,.12,.17),ST,.03,h); lathe('nk',[(0,0),(.070,0),(.070,.08),(.115,.10),(.115,.21),(.100,.225),(0,.225)],ST,(.07,0,.53),'X',40,h)
    for s in(-1,1): loft('claw',[((-.05,s*.030,.53),.034,.075,0,3),((-.15,s*.038,.535),.032,.060,8,3),((-.24,s*.050,.51),.028,.040,22,3),((-.31,s*.062,.465),.022,.014,34,3)],ST,16,2,h)
    h.location=(-.50,-.46,.62); rot(h,-14,-17,-14); h.scale=(1.12,)*3
    return dict(yaw=-70,elev=16)
for k in A['which'].split(','):
    reset(); setup(int(A.get('w',252)),int(A.get('h',180)),int(A.get('n',48)),.45); v=globals()[k](); lights(1.0); fit(float(A.get('yaw',v['yaw'])),float(A.get('elev',v['elev'])),pad=1.03); still(f"{A['out']}{k}.png"); print('DONE',k)
