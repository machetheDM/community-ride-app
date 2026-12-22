import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit import *; import kmark
A=dict(x.split('=') for x in sys.argv[sys.argv.index('--')+1:])
reset(); setup(int(A.get('w',660)),int(A.get('h',390)),int(A.get('n',48)),.40)
F=mat('frame','brand',.28,coat=.8); K=mat('dark','#24292C',.5); T=mat('tyre','ink',.65); S=mat('steel','#C8CDCD',.25,.85); C_=mat('cream','cream',.35,coat=.5); L=mat('live','live',.35,coat=.4); H=mat('head','#FFF3CF',.12,emit=.7); R=mat('red','red',.3,coat=.4)
root=bpy.data.objects.new('bike',None); bpy.context.scene.collection.objects.link(root)
r=.34; fa=(-.56,0,r); ra=(.50,0,r); bb=(.07,0,.30); st=(.20,0,.76); hb=(-.375,0,.70); ht=(-.415,0,.84)
for c in(fa,ra):
    torus('tyre',r-.024,.026,T,c,'Y',root); torus('rim',r-.055,.013,C_,c,'Y',root,1.5); torus('rim2',r-.070,.007,S,c,'Y',root,1.6)
    lathe('hub',[(0,-.05),(.022,-.05),(.022,.05),(0,.05)],S,c,'Y',32,root)
    for i in range(18):
        a=2*math.pi*i/18; b=a+(.35 if i%2 else -.35); s=1 if i%4<2 else -1
        tube('spoke',[(c[0]+.02*math.cos(b),s*.035,c[2]+.02*math.sin(b)),(c[0]+(r-.06)*math.cos(a),0,c[2]+(r-.06)*math.sin(a))],.0032,S,root)
def t(a,b,w=.021,m=F): tube('tube',[a,b],w,m,root)
def mix(a,b,f): return tuple(p+(q-p)*f for p,q in zip(a,b))
t(bb,st,.022); t(st,mix(ht,hb,.18),.020); t(bb,mix(ht,hb,.8),.025); t(ht,hb,.028)
for p in(bb,): lathe('bbs',[(0,-.05),(.034,-.05),(.034,.05),(0,.05)],F,p,'Y',32,root)
for s in(-1,1):
    t((bb[0]+.02,s*.03,bb[2]),(ra[0],s*.062,ra[2]),.012); t((st[0]-.005,s*.022,st[2]-.04),(ra[0],s*.062,ra[2]),.011)
    tube('fork',[(hb[0]-.01,s*.045,hb[2]-.02),(hb[0]-.055,s*.055,hb[2]-.12),(fa[0]+.03,s*.055,fa[2]+.10),(fa[0],s*.055,fa[2])],.014,C_,root,True)
box('crown',(hb[0]-.008,0,hb[2]-.015),(.05,.115,.035),C_,.012,root)
# bars
sm=(ht[0]-.03,0,ht[2]+.09); t(ht,(ht[0]-.022,0,ht[2]+.09),.015,S); t((ht[0]-.022,0,ht[2]+.09),(ht[0]-.075,0,ht[2]+.10),.016,S); bx,bz=ht[0]-.075,ht[2]+.10
tube('bar',[(bx+.10,-.29,bz+.045),(bx+.03,-.20,bz+.05),(bx,-.09,bz),(bx,.09,bz),(bx+.03,.20,bz+.05),(bx+.10,.29,bz+.045)],.012,S,root,True)
for s in(-1,1): t((bx+.055,s*.225,bz+.05),(bx+.112,s*.30,bz+.044),.021,K)
ball('lamp',(bx-.045,0,bz-.055),(.036,.044,.044),K,root); ball('lampf',(bx-.058,0,bz-.055),(.030,.036,.036),H,root)
# seat
t(st,(st[0]+.03,0,st[2]+.10),.014,S)
loft('saddle',[((.06,0,.878),.018,.014,0,2.4),((.10,0,.880),.028,.020,0,2.4),((.19,0,.882),.045,.024,0,2.4),((.27,0,.890),.082,.028,0,2.4),((.325,0,.896),.086,.028,0,2.4),((.35,0,.896),.06,.018,0,2.4)],K,20,2,root)
# mudguards
def arc(c,R,a0,a1,m,w=.036):
    n=26; S_=[]
    v=[];f=[]
    for i in range(n+1):
        a=math.radians(a0+(a1-a0)*i/n)
        for y,d in((-w,-.008),(-w*.6,.004),(0,.009),(w*.6,.004),(w,-.008)): v.append((c[0]+(R+d)*math.cos(a),y,c[2]+(R+d)*math.sin(a)))
    for i in range(n):
        for j in range(4): k=i*5+j; f.append((k,k+1,k+6,k+5))
    o=mesh('guard',v,f,m,root); mod(o,'SOLIDIFY',thickness=.006); mod(o,'SUBSURF',levels=1,render_levels=2)
arc(ra,r+.028,-12,150,F); arc(fa,r+.028,40,185,F)
# drive
lathe('ring',[(.074,-.004),(.090,-.004),(.090,.004),(.074,.004)],S,(bb[0],-.062,bb[2]),'Y',48,root); lathe('cog',[(0,-.004),(.036,-.004),(.036,.004),(0,.004)],S,(ra[0],-.062,ra[2]),'Y',32,root)
for i in range(4): a=math.pi/2*i+.4; tube('sp',[(bb[0],-.062,bb[2]),(bb[0]+.08*math.cos(a),-.062,bb[2]+.08*math.sin(a))],.008,S,root)
for z,q in((.090,.036),(-.090,-.036)): tube('chain',[(bb[0],-.062,bb[2]+z),(ra[0],-.062,ra[2]+q)],.006,K,root)
for s,a in((-1,math.radians(-62)),(1,math.radians(118))):
    e=(bb[0]+.165*math.cos(a),s*.09,bb[2]+.165*math.sin(a)); tube('crank',[(bb[0],s*.082,bb[2]),e],.011,S,root); box('pedal',(e[0],s*.135,e[2]),(.095,.075,.022),K,.007,root,3)
# rack and box
for s in(-1,1): t((ra[0]+.01,s*.07,ra[2]),(ra[0]+.03,s*.085,.755),.008,S); t((.27,s*.085,.755),(.75,s*.085,.755),.009,S)
for x in(.30,.45,.60,.74): t((x,-.085,.755),(x,.085,.755),.007,S)
BX,BZ,B=.545,.93,.33; G=mat('crate','brand',.35,coat=.5)
box('crate',(BX,0,BZ),(B,B,B),G,.035,root); box('lid',(BX,0,BZ+B/2+.008),(B+.024,B+.024,.058),mat('lid','forest',.35,coat=.5),.024,root); box('band',(BX,0,BZ+B/2-.035),(B+.007,B+.007,.017),L,.003,root,3)
for rot,loc in(((math.pi/2,0,0),(BX,-B/2-.004,BZ-.018)),((math.pi/2,0,-math.pi/2),(BX-B/2-.004,0,BZ-.018))):
    e=bpy.data.objects.new('mark',None); bpy.context.scene.collection.objects.link(e); e.parent=root; e.rotation_euler=rot; e.location=loc; e.scale=(.0335,.0335,.022); kmark.build(e,rings=False,emit=.9)
ball('tail',(BX+B/2+.012,0,.74),(.018,.035,.024),R,root)
lights(1.0); fit(float(A.get('yaw',-58)),float(A.get('elev',11)),pad=1.03); still(A['out']); print('DONE bike')
