"""Add independently recorded forest access, easement polygons and county roads."""
import gzip
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path
from forest_sources import SPECS,CACHE
from merge_local_roads import keys
from reconcile_county_roads import corridor,read_tile
from road_evidence import ROOT,metric,index_lines,sh,shape,mapping,Polygon,np,supported


def extract(state,kind):
    folder=CACHE/state/kind
    assert (folder/'ready').exists()
    ids=set(json.loads((folder/'source.json').read_bytes())['ids'])
    for path in sorted(folder.glob('[0-9]*.json')):
        for f in json.loads(path.read_bytes()):
            p=f['properties']
            ids.remove(int(p['source_id']))
            yield shape(f['geometry']),p
    assert not ids


def candidates(state):
    missing=set(json.loads((CACHE/state/'fs_no_mvum.json').read_bytes()))
    for kind,*_ in SPECS[state]:
        for g,p in extract(state,kind):
            if kind=='fs_access':
                # Easement boundaries do not authorize vehicle travel.
                p['name']=p.pop('feature_name')
                p['RECORDING_NUMBER']=p.pop('recording_number')
                p.pop('restrictions')
                p['accessClass']=-1
                g=sh.make_valid(g)
                if g.geom_type not in ('Polygon','MultiPolygon'):
                    continue
            elif kind=='fs_basic':
                if (p['admin_org'] not in missing or p['openforuseto'] not in ('ALL','PUBLIC')
                    or p['route_status']!='EX - EXISTING' or (p['oper_maint_level'] or '')[:1] not in ('2','3','4','5')):
                    continue
                p['accessClass']=0
            elif kind=='lincoln':
                if p['Ownership'] not in ('County','City','State','Private') or p['Access']:
                    continue
                p['name']=p.pop('FullRoadName')
                p['accessClass']=2 if p['Ownership']=='Private' else 0
            elif kind=='beaverhead':
                if p['STATUS'] not in ('OPEN','ACTIVE'):
                    continue
                p['name']=p.pop('ROAD_NAME')
                p['accessClass']=0
            raw=sh.set_precision(g.simplify(.000004 if kind=='fs_access' else .000012),.000001)
            if not raw.is_empty:
                yield raw,p


def merge(state):
    folder=ROOT/state.lower()
    manifest=json.loads((folder/'index.json').read_bytes())
    sources={k:url for k,url,*_ in SPECS[state]}
    added=defaultdict(list)
    stats=Counter()
    def add(g,p):
        stats[p['kind'],p['accessClass']]+=1
        f=dict(type='Feature',geometry=mapping(g),properties=p)
        for key in keys(g,manifest['tileScale']):
            added[key].append(f)
    rows=[]
    for g,p in candidates(state):
        if p['kind']=='fs_access':
            add(g,p)
        else:
            rows.append((g,p))
    print(state,len(rows),stats,flush=True)
    groups=defaultdict(list)
    seen=set()
    tiles={k for g,p in rows for k in keys(g,manifest['tileScale'])}
    for key in sorted(tiles.intersection(manifest['tiles'])):
        for f in read_tile(folder,key):
            p=f['properties']
            k=p['kind']
            if k in sources or k in ('usgs_road','usgs_trail','usgs_county'):
                continue
            ident=k,p['source_id']
            if ident in seen:
                continue
            seen.add(ident)
            if p['accessClass']==0:
                groups['public'].append(shape(f['geometry']))
            elif p['accessClass']==2 or p.get('ownershipConflict') or k in ('dnr_closure','dnrc_closure','fs_road','fs_trail'):
                groups['veto'].append(shape(f['geometry']))
            if k=='mt_local':
                groups['local'].append(shape(f['geometry']))
    groups['veto'].extend(g for g,p in extract(state,'fs_closed_check'))
    groups['veto'].extend(g for g,p in rows if p['accessClass']==2)
    lines=metric([g for g,p in rows])
    length=sh.length(lines)
    threshold=np.minimum(25,length*.5)
    veto=corridor(lines,index_lines(metric(groups['veto'])))>=threshold
    if state=='MT':
        from mt_local_match import ownership
        _,limited=ownership(index_lines)
        veto |= corridor(lines,limited)>=threshold
        public=corridor(lines,index_lines(metric(groups['public'])))>=threshold
        local=supported(lines,index_lines(metric(groups['local'])))
    else:
        sheets=sh.STRtree([Polygon(v['coordinates']) for v in
            json.loads(Path('data/wa-green-dot-sheets.json').read_bytes()).values()])
    for i,(g,p) in enumerate(rows):
        if length[i]<1:
            continue
        if p['accessClass']==2:
            if not public[i]:
                add(g,p)
            continue
        if veto[i] or (state=='WA' and len(sheets.query(g,predicate='intersects'))):
            continue
        if p['kind']=='lincoln' and not local[i]:
            continue
        add(g,p)
    for key in sorted(set(manifest['tiles'])|added.keys()):
        file=folder/(key+'.json.gz')
        old=read_tile(folder,key) if file.exists() else []
        new=[r for r in old if r['properties']['kind'] not in sources]+added[key]
        if new!=old:
            payload=json.dumps(new,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
            file.write_bytes(gzip.compress(payload,compresslevel=6,mtime=0))
    manifest['tiles']=sorted(set(manifest['tiles'])|added.keys())
    manifest['sources'].update(sources)
    for k in sources:
        manifest['counts'][k]=sum(stats[k,i] for i in (-1,0,2))
    (folder/'index.json').write_text(json.dumps(manifest,separators=(',',':'))+'\n')
    print(state,'done',stats,flush=True)


if __name__=='__main__':
    for state in sys.argv[1:]:
        merge(state)
