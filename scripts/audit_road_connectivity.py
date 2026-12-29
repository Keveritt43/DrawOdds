"""Screen straight, aligned gaps between mapped vehicle route endpoints for manual review.

No line is generated for the map. An endpoint gap is not proof of a missing road.
"""
import csv
import sys
from pathlib import Path
from road_evidence import records, metric, shape, sh, np
from pyproj import Transformer

INVERSE = Transformer.from_crs(5070,4326,always_xy=True)


def candidates(lines):
    # Ignore very short stubs and closed rings as candidates. They still count
    # as nearby connections to another road.
    lines=np.asarray(lines,dtype=object)
    tree = sh.STRtree(lines)
    ids = np.where((sh.length(lines)>=40) & ~sh.is_closed(lines))[0]
    if len(ids)<2: return
    owners = np.repeat(ids,2)
    pts = sh.get_point(lines[owners],np.tile([0,-1],len(ids)))
    hits, neighbors = tree.query(pts,predicate='dwithin',distance=10)
    free = np.ones(len(pts),dtype=bool)
    free[hits[owners[hits]!=neighbors]]=False
    offset = np.tile([25,-25],len(ids))[free]
    pts,owners=pts[free],owners[free]
    if len(pts)<2: return
    xy=sh.get_coordinates(pts)
    outward=xy-sh.get_coordinates(sh.line_interpolate_point(lines[owners],offset))
    lengths=np.linalg.norm(outward,axis=1)
    outward/=np.maximum(lengths[:,None],1)
    a,b=sh.STRtree(pts).query(pts,predicate='dwithin',distance=300)
    use=(a<b)&(owners[a]!=owners[b])&(lengths[a]>10)&(lengths[b]>10)
    a,b=a[use],b[use]
    delta=xy[b]-xy[a]
    dist=np.linalg.norm(delta,axis=1)
    direction=delta/dist[:,None]
    facing=np.minimum((direction*outward[a]).sum(1),(-direction*outward[b]).sum(1))
    for i in np.where((dist>=20)&(facing>=np.cos(np.radians(30))))[0]:
        # A nearby alternate line crossing the gap is a junction to inspect
        # separately, not a straightforward missing segment.
        link=sh.LineString([xy[a[i]],xy[b[i]]])
        if len(tree.query(link,predicate='intersects'))<=2:
            yield owners[a[i]],owners[b[i]],link


def label(p):
    return next((str(p[key]).strip() for key in ('itdName','name','ROUTE_NAME','RoadName','ROAD_NM','FULLNAME','FullRoadName','id','RoadNumber','RouteID') if p.get(key) and str(p[key]).strip().casefold() not in ('','unknown','unnamed','no name','n/a','none','null')),'')


def audit(state):
    base=Path('out')/('connectivity-'+state+'.csv')
    features=[(shape(g),p) for g,p in records(state) if p.get('accessClass')==0 and g['type'] in ('LineString','MultiLineString')]
    lines,parent=sh.get_parts(metric([g for g,p in features]),return_index=True)
    rows=[]
    for a,b,link in candidates(lines):
        p,q=features[parent[a]][1],features[parent[b]][1]
        same=bool(label(p)) and label(p).casefold()==label(q).casefold()
        start,end=sh.transform(link,INVERSE.transform,interleaved=False).coords
        rows.append([state,int(same),round(link.length,1),*(round(x,6) for x in (*start,*end)),
                     p['kind'],p['source_id'],label(p),q['kind'],q['source_id'],label(q)])
    with base.open('w',encoding='utf-8',newline='') as f:
        w=csv.writer(f,lineterminator='\n')
        w.writerow('state same_label gap_m lon1 lat1 lon2 lat2 source1 id1 label1 source2 id2 label2'.split())
        w.writerows(sorted(rows,key=lambda r:(-r[1],r[2],r[3],r[4])))
    print(state,len(lines),'parts',len(rows),'candidate pairs',sum(r[1] for r in rows),'same label',flush=True)


if __name__=='__main__':
    for state in sys.argv[1:]:
        audit(state)
