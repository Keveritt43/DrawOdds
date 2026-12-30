"""Manual Idaho and Montana private road review. Preserve access agreements and public classifications."""
import csv
import gzip
import hashlib
import json
import sys
from collections import Counter,defaultdict
from pathlib import Path
from audit_road_miles import boundaries
from fetch_state_road_sources import DNRC_ROADS
from merge_local_roads import keys
from north_road_review import RIGHTS,significant
from reconcile_county_roads import read_tile
from road_evidence import ROOT,index_lines,records,metric,shape,mapping,sh

CACHE=Path('out/gap-full')
SOURCES={'MT':('dnrc_private',DNRC_ROADS),'ID':('achd_private','https://gis.achdidaho.org/server/rest/services/Maintenance/Road_Centerline/MapServer/7')}


def eligible(p):
    return (p['Source']=='USFS MVUM Plus' and p['Status']=='EX - EXISTING'
            and p['System']=='P - PRIVATE' and p['Jurisdict'] in
            ('P - PRIVATE','P - PLUM CREEK LUMBER CO','P - STIMSON','P - WEYERHAEUSER')
            and not p['OpenForUseTo'])


def candidates(state):
    if state=='MT':
        for f in json.loads((CACHE/'mt-private.json').read_bytes()):
            p=f['properties']
            if not f.get('geometry') or not eligible(p):
                continue
            name=(p['RoadName'] or '').strip()
            if name.upper() in ('NO NAME','UNKNOWN','UNNAMED','N/A','NULL'):
                name=''
            yield shape(f['geometry']),p['GlobalID'],name,p['OBJECTID']
    else:
        for f in json.loads((CACHE/'achd_street.json').read_bytes()):
            p=f['properties']
            if p['Private']=='Y' and p['Unplatted']=='N' and f.get('geometry'):
                yield shape(f['geometry']),str(p['OBJECTID']),p['StrtConcat'],p['PermID']


def screen(st):
    kind,url=SOURCES[st]
    areas=[sh.make_valid(g) for level,n,g in boundaries(st) if level=='county' and (st=='MT' or n=='Ada')]
    outline=sh.union_all(areas)
    sh.prepare(outline)
    raw=list(candidates(st))
    assert len({k for g,k,n,oid in raw})==len(raw)
    paths=sh.segmentize(metric([g for g,k,n,oid in raw]),3)
    blue,private,rights=[],[],[]
    for geo,p in records(st):
        k=p['kind']
        if k==kind or k=='usgs_private':
            continue
        if k in RIGHTS or k in ('bma_area','bma_route','bma_restricted','bma_closed','access_yes','access_agreement','id_timber_road'):
            rights.append(shape(geo))
        elif p['accessClass'] in (0,3) or p.get('ownershipConflict'):
            blue.append(shape(geo))
        elif p['accessClass']==2:
            private.append(shape(geo))
    overlap=significant(paths,index_lines(metric(blue)))
    duplicate=significant(paths,index_lines(metric(private)))
    agreements=sh.STRtree(metric(rights))
    stats=Counter()
    for i,(g,key,name,ref) in enumerate(raw):
        if paths[i].length<10 or not outline.covers(g):
            result='short or outside'
        elif overlap[i]:
            result='public or conflicting'
        elif duplicate[i]:
            result='prior private'
        elif len(agreements.query(paths[i],predicate='dwithin',distance=10)):
            result='access review'
        else:
            result='include'
        stats[result]+=1
        yield g,key,name,ref,result
    print(st,stats,flush=True)


def publish(st,apply=False):
    kind,url=SOURCES[st]
    folder=ROOT/st.lower()
    meta=json.loads((folder/'index.json').read_bytes())
    changes=defaultdict(list)
    audit=[]
    digest=hashlib.sha256()
    count=0
    for g,key,name,ref,result in screen(st):
        audit.append([st,key,ref,(name or '').strip(),result])
        if result!='include':
            continue
        line=sh.set_precision(g,.000001)
        assert not line.is_empty and line.geom_type in ('LineString','MultiLineString')
        p=dict(kind=kind,accessClass=2,source_id=key,name=name)
        if st=='ID':
            p['PermID']=ref
        f=dict(type='Feature',geometry=mapping(line),properties=p)
        digest.update(json.dumps(f,sort_keys=True).encode())
        for tile in keys(line,meta['tileScale']):
            changes[tile].append(f)
        count+=1
    plan=dict(count=count,digest=digest.hexdigest(),tiles=len(changes))
    print(st,plan,flush=True)
    path=CACHE/(st+'-private-plan.json')
    if not apply:
        path.write_text(json.dumps(plan))
        return
    if json.loads(path.read_bytes())!=plan:
        raise ValueError('Review changed preview before publishing')
    with open(f'docs/{st.lower()}-private-road-review.csv','w',encoding='utf8',newline='') as out:
        w=csv.writer(out,lineterminator='\n')
        w.writerow(['state','source_id','record_reference','name','review'])
        w.writerows(audit)
    for tile in sorted(set(meta['tiles'])|set(changes)):
        file=folder/(tile+'.json.gz')
        before=read_tile(folder,tile) if file.exists() else []
        after=[f for f in before if f['properties']['kind']!=kind]+changes[tile]
        if before!=after:
            file.write_bytes(gzip.compress(json.dumps(after,separators=(',',':')).encode(),compresslevel=6,mtime=0))
    meta['counts'][kind]=count
    meta['sources'][kind]=url
    meta['tiles']=sorted(set(meta['tiles'])|set(changes))
    (folder/'index.json').write_text(json.dumps(meta,separators=(',',':'))+'\n',newline='\n')


if __name__=='__main__':
    for state in sys.argv[1:]:
        if state in SOURCES:
            publish(state,'--apply' in sys.argv)
