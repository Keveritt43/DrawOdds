"""Restore only actual short county geometries joining two verified same-name segments."""
from collections import defaultdict
import gzip
import json
import sys
from merge_forest_roads import extract, keys, read_tile
from road_evidence import ROOT, records, metric, sh, shape, mapping, nearby
from mt_local_match import ownership


def ends(g):
    return (g.coords[0],g.coords[-1])


def review():
    verified=defaultdict(set)
    existing=set()
    local=[]
    blue=[]
    veto=[]
    for geo,p in records('MT'):
        kind=p['kind']
        if kind=='lincoln':
            existing.add(str(p['source_id']))
            if p['accessClass']==0:
                for part in sh.get_parts(shape(geo)):
                    for pt in ends(part):
                        verified[p['name'],pt].add(str(p['source_id']))
        if p.get('accessClass')==0:
            blue.append(shape(geo))
        if kind=='mt_local' and not p.get('ownershipConflict'):
            local.append(shape(geo))
        if p.get('accessClass')==2 or p.get('ownershipConflict') or kind in ('dnrc_closure','dnr_closure','fs_trail','fs_admin') or (kind=='fs_road' and p['accessClass']!=0):
            veto.append(shape(geo))
    veto.extend(g for g,p in extract('MT','fs_closed_check'))
    for g,p in extract('MT','lincoln'):
        if p['Ownership']=='Private' or p['Access']:
            veto.append(g)
    blue=sh.STRtree(metric(blue))
    local=sh.STRtree(metric(local))
    veto=sh.STRtree(metric(veto))
    public,restricted=ownership(sh.STRtree)
    for raw,p in extract('MT','lincoln'):
        name=p['FullRoadName']
        if not name or p['Ownership']!='County' or p['Access'] or str(p['source_id']) in existing:
            continue
        g=sh.set_precision(raw.simplify(.000012),.000001)
        if g.is_empty or g.geom_type!='LineString' or g.is_ring:
            continue
        a,b=ends(g)
        if not any(x!=y for x in verified[name,a] for y in verified[name,b]):
            continue
        line=metric([raw])[0]
        if not 1<=line.length<25:
            continue
        points=sh.points(sh.get_coordinates(sh.segmentize(line,2)))
        if nearby(blue,points,2).all():
            continue
        ok=all(nearby(index,points,10).all() for index in (local,public))
        blocked=any(len(index.query(line,predicate='dwithin',distance=10)) for index in (veto,restricted))
        print(name,p['source_id'],round(line.length,2),ok,blocked,flush=True)
        if ok and not blocked:
            p['name']=p.pop('FullRoadName')
            p['accessClass']=0
            yield g,p


def apply(rows):
    folder=ROOT/'mt'
    path=folder/'index.json'
    meta=json.loads(path.read_bytes())
    additions=defaultdict(list)
    for g,p in rows:
        for key in keys(g,meta['tileScale']):
            assert key in meta['tiles']
            additions[key].append(dict(type='Feature',geometry=mapping(g),properties=p))
    for key,features in additions.items():
        data=read_tile(folder,key)+features
        payload=json.dumps(data,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
        (folder/(key+'.json.gz')).write_bytes(gzip.compress(payload,compresslevel=6,mtime=0))
    meta['counts']['lincoln']+=len(rows)
    path.write_text(json.dumps(meta,separators=(',',':'))+'\n')


if __name__=='__main__':
    rows=list(review())
    print('eligible',len(rows),flush=True)
    if rows and '--apply' in sys.argv:
        apply(rows)
