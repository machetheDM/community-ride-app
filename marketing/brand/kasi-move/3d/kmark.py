from kit import *
def P(x,y): return ((x-512)/100,(512-y)/100)
def seg(a,b,r,m,parent,z,flat,name):
    o=tube(name,[(*a,0),(*b,0)],r,m,parent); o.scale=(1,1,flat); o.location.z=z
    caps=[]
    for q in (a,b):
        s=ball(name+'cap',(q[0],q[1],z),(r,r,r*flat),m,parent); caps.append(s)
    return [o]+caps
def build(parent=None,rings=True,emit=6):
    """the K route logo in the XY plane, facing +Z, about 7 units tall; returns the moving parts"""
    W=mat('k_white','white',.32,coat=.4); G=mat('k_live','live',.3,coat=.5); D=mat('k_deep','deep',.5); F=mat('k_forest','forest',.45); Y=mat('k_spark','spark',.4,emit=emit)
    a,k,h=P(744,816),P(448,520),P(560,408); r=.56; parts={}
    parts['street']=seg(P(288,200),P(288,824),r,W,parent,.0,.55,'street')+seg(P(288,680),P(448,520),r,W,parent,-.02,.52,'branch')
    parts['gap']=seg(a,k,.75,D,parent,.12,.5,'gap')+seg(k,h,.75,D,parent,.12,.5,'gap2')
    parts['route']=seg(a,k,r,G,parent,.34,.55,'route')+seg(k,h,r,G,parent,.34,.55,'route2')
    line=tube('line',[(*a,0),(*k,0),(*h,0)],.07,F,parent); line.location.z=.62; line.scale.z=.5; parts['line']=[line]
    c=P(680,288); q=1.48
    out=circle(*c,q,96,-90,180)+[(c[0]-q,c[1]-q)]
    parts['pin']=[shape('pin',[out,circle(*c,1.08,rev=True)],G,.17,.09,parent,(0,0,.42)), shape('pinback',[circle(*c,1.2)],D,.06,.0,parent,(0,0,.28))]
    H=[P(680+(x-680)*1.12,292+(y-292)*1.12) for x,y in((680,230.6),(748,298.6),(734,298.6),(734,344),(626,344),(626,298.6),(612,298.6))]
    parts['home']=[shape('home',[H],W,.10,.05,parent,(0,0,.44))]
    parts['door']=[shape('door',[[P(659,352),P(659,296),P(701,296),P(701,352)]],Y,.03,.02,parent,(0,0,.60))]
    parts['here']=[lathe('here',[(0,.0),(.36,.0),(.36,.07),(.33,.1),(0,.1)],D,(*a,.60),'Z',48,parent), ball('dot',(*a,.70),(.17,.17,.1),mat('k_dot','white',.3,emit=.6),parent)]
    st=P(596,668); parts['stop']=[ball('stop',(*st,.62),(.2,.2,.08),F,parent)]
    if rings:
        parts['ring']=[torus('ring%d'%i,R,.055,mat('k_ring%d'%i,'live',.4,emit=e),(*a,-.12),'Z',parent) for i,(R,e) in enumerate([(.98,.5),(1.32,.2)])]
    return parts
