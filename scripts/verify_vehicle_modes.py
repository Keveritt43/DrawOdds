"""Final access pass for Idaho and Montana. Unknown BLM vehicle classes stay unknown."""
from collections import Counter,defaultdict
import csv,gzip,json,sys
from district_sources import FULL,SPEC
from merge_forest_roads import extract
from merge_local_roads import keys
from road_evidence import ROOT,sh,metric,index_lines,shape,mapping,np
from reconcile_county_roads import read_tile,corridor


def supplement(meta,folder):
    roads=[(g,p) for g,p in extract('ID',SPEC[0])]
    originals,restricted={},{}
    for key in {k for g,p in roads for k in keys(g,meta['tileScale'])}.intersection(meta['tiles']):
        for row in read_tile(folder,key):
            p=row['properties']
            if p['kind']==SPEC[0]:
                continue
            keyid=p['kind'],p['source_id']
            if p['kind']=='blm_public_road' and p['accessClass']==0 and p.get('PLAN_ALLOW_MODE_TRNSPRT') in FULL:
                originals[keyid]=row['geometry']
            elif p['accessClass']==2 or p.get('ownershipConflict') or p['kind']=='blm_limited_road' or (p['kind']=='blm_public_road' and p['accessClass']==-1):
                restricted[keyid]=row['geometry']
    geom=metric([g for g,p in roads])
    length=sh.length(geom)
    matched,blocked=[corridor(geom,index_lines(metric([shape(g) for g in group.values()]))) for group in (originals,restricted)]
    added=defaultdict(list)
    count=0
    for i,(g,p) in enumerate(roads):
        if p['PLAN_ROUTE_DSGNTN_AUTH']!='BLM' or p['PLAN_ALLOW_MODE_TRNSPRT'] not in FULL:
            continue
        if length[i]<25 or matched[i]>=.99*length[i] or blocked[i]>=min(25,length[i]/2):
            continue
        p['accessClass']=0
        g=sh.set_precision(g.simplify(.000012),.000001)
        if g.is_empty:
            continue
        count+=1
        for k in keys(g,meta['tileScale']):
            added[k].append(dict(type='Feature',geometry=mapping(g),properties=p))
    meta['sources'][SPEC[0]]=SPEC[1]
    meta['counts'][SPEC[0]]=count
    print('ID state supplemental',count,flush=True)
    return added


def merge(state):
    folder=ROOT/state.lower()
    meta=json.loads((folder/'index.json').read_bytes())
    extra=supplement(meta,folder) if state=='ID' else defaultdict(list)
    changed=set()
    for key in sorted(set(meta['tiles'])|extra.keys()):
        f=folder/(key+'.json.gz')
        data=read_tile(folder,key) if f.exists() else []
        dirty=bool(extra[key])
        for row in data:
            p=row['properties']
            if p['kind']==SPEC[0]:
                dirty=True
            if p['kind']=='blm_public_road' and p['accessClass']==0 and p.get('PLAN_ALLOW_MODE_TRNSPRT') not in FULL:
                p['accessClass']=1
                changed.add(p['source_id'])
                dirty=True
        if dirty:
            payload=json.dumps([r for r in data if r['properties']['kind']!=SPEC[0]]+extra[key],separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
            f.write_bytes(gzip.compress(payload,compresslevel=6,mtime=0))
    if state=='ID':
        meta['tiles']=sorted(set(meta['tiles'])|extra.keys())
        (folder/'index.json').write_text(json.dumps(meta,separators=(',',':'))+'\n')
    print(state,'done',len(changed),flush=True)


if __name__=='__main__':
    for s in sys.argv[1:]:
        merge(s)
