"""Append matching state-reported highway rows to road tiles without replacing the base inventory."""
import gzip
import json
import sys
from collections import Counter,defaultdict
from fetch_hpms_west import BATCH,CACHE,STATES,URL
from road_evidence import ROOT,metric,shape,mapping,sh,np
from reconcile_county_roads import read_tile,SMALL
from merge_local_roads import keys

FULL={'ALL_MOTO_VEH','STRT_LGL_VEH','TECH_VEH_SHARED'}
KINDS=('hpms_state','hpms_local')


def vehicle(p):
    if p['kind']!='blm_public_road':
        return p['accessClass']
    if (str(p.get('PLAN_OHV_ROUTE_DSGNTN')).upper()!='OPEN' or
        str(p.get('PLAN_ACCESS_RSTRCT') or '').upper()!='NONE' or
        str(p.get('PLAN_SEASON_RSTRCT_CODE')).upper()!='NO'):
        return 1
    mode=p.get('PLAN_ALLOW_MODE_TRNSPRT')
    return 0 if mode in FULL else -1 if mode in SMALL else 1


def candidate(p,state):
    return (p['STATE_ID']==STATES[state] and p['DATA_YEAR']==2024 and p['OWNERSHIP'] in (1,2,3,4)
            and p['FACILITY_TYPE'] in (1,2) and p['IS_RESTRICTED'] is None
            and p['THROUGH_LANES']>0 and p['F_SYSTEM'] in range(1,8))


def restrictions(folder,meta):
    forbidden={}
    for tile in meta['tiles']:
        for r in read_tile(folder,tile):
            p=r['properties']
            k=p['kind']
            if k in KINDS:
                continue
            access=vehicle(p)
            if access==2 or p.get('ownershipConflict') or (k in ('blm_public_road','blm_limited_road','fs_road','fs_trail') and access!=0):
                forbidden[k,p['source_id']]=r['geometry']
    return sh.STRtree(metric([shape(g) for g in forbidden.values()]))


def additions(st,meta,restricted,stats):
    source=CACHE/st
    assert (source/'ready').exists()
    index=json.loads((source/'index.json').read_bytes())
    assert index['url']==URL
    ids=index['ids']
    for start in range(0,len(ids),BATCH):
        batch=json.loads(gzip.decompress((source/f'{start:07}.json.gz').read_bytes()))
        assert sorted(f['properties']['OBJECTID'] for f in batch)==ids[start:start+BATCH]
        for f in batch:
            assert candidate(f['properties'],st)
        stats['screened']+=len(batch)
        lines=[(shape(f['geometry']),f['properties']) for f in batch if f['geometry']]
        stats['null_geometry']+=len(batch)-len(lines)
        if not lines:continue
        projected=metric([g for g,p in lines])
        hit,other=restricted.query(projected,predicate='dwithin',distance=10)
        veto=set()
        if len(hit):
            overlap=sh.length(sh.intersection(projected[hit],sh.buffer(restricted.geometries[other],10)))
            veto=set(hit[overlap>=np.minimum(20,sh.length(projected[hit])*.5)])
        for i,(g,p) in enumerate(lines):
            if i in veto:
                stats['conflict']+=1
                continue
            if g.is_empty or g.geom_type not in ('LineString','MultiLineString') or projected[i].length<1:
                stats['degenerate']+=1
                continue
            tags=[key for key in keys(g,meta['tileScale']) if key in meta['tileSet']]
            if not tags:
                stats['outside']+=1
                continue
            kind='hpms_state' if p['OWNERSHIP']==1 else 'hpms_local'
            props=dict(kind=kind,source_id=str(p['OBJECTID']),accessClass=0,ROUTE_ID=p['ROUTE_ID'],
                       name=p['RouteName'],agency=p['OWNERSHIP'],county=p['COUNTY_ID'],facility=p['FACILITY_TYPE'])
            stats[kind]+=1
            stats['owner_'+str(p['OWNERSHIP'])]+=1
            yield tags,dict(type='Feature',geometry=mapping(g),properties=props)


def merge(st):
    if st in ('ID','MT'):
        raise ValueError('Use north_road_review.py for the additional state checks')
    folder=ROOT/st.lower()
    path=folder/'index.json'
    meta=json.loads(path.read_bytes())
    meta['tileSet']=set(meta['tiles'])
    stats=Counter()
    additions_by_tile=defaultdict(list)
    restricted=restrictions(folder,meta)
    for tags,f in additions(st,meta,restricted,stats):
        for tag in tags:additions_by_tile[tag].append(f)
    assert stats['hpms_state']+stats['hpms_local']>0
    assert stats['screened']==sum(stats[k] for k in (*KINDS,'conflict','degenerate','outside','null_geometry'))
    print(st,stats,flush=True)
    if '--apply' not in sys.argv:return
    for tile in meta['tiles']:
        before=read_tile(folder,tile)
        after=[]
        dirty=False
        for f in before:
            p=f['properties']
            if p['kind'] in KINDS:
                dirty=True
                continue
            new=vehicle(p)
            if p['accessClass']!=new:
                dirty=True
                p['accessClass']=new
            after.append(f)
        if dirty or tile in additions_by_tile:
            after.extend(additions_by_tile[tile])
            body=json.dumps(after,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
            (folder/(tile+'.json.gz')).write_bytes(gzip.compress(body,compresslevel=6,mtime=0))
    del meta['tileSet']
    for kind in KINDS:
        meta['sources'][kind]=URL
        meta['counts'][kind]=stats[kind]
    path.write_text(json.dumps(meta,separators=(',',':'))+'\n')
    (CACHE/st/'applied.json').write_text(json.dumps(dict(stats)))


if __name__=='__main__':
    for state in sys.argv[1:]:
        if state in STATES:merge(state)
