import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit import *
A=dict(x.split('=') for x in sys.argv[sys.argv.index('--')+1:])
def surf(o,dg,p,d):
    ok,loc,n,i=o.evaluated_get(dg).ray_cast(Vector(p),Vector(d)); return loc if ok else None
def car(kind):
    paint=dict(sedan='brand',minivan='#C9D0CF',bakkie='cream',minibus='white')[kind]
    P=mat('paint',paint,.25,coat=.9); G=mat('glass','#1B2428',.10,coat=.6); K=mat('dark','#24292C',.5); T=mat('tyre','ink',.65); R=mat('rim','#C8CDCD',.25,.8); L=mat('head','#FFF3CF',.12,emit=.7); Rd=mat('tail','red',.25,coat=.5); W=mat('plate','white',.5); V=mat('live','live',.35,coat=.4); B=mat('brand','brand',.3,coat=.6); N=mat('line','#5E6664',.7)
    root=bpy.data.objects.new(kind,None); bpy.context.scene.collection.objects.link(root)
    spec=dict(
     sedan=dict(r=.33,ax=(-1.27,1.24),low=[(-2.02,.38,.60,.56),(-1.98,.29,.68,.70),(-1.82,.23,.75,.80),(-1.35,.21,.84,.86),(-.80,.21,.92,.875),(0,.21,.95,.885),(.8,.21,.97,.885),(1.45,.22,.98,.865),(1.85,.26,.96,.80),(1.98,.33,.90,.70),(2.02,.44,.80,.55)],
       zb=.86,hb=.80,tp=.80,gl=[(-.98,.90),(-.60,1.17),(-.28,1.37),(.05,1.46),(.45,1.485),(.85,1.44),(1.20,1.27),(1.62,.95)],roof=(-.22,.95),pil=(.30,)),
     minivan=dict(r=.33,ax=(-1.35,1.36),low=[(-2.05,.38,.66,.58),(-2.0,.29,.76,.72),(-1.82,.23,.84,.82),(-1.4,.21,.94,.87),(-.8,.21,1.0,.89),(0,.21,1.01,.90),(1.2,.21,1.02,.895),(1.85,.24,1.02,.86),(2.03,.30,.98,.80),(2.08,.44,.88,.66)],
       zb=.92,hb=.82,tp=.80,gl=[(-1.42,.96),(-1.0,1.24),(-.62,1.50),(-.25,1.66),(.3,1.73),(1.2,1.72),(1.72,1.64),(1.93,1.42),(2.03,.98)],roof=(-.50,1.82),pil=(.05,1.0)),
     bakkie=dict(r=.38,ax=(-1.36,1.36),low=[(-2.08,.46,.74,.60),(-2.03,.38,.84,.74),(-1.86,.34,.92,.83),(-1.4,.33,.99,.87),(-.85,.33,1.05,.885),(-.2,.33,1.07,.89),(.30,.33,1.07,.89),(.44,.33,1.07,.885),(.46,.36,1.04,.86)],
       zb=.96,hb=.80,tp=.80,gl=[(-1.05,1.03),(-.72,1.30),(-.42,1.52),(-.08,1.62),(.18,1.62),(.36,1.52),(.44,1.04)],roof=(-.38,.33),pil=()),
     minibus=dict(r=.34,ax=(-1.42,1.42),low=[(-2.28,.40,.86,.66),(-2.23,.30,.98,.78),(-2.05,.24,1.08,.85),(-1.6,.22,1.15,.885),(-.8,.22,1.17,.90),(0,.22,1.17,.90),(1.4,.22,1.17,.90),(2.1,.24,1.17,.88),(2.24,.30,1.14,.84),(2.28,.44,1.04,.72)],
       zb=1.05,hb=.84,tp=.84,gl=[(-2.0,1.12),(-1.72,1.42),(-1.45,1.72),(-1.12,1.98),(-.6,2.10),(.4,2.13),(1.5,2.11),(2.02,2.02),(2.17,1.75),(2.24,1.10)],roof=(-1.25,2.12),pil=(-.62,.25,1.12)))[kind]
    z=spec; r=z['r']
    low=loft('low',[((x,0,(a+b)/2),h,(b-a)/2,0,4.6,.93) for x,a,b,h in z['low']],P,32,2,root)
    zb,hb,tp=z['zb'],z['hb'],z['tp']
    gh=loft('glass',[((x,0,(zb+t)/2),hb,max((t-zb)/2,.02),0,5.5,tp) for x,t in z['gl']],G,32,2,root)
    def top(x):
        g=z['gl']
        for (a,p),(b,q) in zip(g,g[1:]):
            if a<=x<=b: return p+(q-p)*(x-a)/(b-a)
    x0,x1=z['roof']; n=9; S=[]
    for i in range(n):
        x=x0+(x1-x0)*i/(n-1); e=min(i,n-1-i); S.append(((x,0,top(x)-.012-(.01 if e==0 else 0)),hb*tp*(1.0 if e else .95),.050 if e else .025,0,3.2))
    loft('roof',S,P,28,2,root)
    bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get()
    def side(o,x,h,s,out=.0):
        q=surf(o,dg,(x,s*4,h),(0,-s,0)); return None if q is None else Vector((q.x,q.y+s*out,q.z))
    def strip(name,o,pts,s,rad,m,out=0):
        q=[side(o,x,h,s,out) for x,h in pts]; q=[p for p in q if p]
        if len(q)>1: tube(name,[tuple(p) for p in q],rad,m,root)
    def run(a,b,k=14): return [(a[0]+(b[0]-a[0])*i/k,a[1]+(b[1]-a[1])*i/k) for i in range(k+1)]
    cuts=[]
    for s in(-1,1):
        gx0,gx1=z['gl'][0][0],z['gl'][-1][0]
        # screen pillars follow the glass edge
        for (xa,xb) in((gx0+.10,x0+.10),(x1-.06,gx1-.05)):
            strip('pillar',gh,[(xa+(xb-xa)*i/16,max(zb+.05,top(xa+(xb-xa)*i/16)-.052)) for i in range(17)],s,.034,P,-.006)
        for x in z['pil']: strip('bpillar',gh,run((x,zb+.03),(x+.03,top(x)-.06)),s,.034,P,-.008)
        strip('belt',low,run((gx0+.1,z['low'][5][2]-.045),(min(gx1,z['low'][-2][0]-.1),z['low'][5][2]-.035),24),s,.011,mat('chrome','#D5D9DA',.2,1),.002)
        doors=dict(sedan=(-.72,.30,1.02),minivan=(-.82,.05,1.0),bakkie=(-.78,.28),minibus=(-1.35,-.62,.62))[kind]
        zt=z['low'][5][2]-.06; zl=z['low'][5][1]+.12
        for x in doors: strip('door',low,run((x,zl),(x,zt)),s,.006,N,.001)
        for x in doors[1:]:
            q=side(low,x-.16,zt-.10,s); 
            if q: box('handle',(q.x,q.y+s*.012,q.z),(.15,.03,.032),P if kind!='bakkie' else K,.012,root,3)
        strip('sill',low,run((z['ax'][0]+r+.08,z['low'][5][1]+.075),(min(z['ax'][1]-r-.08,z['low'][-2][0]),z['low'][5][1]+.075),18),s,.035,K,-.012)
        if kind=='minibus':
            strip('stripe',low,run((-2.0,.90),(2.14,.90),40),s,.045,B,-.03); strip('stripe2',low,run((-2.0,.815),(2.14,.815),40),s,.018,V,-.008)
        # mirror
        mx=dict(sedan=-.62,minivan=-.98,bakkie=-.70,minibus=-1.62)[kind]; mz=zb+.15; q=side(gh,mx,zb+.06,s) or Vector((mx,s*hb,mz))
        tube('arm',[(q.x,q.y-s*.02,mz-.04),(q.x,q.y+s*.10,mz)],.02,K,root); box('mirror',(q.x+.01,q.y+s*.165,mz+.035),(.085,.19,.145),P,.040,root,6)
        # wheels
        for x in z['ax']:
            if kind=='bakkie' and x>0: yo=.885
            else: yo=abs(side(low,x+r+.12 if x<0 else x-r-.12,r+.12,s).y)
            c=(x,s*(yo-.105),r)
            cu=lathe('cut',[(0,.45),(r+.075,.45),(r+.075,1.3),(0,1.3)],K,(x,0,r),'Y',64,root); cu.scale=(1,s,1); cu.hide_render=True; cuts.append((cu,x,s))
            lathe('tyre',[(r*.64,-.09),(r*.9,-.11),(r,-.07),(r,.085),(r*.93,.118),(r*.66,.122)],T,c,'Y',64,root).scale=(1,s,1)
            w=lathe('rim',[(0,-.05),(r*.66,-.05),(r*.66,.118),(r*.60,.122),(r*.55,.085),(r*.2,.105),(r*.14,.118),(0,.118)],R,c,'Y',64,root); w.scale=(1,s,1)
            for i in range(5):
                a=2*math.pi*(i+.5)/5; ball('gap',(x+r*.385*math.cos(a),c[1]+s*.094,r+r*.385*math.sin(a)),(r*.115,.016,r*.115),K,root)
    # the ground cannot hide wells, so trim them at the road
    # face
    fx=lambda y,h: surf(low,dg,(-6,y,h),(1,0,0)); rx=lambda y,h: surf(low,dg,(6,y,h),(-1,0,0))
    zt=z['low'][1][2]; zl=z['low'][1][1]
    hz=zt-.075 if kind!='minibus' else zt-.12
    for s in(-1,1):
        w=.60 if kind!='minibus' else .62; q=fx(s*w*.93,hz)
        if q: 
            ball('lampback',(q.x+.070,s*w*.93,hz),(.10,.185,.082),K,root); ball('lamp',(q.x+.057,s*w*.93,hz),(.10,.158,.060),L,root)
        q=fx(s*w*.95,zl+.10)
        if q: ball('fog',(q.x+.01,s*w*.95,zl+.10),(.03,.05,.035),L,root)
        q=rx(s*.62,zt-.02)
        if q and kind!='bakkie': ball('tail',(q.x-.045,s*.62,zt-.02),(.05,.15,.07),Rd,root)
    q=fx(0,hz-.02); box('grille',(q.x+.030,0,hz-.02),(.10,.74,.105),K,.045,root); tube('grillebar',[(q.x-.022,-.30,hz-.02),(q.x-.022,.30,hz-.02)],.010,R,root)
    q=fx(0,zl+.12); box('intake',(q.x+.045,0,zl+.09),(.13,1.0,.10),K,.045,root); box('plate',(q.x-.022,0,zl+.165),(.02,.36,.085),W,.008,root,3)
    if kind=='bakkie':
        X0,X1,ZT,ZF,H=.52,2.14,1.07,.80,.88
        sides={}
        for s in(-1,1):
            sides[s]=box('bedside',((X0+X1)/2,s*(H-.045),(ZT+.36)/2),(X1-X0,.09,ZT-.36),P,.035,root); tube('rail',[(X0+.03,s*(H-.045),ZT+.012),(X1-.03,s*(H-.045),ZT+.012)],.030,K,root)
        box('bedfront',(X0+.03,0,(ZT+.36)/2),(.07,2*H-.05,ZT-.36),P,.02,root); box('tailgate',(X1-.02,0,(ZT+.42)/2),(.08,2*H-.03,ZT-.42),P,.03,root); box('bedfloor',((X0+X1)/2,0,ZF),(X1-X0,2*H-.1,.06),K,.01,root); box('chassis',((X0+X1)/2,0,.42),(X1-X0,1.1,.16),K,.03,root); box('bumper',(X1+.05,0,.46),(.12,1.6,.13),K,.04,root)
        for s in(-1,1): tube('sports',[(X0+.05,s*(H-.06),ZT),(X0+.05,s*(H-.12),1.52),(X0+.05,s*(H-.30),1.66),(X0+.05,0,1.68)],.032,K,root,True)
    for cu,x,s in cuts:
        o=sides[s] if kind=='bakkie' and x>0 else low
        b=o.modifiers.new('arch','BOOLEAN'); b.object=cu; b.operation='DIFFERENCE'; b.solver='EXACT'; b.material_mode='TRANSFER'
    k=1/2.35; root.scale=(k,k,k); return root
for kind in A['which'].split(','):
    reset(); s=setup(int(A.get('w',660)),int(A.get('h',390)),int(A.get('n',48)),.40); car(kind); lights(1.1); fit(float(A.get('yaw',-50)),float(A.get('elev',13)))
    still(f"{A['out']}{kind}.png"); print('DONE',kind)
