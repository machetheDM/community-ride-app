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
def ring(w,d,z,r=.0,n=6):
    """a rounded rectangle at one height, for tubs and rims"""
    p=[]
    for sx,sy,a0 in((1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)):
        for i in range(n+1): a=math.radians(a0+90*i/n); p.append((sx*(w/2-r)+r*math.cos(a),sy*(d/2-r)+r*math.sin(a),z))
    return p
def tub(name,rows,m,th=.035):
    """an open tub: rounded rectangles stacked from the floor up"""
    v=[];f=[];n=len(rows[0])
    for q in rows: v+=q
    for k in range(len(rows)-1):
        for i in range(n): j=(i+1)%n; f.append((k*n+i,k*n+j,(k+1)*n+j,(k+1)*n+i))
    f.append(tuple(range(n))[::-1]); o=mesh(name,v,f,m); mod(o,'SOLIDIFY',thickness=th,offset=-1); mod(o,'EDGE_SPLIT',split_angle=math.radians(40)); return o
def basket():
    """the Errand Agent's basket, full"""
    PL=mat('plastic','brand',.35,coat=.5); LV=mat('live','live',.35,coat=.4); SL=mat('slot','deep',.8); HD=mat('handle','#23282B',.45,coat=.3)
    MK=mat('milk','white',.4); BL=mat('milkb','brand',.4); CR=mat('crust','#B8692B',.6); GR=mat('leafy','#3E8E3A',.5); GD=mat('leafy2','#2C7434',.5); RD=mat('tomato','#D8402F',.25,coat=.7); OR=mat('orange','#F08A1C',.45); KR=mat('maize','#F1E6CC',.75); YL=mat('mzb','spark',.5)
    w,d,h=1.30,.86,.68
    tub('tub',[ring(w*(.86+.14*t),d*(.86+.14*t),h*t,.10) for t in(0,.02,.25,.5,.75,1)],PL)
    for z,r,m in((h,.036,LV),(h*.80,.014,PL)): k=.86+.14*z/h; q=ring(w*k+.02,d*k+.02,z,.11); tube('rim',q+q[:2],r,m)
    for x in(-.50,-.39,.39,.50):
        for z in(.20,.36): o=box('slot',(x*(.86+.14*z/h),-d/2*(.86+.14*z/h)-.001,z),(.055,.012,.105),SL,.02); rot(o,8)
    for y in(-.26,-.09,.09,.26):
        for z in(.20,.36):
            for s in(-1,1): o=box('slot',(s*(w/2*(.86+.14*z/h)+.001),y*.95,z),(.012,.075,.105),SL,.02); rot(o,0,s*8)
    mark((0,-d/2*.945-.012,.34),.062)
    box('fill',(0,0,h-.10),(w-.12,d-.12,.05),SL,.02)
    b=loft('loaf',[((-.24,0,0),.10,.10,0,2.6),((-.21,0,0),.17,.15,0,2.8),((.0,0,0),.19,.17,0,2.8),((.5,0,0),.19,.17,0,2.8),((.72,0,0),.17,.15,0,2.8),((.76,0,0),.10,.10,0,2.6)],CR,24,2); b.location=(.36,.06,.74); rot(b,0,-66,0); b.scale=(.92,)*3
    for i in range(4): s=ball('slash',(.445+.052*i,-.115,.86+.125*i),(.115,.022,.034),mat('crumb','#F0CF93',.7)); rot(s,0,-20,0)
    box('milk',(-.02,.14,.90),(.28,.26,.60),MK,.02); box('milkband',(-.02,.14,.96),(.286,.266,.19),BL,.02)
    mesh('gable',[(-.16,.01,1.19),(.12,.01,1.19),(.12,.27,1.19),(-.16,.27,1.19),(-.16,.14,1.33),(.12,.14,1.33)],[(0,1,5,4),(2,3,4,5),(0,4,3),(1,2,5)],MK,None,False); box('fin',(-.02,.14,1.36),(.28,.025,.085),MK,.008)
    o=box('maize',(-.36,.12,.86),(.34,.24,.52),KR,.05); rot(o,0,-6,0); o=box('mzb',(-.36,-.004,.86),(.30,.012,.17),YL,.02); rot(o,0,-6,0)
    for c,s,r in(((-.50,-.14,.62),.46,(14,-26,20)),((-.40,-.20,.62),.50,(26,-8,-10)),((-.28,-.22,.62),.42,(30,14,-24)),((-.56,-.02,.62),.42,(4,-36,40))): leaf(c,s,GR if r[0]!=14 else GD,*r)
    ball('tom',(-.06,-.21,.79),(.145,.145,.125),RD); ball('tom2',(.17,-.25,.76),(.135,.135,.118),RD); ball('or',(.10,-.08,.86),(.135,.135,.13),OR)
    # both handles folded down on the rim, clear of the mark
    for q in(-1,1): tube('hand',[(-.52,q*.40,h+.03),(-.50,q*.44,h+.06),(-.38,q*.455,h+.07),(.38,q*.455,h+.07),(.50,q*.44,h+.06),(.52,q*.40,h+.03)],.027,HD,None,True)
    return dict(yaw=-66,elev=21)
def pharmacybag():
    """sealed at the pharmacy: a folded white bag, a seal over the fold, the slip inside"""
    W=mat('pouch','white',.62); G=mat('cross','brand',.35,coat=.4); LV=mat('live','live',.35,coat=.3); SP=mat('slip','#FBF8F0',.8); LN=mat('ln','#B9C2BD',.8); FD=mat('fold','#EDEFEB',.7)
    sack((0,0,0),(1.12,.56,1.22),W,1.0,zig=False); box('fold',(0,0,1.20),(1.11,.50,.18),W,.06)
    o=box('flap',(0,-.292,1.10),(1.13,.022,.36),FD,.012); rot(o,3)
    box('tape',(0,-.313,1.02),(.24,.012,.46),LV,.02); box('tapet',(0,-.10,1.295),(.24,.42,.012),LV,.01)
    lathe('seal',[(0,-.02),(.185,-.02),(.19,-.005),(.185,.012),(0,.015)],G,(0,-.335,.93),'Y',64); torus('sealr',.150,.008,LV,(0,-.352,.93),'Y'); mark((.004,-.352,.93),.030)
    shape('cr',[[(-.078,-.23),(.078,-.23),(.078,-.078),(.23,-.078),(.23,.078),(.078,.078),(.078,.23),(-.078,.23),(-.078,.078),(-.23,.078),(-.23,-.078),(-.078,-.078)]],G,.012,.012,None,(0,-.288,.40)).rotation_euler=(math.pi/2,0,0)
    e=bpy.data.objects.new('slip',None); bpy.context.scene.collection.objects.link(e); box('sp',(0,0,0),(.42,.014,.62),SP,.006,e)
    for i,l in enumerate((.28,.22,.28,.16)): box('sl',(-.03-(.28-l)/2,-.010,.20-.085*i),(l,.006,.026),LN,.002,e)
    box('stot',(.02,-.010,-.20),(.30,.006,.05),G,.002,e); e.location=(.60,-.44,.30); rot(e,-14,4,-16)
    return dict(yaw=-64,elev=14)
def parcel():
    KR=mat('card','#C99A62',.8); KD=mat('cardd','#AE7F49',.85); TP=mat('tape','brand',.35,coat=.5); LV=mat('live','live',.35); WH=mat('label','#FBF8F0',.7); LN=mat('ln','#B9C2BD',.8)
    box('big',(0,0,.42),(1.30,1.0,.84),KR,.022); box('seam',(0,0,.842),(1.27,.012,.006),KD,.002)
    box('tt',(0,0,.846),(1.306,.20,.010),TP,.004);
    for s in(-1,1): box('ts',(s*.6535,0,.70),(.010,.20,.30),TP,.004)
    mark((-.22,-.508,.42),.080)
    box('lab',(.36,-.504,.30),(.40,.010,.30),WH,.01);
    for i,l in enumerate((.28,.20,.24)): box('ln',(.36-(.28-l)/2,-.511,.385-.07*i),(l,.004,.026),LN,.002)
    box('lb',(.36,-.511,.185),(.30,.004,.03),LV,.002)
    o=box('small',(-.20,.12,1.10),(.66,.54,.50),KR,.02); rot(o,0,0,14)
    e=bpy.data.objects.new('st',None); bpy.context.scene.collection.objects.link(e); e.location=(-.20,.12,1.10); rot(e,0,0,14)
    box('r1',(0,0,0),(.10,.552,.512),LV,.02,e); box('r2',(0,0,0),(.672,.10,.512),LV,.02,e)
    for s in(-1,1): torus('bow',.095,.026,LV,(s*.095,0,.31),'Y',e)
    ball('knot',(0,0,.285),(.050,.044,.044),LV,e)
    return dict(yaw=-60,elev=22)
def stage():
    """an evening at a hall: a stage, two speakers, lights and a string of flags"""
    DK=mat('floor','#14553F',.45,coat=.4); SD=mat('side','deep',.6); LV=mat('live','live',.35,emit=.5); TR=mat('truss','#AEB6B6',.3,.7); SP=mat('spk','ink',.5); CN=mat('cone','#3B4246',.45); CR=mat('ring','#8D9696',.35,.6); LT=mat('lamp','#FFE9A8',.4,emit=2.2); MC=mat('mic','#23282B',.4,.3); CU=mat('curt','brand',.75)
    box('floor',(0,0,.15),(2.20,1.20,.30),SD,.03); box('top',(0,0,.31),(2.22,1.22,.035),DK,.012); box('edge',(0,-.612,.235),(2.16,.014,.030),LV,.006)
    for i,z in enumerate((.10,.0)): box('step',(0,-.70-.15*i,z/2+.05),(.62,.16,.10+z),SD,.012); box('stept',(0,-.70-.15*i,z+.105),(.62,.16,.016),DK,.006)
    n=54; v=[];f=[]
    for i in range(n+1):
        x=-.96+1.92*i/n; y=.52+.045*math.sin(i*1.35)
        v+=[(x,y,.33),(x,y,1.52)]
    for i in range(n): f.append((2*i,2*i+2,2*i+3,2*i+1))
    c=mesh('curtain',v,f,CU); mod(c,'SOLIDIFY',thickness=.02); mod(c,'SUBSURF',levels=1,render_levels=2)
    mark((0,.445,.90),.080)
    for s in(-1,1):
        for a,b in((-.04,-.04),(.04,-.04),(.04,.04),(-.04,.04)): tube('post',[(s*1.04+a,.44+b,.32),(s*1.04+a,.44+b,1.74)],.014,TR)
        for k in range(9): z=.38+.15*k; tube('br',[(s*1.04-.04,.40,z),(s*1.04+.04,.40,z+.15)],.009,TR)
    for b,z in((-.04,1.62),(.04,1.62),(-.04,1.72),(.04,1.72)): tube('beam',[(-1.10,.44+b,z),(1.10,.44+b,z)],.014,TR)
    for k in range(14): x=-1.02+.146*k; tube('bb',[(x,.40,1.62 if k%2 else 1.72),(x+.146,.40,1.72 if k%2 else 1.62)],.009,TR)
    for x,t in((-.66,18),(-.22,6),(.22,-6),(.66,-18)):
        e=bpy.data.objects.new('l',None); bpy.context.scene.collection.objects.link(e); lathe('can',[(0,0),(.055,0),(.085,-.20),(.072,-.20),(.045,-.03),(0,-.03)],SP,(0,0,0),'Z',36,e); lathe('lamp',[(0,-.185),(.072,-.185),(.072,-.175),(0,-.175)],LT,(0,0,0),'Z',36,e); e.location=(x,.36,1.62); rot(e,-34,t,0); e.scale=(1.15,)*3
    for s in(-1,1):
        x=s*.88; box('spk',(x,-.14,.68),(.36,.34,.70),SP,.03)
        for z,r in((.54,.135),(.84,.085)): lathe('cone',[(0,.03),(r*.35,.02),(r*.9,-.012),(r,-.012),(r,.03)],CN,(x,-.314,z),'Y',40); torus('cr',r,.012,CR,(x,-.322,z),'Y')
    tube('ms',[(0,-.20,.33),(0,-.20,.92)],.014,TR); lathe('mb',[(0,0),(.13,0),(.12,.022),(0,.03)],MC,(0,-.20,.328),'Z',40); tube('mh',[(0,-.20,.90),(0,-.27,1.0)],.024,MC); ball('mg',(0,-.285,1.02),(.045,.045,.05),mat('grille','#C4CCCC',.35,.6))
    P=[(-1.06+2.12*i/11,.34,1.60-.20*math.sin(math.pi*i/11)) for i in range(12)]; tube('str',P,.007,mat('rope','cream',.7))
    cols=[mat('f%d'%i,q,.7) for i,q in enumerate(('live','cream','spark'))]
    for i in range(11): a,b=Vector(P[i]),Vector(P[i+1]); mid=(a+b)/2; o=mesh('flag',[tuple(a+(b-a)*.12),tuple(b-(b-a)*.12),(mid.x,mid.y-.02,mid.z-.16)],[(0,1,2)],cols[i%3],None,False); mod(o,'SOLIDIFY',thickness=.008)
    return dict(yaw=-72,elev=13)
def cash():
    """notes and coins of no country: no figures, faces or animals, only the app's colours"""
    ed=mat('noted','#0B6B4B',.6); NT=mat('note','#CFE7DA',.7); LV=mat('live','live',.5); GO=mat('coin','spark',.25,.55,.6); GD=mat('coind','#D9A800',.35,.6)
    def note(x,y,z,r,t=0,bend=0,parent=None):
        e=bpy.data.objects.new('n',None); bpy.context.scene.collection.objects.link(e); e.location=(x,y,z); rot(e,t,bend,r)
        box('nb',(0,0,0),(1.36,.68,.016),ed,.006,e); box('ni',(0,0,.007),(1.28,.60,.010),NT,.003,e); box('nl',(0,0,.010),(1.18,.50,.008),ed,.003,e); box('nk',(0,0,.012),(1.15,.47,.008),NT,.003,e)
        lathe('no',[(0,0),(.165,0),(.165,.018),(0,.018)],LV,(0,0,.004),'Z',56,e); lathe('nq',[(0,0),(.125,0),(.125,.021),(0,.021)],NT,(0,0,.004),'Z',56,e); torus('nr',.075,.012,ed,(0,0,.024),'Z',e)
        for s in(-1,1): box('nc',(s*.42,0,.014),(.14,.06,.010),LV,.003,e)
        return e
    for x,y,z,q in((-.06,.10,.012,-20),(.06,.14,.036,8),(.02,-.02,.060,-6),(.16,.12,.084,24),(-.04,-.04,.110,-11)): note(x,y,z,q)
    def coin(c,r=.17,rx=0,ry=0,rz=0):
        q=bpy.data.objects.new('c',None); bpy.context.scene.collection.objects.link(q); lathe('co',[(0,-.022),(r,-.022),(r+.008,-.012),(r+.008,.012),(r,.022),(r*.86,.022),(r*.84,.012),(0,.012)],GO,(0,0,0),'Z',64,q); torus('ci',r*.52,.010,GD,(0,0,.014),'Z',q); q.location=c; rot(q,rx,ry,rz)
    for i in range(3): coin((.52+.012*math.sin(i*2),-.42+.010*math.cos(i*3),.150+.046*i))
    coin((.14,-.50,.150)); coin((.82,-.16,.150),.15)
    return dict(yaw=-66,elev=32)
def shoplist():
    """the list on a clipboard: three lines ticked, one to go"""
    BR=mat('board','brand',.4,coat=.5); PP=mat('paper','#FBF8F0',.8); TK=mat('tick','live',.35,coat=.3); LN=mat('ln','#B9C2BD',.8); CL=mat('clip','#C2CACA',.25,.85); BX=mat('bx','#8C9A93',.6); PC=mat('pencil','spark',.35,coat=.6); WD=mat('wood','#E7C08C',.7); PT=mat('lead','ink',.5); ER=mat('er','#E88C86',.6); FR=mat('fer','#C2CACA',.25,.85)
    e=bpy.data.objects.new('cb',None); bpy.context.scene.collection.objects.link(e)
    box('board',(0,0,0),(1.10,.055,1.46),BR,.05,e); box('p2',(.012,-.034,-.055),(.94,.010,1.22),mat('paper2','#E6E2D6',.8),.006,e); box('paper',(0,-.044,-.045),(.94,.010,1.22),PP,.006,e)
    lathe('clr',[(0,0),(.10,0),(.10,.03),(0,.03)],CL,(0,-.075,.735),'Y',40,e); box('clip',(0,-.062,.66),(.46,.055,.13),CL,.03,e); box('clip2',(0,-.078,.60),(.52,.030,.045),CL,.015,e)
    for i,l in enumerate((.46,.36,.42,.30)):
        z=.34-.235*i; box('bx',(-.30,-.052,z),(.145,.012,.145),BX,.02,e); box('bi',(-.30,-.056,z),(.112,.012,.112),PP,.012,e); box('ln',(-.13+l/2,-.053,z),(l,.012,.055),LN,.02,e)
        if i<3: tube('tk',[(-.365,-.075,z+.005),(-.31,-.075,z-.055),(-.20,-.075,z+.095)],.026,TK,e)
    rot(e,-13,0,6); e.location=(0,0,.74)
    p=bpy.data.objects.new('pen',None); bpy.context.scene.collection.objects.link(p); lathe('pb',[(0,0),(.055,0),(.055,.86),(0,.86)],PC,(0,0,0),'X',6,p); lathe('pw',[(0,-.001),(.054,-.001),(.018,-.13),(0,-.13)],WD,(0,0,0),'X',24,p); lathe('pl',[(0,-.12),(.020,-.125),(0,-.175)],PT,(0,0,0),'X',24,p); lathe('pf',[(0,.86),(.058,.86),(.058,.94),(0,.94)],FR,(0,0,0),'X',32,p); lathe('pe',[(0,.94),(.052,.94),(.048,1.02),(0,1.03)],ER,(0,0,0),'X',32,p)
    p.location=(.22,-.34,.40); rot(p,0,-58,-12)
    return dict(yaw=-66,elev=10)
for k in A['which'].split(','):
    reset(); setup(int(A.get('w',252)),int(A.get('h',180)),int(A.get('n',48)),.45); v=globals()[k](); lights(1.0); fit(float(A.get('yaw',v['yaw'])),float(A.get('elev',v['elev'])),pad=1.03); still(f"{A['out']}{k}.png"); print('DONE',k)
