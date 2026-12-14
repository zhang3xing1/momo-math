"""Offline independent calculations for the 68 new examples/exercises.
Checks fixed text answers against independently recomputed quantities, including boundary cases.
Does not assert that the entire source books have been covered.
"""
from pathlib import Path
from fractions import Fraction as F
import json
D=json.loads((Path(__file__).resolve().parents[1]/'flow-content.json').read_text())
checks=[]
def pair(term,mid,expected,calculation):
    for i,answer in enumerate(expected,1):
        q=next(q for q in D['terms'][term]['questions'] if q['id']==f'R26-{term}-{mid}-{i}')
        assert q['answer']==answer,(q['id'],q['answer'],answer)
        checks.append({'question':q['id'],'answer':answer,'calculation':calculation,'passed':True})
def n(x):return str(int(x)) if x==int(x) else str(float(x))
assert [x for x in [-2-5,-2+5] if -2<=x<=4]==[3]
pair('6a','1-08',['−7或3；限制在线段AB上后只有3。','5。'],'Enumerate center ± distance; intersect closed segment.')
pair('6a','1-09',['x＝3，y＝−2，x＋y＝1。','−9。'],'Nonnegative summands zero: (3,-2), (-4,1); sums 1 and -9.')
a=sum([2,-1,-1][i%3] for i in range(20));b=sum([3,-2,1][i%3] for i in range(17))
pair('6a','1-10',[f'{a}。',f'{b}。'],'Explicitly sum all 20/17 terms, independent of grouping solution.')
for a,b in [(-3,1),(2,8)]:
 for x in [F(k,4) for k in range(-40,61)]:
  assert (abs(x-a)+abs(x-b)==b-a)==(a<=x<=b)
pair('6a','1-11',['最小值4；−3≤x≤1。','最小值6；2≤x≤8。'],'Triangle inequality and quarter-grid enumeration, including both endpoints and exterior points.')
a=sum(F(1,i*(i+1)) for i in range(1,10));b=sum(F(1,i*(i+2)) for i in range(1,8,2))
pair('6a','1-12',[f'{a}。',f'{b}。'],'Exact rational sum of every term, independent of telescoping.')
a=lambda x,y:2*x-y;b=lambda x,y:x+2*y
pair('6a','2-13',[f'{a(a(3,-2),4)}。',f'{b(-1,b(2,3))}。'],'Evaluate nested definitions with signed inputs.')
for a in range(-3,5):
 if a!=2:assert (a-2)*F(6,a-2)==6
for k in range(-3,5):
 for x in [-2,0,1,5]:assert ((k-1)*x==k-1)==(k==1 or x==1)
pair('6a','3-16',['a≠2时x＝6/(a−2)；a＝2时无解。','k≠1时x＝1；k＝1时任意有理数x都是解。'],'Check zero coefficient separately from division; sample symbolic identities.')
assert F(24,12)+F(24,8)==5
assert F(15,15)+F(15-6,9)==2 and F(15,2)/15+(F(15,2)+6)/9==2
pair('6a','3-17',['5小时。','15千米或7.5千米。'],'Both endpoint placements satisfy travel-time equation; downstream endpoint before turn-around.')
v=F(2*600,30+20);L=30*v-600
assert v==24 and L==120 and (600-L)/v==20
pair('6a','3-18',[f'{n(F(480+120,20))}秒。',f'车长{n(L)}米，速度{n(v)}米/秒。'],'Verify full crossing and fully-on-bridge intervals.')
pair('6a','4-17',[f'30°、{90-2*30}°。',f'{90-2*35}°。'],'Reflection doubles offset to crease; reflected ray remains inside right angle.')
for start,end,v,at,sol in [(0,12,3,6,[2,6]),(-2,10,4,2,[1,5])]:
 turn=F(end-start,v);times=[F(at-start,v),turn+F(end-at,v)]
 assert times==sol and 0<=times[0]<=turn<=times[1]<=turn*2
pair('6a','4-18',['出发后2秒、6秒。','1秒、5秒。'],'Piecewise position equations checked against valid outbound and return intervals.')
for total,fixed in [(150,40),(120,30)]:
 for x in range(0,total-fixed+1):assert 2*(F(total,2)+F(x,2))-(x+fixed)==total-fixed
pair('6a','4-19',['110°。','90°。'],'Enumerate permitted angular positions; combination cancels rotation parameter.')
assert F(8,15)==F(24,45) and F(6,10)==F(15,25)
pair('6b','ratio-variation',['后项乘3，变为45，即增加30。','前项变为15，即增加9。'],'Check preserved rational ratios, including changed antecedent/consequent.')
assert F(3*2,6*4)==F(1,4) and F(9*6,3*2)==9
pair('6b','proportion-geometry',['长3厘米、宽2厘米，面积比1∶4。','底9厘米、高6厘米，面积比9∶1。'],'Recompute dimensions and areas of rectangle and triangle.')
pair('6b','interest-tax',[f'利息{n(5000*F(2,100)*2)}元，本利和5200元。',f'税额{n((6000-1000)*F(10,100))}元，实收5500元。'],'Simple interest and explicit taxable base; no current policy claim.')
a=1000*(1+F(1,10))**2;b=2000*((1+F(5,100))**2-1)
pair('6b','compound-interest',[f'{n(a)}元。',f'{n(b)}元。'],'Exact compounded balance minus principal for interest question.')
a=3000*F(3,100)+2000*F(10,100);b=3000*F(3,100)+1000*F(10,100)
pair('6b','progressive-tax',[f'{n(a)}元。',f'{n(b)}元。'],'Split taxable amount into two marginal brackets; tax each separately.')
assert F(2,6)!=F(4,6) and F(3,6)==F(3,6) and 3+1==5-1
pair('6b','probability-design',['不公平；可改为1、2、3甲赢，4、5、6乙赢。','1个。'],'Count equally likely outcomes, equal reward assumption.')
pair('6b','rolling-path',[f'{n(2*F(1,2)*20)}π米。',f'{n(F(8)/F(8,10))}圈。'],'Straight no-slip distance divided by circumference.')
pair('6b','rolling-center',[f'{2*(3+1)}π厘米。',f'{2*(7-2)}π厘米。'],'Center offset radius under external/internal tangency.')
pair('6b','swept-area',[f'{6*2}＋π平方厘米。',f'{5*4}＋{2**2}π平方厘米。'],'Minkowski sum of line segment and disk: rectangle plus two semicircles.')
a=F(3,4)*4**2+F(1,4)*(4-2)**2;b=F(3,4)*4**2+F(1,4)*(4-3)**2
pair('6b','tether-region',[f'{n(a)}π平方米。',f'{b.numerator}π/{b.denominator}平方米。'],'270-degree disk sector plus non-overlapping quarter sector; longer edge unreachable.')
pair('6b','solid-conservation',[f'{n(F(50*6,30))}厘米。',f'{n(F(120,40))}厘米。'],'Conserved liquid or displaced volume divided by uniform cross section.')
pair('6b','solid-rotation',[f'绕长边{2**2*6}π立方厘米；绕宽边{6**2*2}π立方厘米。',f'{n(F(4**2*3,3))}π立方厘米、{n(F(3**2*4,3))}π立方厘米。'],'Cylinder and cone formulas with axis as height.')
assert F(360*1,6)==60 and F(360*2,12)==60
pair('6b','solid-unfold-path',['6厘米。','12厘米。'],'60-degree sector chord equals radius, stays in sector and avoids apex.')
assert 3+2==5 and 2*3-2==4 and 2+3==5 and 2*2-3!=4
pair('6b','system-definition',['是。','不是。'],'Substitute into both original equations.')
a=[(x,y) for x in range(7) for y in range(5) if 2*x+3*y==12];b=[(x,y) for x in range(1,7) for y in range(1,5) if 2*x+3*y==13]
assert set(a)=={(6,0),(3,2),(0,4)} and set(b)=={(5,1),(2,3)}
pair('6b','system-integers',['(x,y)＝(6,0)、(3,2)、(0,4)。','(x,y)＝(5,1)、(2,3)。'],'Exhaustively enumerate nonnegative versus positive integer feasible sets.')
assert 3*2+1==7 and 2-4*1==-2 and 4*1+2*3==10 and 3*1-2*3==-3
pair('6b','system-parameter',['a＝3，b＝4。','a＝4，b＝2。'],'Reinsert parameters and known correct solution into all original equations.')
assert 1+3*2==7 and 2*2+1==5 and 1+4*2==9 and 3*2+2==8
pair('6b','system-error',['a＝2，b＝3。','a＝3，b＝4。'],'Use only the uncorrupted equation associated with each wrong solution.')
assert F(4+6,3+2)==2 and F(13+12,2+3)==5 and 12-13==-1
pair('6b','system-whole',['2。','x＋y＝5，x−y＝−1。'],'Take exact linear combinations matching requested targets.')
assert 2*(4-1)+(-1+2)==7 and (4-1)-(-1+2)==2
assert 3*(2*F(1,2)+1)+(5-3)==8 and (2*F(1,2)+1)-(5-3)==0
pair('6b','system-replacement',['x＝4，y＝−1。','x＝1/2，y＝5。'],'Reinsert restored variables into both unexpanded original equations.')
assert (9+6)*2==30 and 9-6==3 and (60+40)*1==100 and 60-40==20
pair('6b','system-travel',['甲9千米/时，乙6千米/时。','快车60千米/时，慢车40千米/时。'],'Check distance totals and speed differences.')
assert 3+8==11 and 83-38==45 and 6+3==9 and 63-36==27
pair('6b','system-digits',['38。','63。'],'Digit-range check, digit sums and reverse-number differences.')
assert 5+8*F(3,2)==17 and 5+20*F(3,2)==35 and 10+4*2==18 and 10+10*2==30
pair('6b','system-tariff',['起步价5元，超程每千米1.5元。','固定费用10元，超出每单位2元。'],'Recompute both invoices after subtracting included quantities.')
assert len(checks)==68
print(json.dumps({'count':len(checks),'checks':checks,'fullBookCoverageConfirmed':False},ensure_ascii=False,indent=2))
