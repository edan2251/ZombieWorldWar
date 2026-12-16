"""Produce the playable board from the uncondensed 1939 data. Python 3 and shapely 2.1."""
from pathlib import Path
import json,sys,math,subprocess
import shapely as S
from shapely.geometry import Polygon,Point,LineString,box
from shapely.ops import nearest_points
from shapely.affinity import scale

ROOT = Path.cwd()
raw=ROOT/'tools'/'world-base.json'
w=json.loads(raw.read_text())
land,seas=w['regions'],w['seas']
def shape(z):
    poly=Polygon()
    for r in z['d'].split('M')[1:]:
        ring=[tuple(map(float,n.split(','))) for n in r[:-1].split('L')]
        if len(ring)>=3:poly=poly.symmetric_difference(Polygon(ring).buffer(0))
    return poly

def path(poly):
    def point(p):
        return ','.join(str(round(t,3)).removesuffix('.0') for t in p)
    return ''.join('M'+'L'.join(map(point,list(r.coords)[:-1]))+'Z'
        for p in S.get_parts(poly) for r in (p.exterior,*p.interiors))

# Each group has one playable ID. A country never loses its seat, grave or starting force.
# Merge secondary cells along the same corridor, not either end of a strategic crossing.
groups="""
ESP2 ESP1
DEU8 DEU9
DEU4 DEU5
POL6 POL5
YUG2 YUG5
ROU1 ROU2
LEV0 LEV2
COR2 COR3
JOC0 JOC2
MAN0 MAN2
FIC0 FIC2
SUN21 SUN22 SUN23
SUN17 SUN19 SUN20
SUN15 SUN14
SUN16 SUN18
SUN10 SUN11
RAJ5 RAJ4
RAJ3 RAJ6
BWF0 BWF2
FWA7 FWA8
FWA5 FWA4
ZAF1 ZAF2
RHO1 RHO2
BEA1 BEA2
BCO1 BCO2
FEA2 FEA3
SAU0 SAU2
CHL0 CHL2
"""
absorbed={}
for row in groups.strip().splitlines():
    target,*members=row.split()
    for m in members:
        assert m not in absorbed and land[m]['country']==land[target]['country']
        assert m in land[target]['land'] and w['countries'][land[m]['country']]['seat']!=m
        absorbed[m]=target
def main(i):return absorbed.get(i,i)

# Freeze the 1939 garrisons before renumbering. Array positions no longer identify a city.
deployment=json.loads(subprocess.check_output(['node','--input-type=module','-e',"""
import fs from 'node:fs';
import {createCampaign} from './campaign-rules.mjs';
const s=createCampaign(JSON.parse(fs.readFileSync('tools/world-base.json')));
console.log(JSON.stringify({troops:Object.values(s.units).filter(u=>!['navy','horde'].includes(u.kind)),graves:['PRT1',...Object.keys(s.graves)]}));
"""]))
for code,c in w['countries'].items():
    c['stations']=[[u['kind'],main(u['at'])] for u in deployment['troops'] if u['home']==code]
    c['tombs']=[main(i) for i in deployment['graves'] if land[i]['country']==code]
    assert len(set(c['tombs']))==len(c['tombs'])
    assert len(set(i for _,i in c['stations']))==len(c['stations'])

# The old nearest-city map could give a small piece of a different island to a faraway city.
# Keep each district's principal landmass and join outlying scraps to the adjoining piece.
parts={i:shape(r) for i,r in land.items() if i not in absorbed}
for i,to in absorbed.items():parts[to]=parts[to].union(shape(land[i]))
patches={}
scraps=[]
for k,g in parts.items():
    islands=list(S.get_parts(g))
    first=max(islands,key=lambda p:p.area)
    if k=='NEI0':first=next(p for p in islands if p.contains(Point(land[k]['at'])))
    patches[k]=first
    scraps.extend((k,p) for p in islands if p is not first)
# Unite small, close archipelagos, retaining the outline of each island chain.
for k in ['SLB0','VUT0','BWI1','USA8','DNK0','FJI0','TUR1']:
    a=patches[k]
    pieces=[a]+[p for i,p in scraps if i==k and p.distance(a)<5]
    if k=='TUR1':
        x,y=nearest_points(*pieces)
        patches[k]=S.union_all([*pieces,LineString([x,y]).buffer(.31)]).difference(S.union_all([p for n,p in patches.items() if n!=k]))
    else:
        patches[k]=S.union_all(pieces).convex_hull if k!="DNK0" else a
    scraps=[(i,p) for i,p in scraps if i!=k]
# Detached islands in the Philippine chain become two adjoining provinces.
patches['PHL0']=Polygon([(120.1,-23.6),(122.5,-24),(123.2,-20.1),(125.8,-16.2),(125.1,-14.6),(122.2,-14.6),(119.8,-17.8)])
patches['PHL1']=Polygon([(122.2,-14.6),(125.1,-14.6),(126.9,-11.6),(125.9,-7.7),(122.8,-7.1),(121.4,-10.8)])
scraps=[(i,p) for i,p in scraps if not i.startswith('PHL')]
for k,g in sorted(scraps,key=lambda pair:-pair[1].area):
    touching=[(land[k]['country']==land[j]['country'],p.intersection(g).length,j) for j,p in patches.items() if p.intersects(g) and p.intersection(g).length>0]
    if touching:
        j=max(touching)[2]
        joined=patches[j].union(g)
        if joined.geom_type=='Polygon':patches[j]=joined
for i in list(patches):
    if i in ('USA8','VUT0','BWI0','BWI2','CYP0','PRI0','FJI0','FSL0','FLK0','NCL0'):
        p=patches[i]
        k=max(1,min(2.0,math.sqrt(3.8/p.area)))
        q=scale(p,k,k,origin='centroid')
        if not any(j!=i and q.intersects(g) for j,g in patches.items()) and q.bounds[2]<180:patches[i]=q

def verify(ps):
    if not S.coverage_is_valid(list(ps.values())):
        bad=[i for i,e in zip(ps,S.coverage_invalid_edges(list(ps.values()))) if not e.is_empty]
        raise ValueError('Invalid coverage '+str(bad))
    assert all(p.is_valid and p.geom_type=='Polygon' for p in ps.values())
verify(patches)
shapes=dict(zip(patches,S.coverage_simplify(list(patches.values()),.22)))
verify(shapes)

# Each shared line is simplified once. Junctions are pinned on both sides.
# Outer coastlines can lose more detail in Siberia than in the Low Countries.
from collections import defaultdict
def segments(items):
    owners=defaultdict(list)
    around=defaultdict(set)
    for i,p in items.items():
        for ring in [p.exterior,*p.interiors]:
            ps=list(ring.coords)
            for a,b in zip(ps,ps[1:]):
                owners[tuple(sorted([a,b]))].append(i)
                around[a].add(b);around[b].add(a)
    return owners,around
def problems(gs):
    invalid=set(i for i,g in gs.items() if not g.is_valid or g.area<patches[i].area*.64)
    invalid.update(i for i,e in zip(gs,S.coverage_invalid_edges(list(gs.values()))) if not e.is_empty)
    return invalid
def cartography(gs):
    edge,around=segments(gs)
    keep=set()
    for i,g in gs.items():
        for r in [g.exterior,*g.interiors]:
            ps=list(r.coords)[:-1]
            ends=[n for n,v in enumerate(ps) if len(around[v])!=2]
            if len(ends)<2:
                keep.update(g.simplify(min(2.5,math.sqrt(g.area)*.118)).exterior.coords)
                if len(ends):keep.add(ps[ends[0]])
            else:
                for a,b in zip(ends,ends[1:]+[ends[0]+len(ps)]):
                    arc=(ps*2)[a:b+1]
                    cells=edge[tuple(sorted(arc[:2]))]
                    tol=min(2.4,.185*math.sqrt(min(gs[c].area for c in cells)))
                    keep.update(LineString(arc).simplify(tol).coords)
    def draw_ring(r):return [p for p in list(r.coords)[:-1] if p in keep]
    for n in range(12):
        result={i:Polygon(draw_ring(p.exterior),[draw_ring(r) for r in p.interiors]) if len(draw_ring(p.exterior))>=4 and all(len(draw_ring(r))>=3 for r in p.interiors) else p for i,p in gs.items()}
        issue=problems(result)
        if not issue:return result
        for i in issue:
            for r in [gs[i].exterior,*gs[i].interiors]:keep.update(r.coords)
    raise ValueError(issue)
shapes=cartography(shapes)
def adjust(gs):
    edge,around=segments(gs)
    verts=dict.fromkeys(around,(0.,0.))
    for (a,b),ids in edge.items():
        d=math.dist(a,b)
        if len(ids)<2 or d>=.88:continue
        for x,y in [(a,b),(b,a)]:
            verts[x]=tuple(verts[x][n]+(x[n]-y[n])/d*(.88-d)*.48 for n in range(2))
    for x,neighbors in around.items():
        if len(neighbors)<2:continue
        delta=tuple(sum((y[j]-x[j])/max(1.0,math.dist(y,x)) for y in neighbors) for j in (0,1))
        verts[x]=tuple(round(x[j]+verts[x][j]+.11*delta[j],3) for j in range(2))
    def ring(r):return [verts[p] for p in r.coords]
    for _ in range(10):
        temp={i:Polygon(ring(g.exterior),[ring(r) for r in g.interiors]) for i,g in gs.items()}
        issue=problems(temp)
        if not issue:return temp
        for i in issue:
            for r in [gs[i].exterior,*gs[i].interiors]:
                for v in r.coords:verts[v]=v
    raise ValueError(issue)
for _ in range(2):shapes=adjust(shapes)
verify(shapes)

# Keep the opening triangle roomy on a phone. The joins on the French frontier
# follow the generated junctions, so this survives updates to the source outline.
def junction(ids):
    ids=ids.split()
    common=set(shapes[ids[0]].exterior.coords)
    for i in ids[1:]:common.intersection_update(shapes[i].exterior.coords)
    assert len(common)==1
    return next(iter(common))
NW=(-9.22,-53.67)
P=(-8.16,-51.16)
north=(-6.76,-53.58)
east=(-6.97,-51.26)
coast=(-9.37,-51.27)
foot=(-8.14,-47.28)
cape=(-7.09,-47.37)
turn=(-6.98,-49.93)
a,b,c=(-4.58,-53.67),(-3.12,-54.02),(-2.86,-55.56)
d,e,f=(-5.22,-50.05),(-3.03,-49.18),(-1.78,-51.7)
g,h=(.32,-52.32),(1.03,-51.54)
south=(-2.16,-47.16)
west,mid=[junction(z) for z in ('ESP5 ESP7 FRA1','ESP7 FRA1 FRA4')]
right=max(set(shapes['ESP7'].exterior.coords)&set(shapes['FRA4'].exterior.coords))
bay=min(set(shapes['ESP5'].exterior.coords)&set(shapes['FRA1'].exterior.coords))
opening={
 'PRT1':[NW,(-8.46,-53.94),north,(-6.8,-52.4),east,P,coast],
 'PRT0':[coast,P,(-8.02,-49.7),foot,(-9.1,-47.43),(-9.29,-48.84),(-9.72,-49.68)],
 'PRT2':[P,east,turn,(-7.2,-48.73),cape,foot,(-8.02,-49.7)],
 'ESP2':[NW,(-9.4,-55.16),(-8.31,-56.05),(-5.39,-55.8),c,b,a,north,(-8.46,-53.94)],
 'ESP3':[north,a,d,turn,east,(-6.8,-52.4)],
 'ESP4':[turn,d,e,south,(-4.47,-46.87),(-5.55,-46.18),cape,(-7.2,-48.73)],
 'ESP0':[a,b,f,e,d],
 'ESP5':[b,c,bay,west,g,f],
 'ESP6':[south,e,f,g,h,(.08,-50.08),(-.12,-49.29)],
 'ESP7':[g,west,mid,right,(3.02,-53.64),h]
}
shapes.update({i:Polygon(p) for i,p in opening.items()})
verify(shapes)

def retain_contact(i,j):return shapes[i].intersection(shapes[j]).length>.0001
# Walkable straits have an explicit symbol. Eliminate spurious intercontinental
# shortcuts where a distant scrap used to belong to a different district.
straits="""ITA2 ITA3
GBR2 GBR3
JPN0 JPN2
AUS4 AUS5
NZL0 NZL1
NEI0 NEI1
NEI0 NEI2
NEI1 NEI2
NEI2 NEI3
NEI3 NEI4
NEI3 TLS0""".splitlines()
walk=[tuple(x.split()) for x in straits]
def adjusted(p,i):
    disk=S.maximum_inscribed_circle(p,tolerance=.01)
    center=Point(disk.coords[0])
    core=p.centroid
    best=center
    if p.contains(core) and p.boundary.distance(core)>=.66*disk.length:best=core
    elif p.contains(core):
        proposed=LineString([center,core]).interpolate(.42,normalized=True)
        if p.contains(proposed) and p.boundary.distance(proposed)>=.68*disk.length:best=proposed
    return tuple(round(n,3) for n in best.coords[0])

anchors={'PRT1':(-8.12,-52.57),'PRT2':(-7.57,-49.38),'PRT0':(-8.93,-49.57),
         'ESP0':(-3.57,-51.61),'ESP2':(-5.98,-54.76),'ESP3':(-5.91,-52.06),
         'ESP4':(-5.12,-48.25),'ESP5':(-1.33,-53.6),'ESP6':(-1.23,-49.92)}
regions={}
for i,g in shapes.items():
    prev=land[i]
    at=anchors.get(i) or adjusted(g,i)
    assert g.contains(Point(at)),i
    links=[j for j,h in shapes.items() if j!=i and g.intersects(h) and retain_contact(i,j)]
    regions[i]=dict(name=prev['name'],country=prev['country'],at=at,d=path(g),land=sorted(links),sea=[],coast=[])
for x,y in walk:
    for i,j in [(x,y),(y,x)]:
        assert j not in regions[i]['land']
        regions[i]['land']=sorted(regions[i]['land']+[j])
for i,name in {'DEU8':'동프로이센','SUN21':'캅카스','SUN17':'타슈켄트','RAJ5':'인더스','YUG2':'사라예보','COR2':'평양'}.items():regions[i]['name']=name

# The sea mesh is continuous underneath the land. Simplify shared edges as a
# coverage. Reassign coasts by the visible shoreline, not a nearby raster cell.
waters={i:shape(r) for i,r in seas.items()}
waters=dict(zip(waters,S.coverage_simplify(list(waters.values()),1.67)))
for piece in sorted(S.get_parts(box(-180,-112,180,82.56).difference(S.union_all(list(waters.values())))),key=lambda p:-p.area):
    if piece.area<.0001:continue
    cell=max(waters,key=lambda i:piece.intersection(waters[i]).length)
    waters[cell]=waters[cell].union(piece)
solid=S.union_all(list(shapes.values()))
wet={i:p.difference(solid) for i,p in waters.items()}
shore={i:g.boundary.intersection(solid.boundary) for i,g in shapes.items()}
coasts={i:{j:round(g.intersection(h).length,3) for j,h in waters.items() if g.intersects(h) and g.intersection(h).length} for i,g in shore.items()}

# Rebuild all strategic links against the same silhouettes the player taps.
# Special navigable channels include Copenhagen and the Bosporus.
ocean={}
for i,g in waters.items():
    contacts=[j for j,p in wet.items() if j!=i and wet[i].intersects(p) and wet[i].intersection(p).length>.25]
    links=sorted(set(seas[i]['sea'])|set(contacts))
    assert wet[i].contains(Point(seas[i]['at']))
    ocean[i]=dict(name=seas[i]['name'],at=seas[i]['at'],d=path(g),coast=[],sea=links)
for i,z in coasts.items():
    for j,d in z.items():
        if d<.2:continue
        regions[i]['coast'].append(j)
        ocean[j]['coast'].append(i)
for r in [*regions.values(),*ocean.values()]:r['coast'].sort()

def endpoints(i,j):
    a,b=nearest_points(shapes[i],shapes[j])
    return [list(map(lambda t:round(t,3),v.coords[0])) for v in (a,b)]
lanes=[dict(a=a,b=b,ends=endpoints(a,b)) for a,b in walk]
world=dict(version=3,year=w['year'],camps=w['camps'],wars=w['wars'],countries=w['countries'],regions=regions,seas=ocean,straits=lanes)
for i,d in {**regions,**ocean}.items():
    assert shape(d).contains(Point(d['at'])),i
    assert all(j!=i for j in d['coast']+d.get('land',[])+d['sea'])
for k,t in [('land',regions),('water',ocean)]:
    geom=[shape(d) for d in t.values()]
    assert S.coverage_is_valid(geom),k
    if k=='water':assert box(-180,-112,180,82.56).difference(S.union_all(geom)).area<.05
    print(k,len(geom),'spaces,',sum(S.get_num_coordinates(p) for p in geom)-sum(r['d'].count('M') for r in t.values()),'outline points')

(ROOT/'campaign-map.json').write_text(json.dumps(world,ensure_ascii=False,separators=(',',':'))+'\n')
