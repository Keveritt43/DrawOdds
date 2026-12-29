"""Append private classifications only. Do not change public routes or distance inputs."""
import gzip
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

from access_inventory import SOURCES
from audit_road_miles import boundaries
from merge_local_roads import keys
from reconcile_county_roads import corridor, read_tile
from road_evidence import ROOT, CACHE, index_lines, metric, np, sh, shape, mapping


def rows(kind):
    folder = CACHE/'local'/kind
    ids = json.loads((folder/'index.json').read_bytes())
    assert ids and len(ids) == len(set(ids))
    for i in range(0,len(ids),125):
        batch = json.loads((folder/f'{i}.json').read_bytes())
        assert [int(r['properties']['source_id']) for r in batch] == ids[i:i+125]
        yield from batch


def gates():
    grouped = defaultdict(list)
    for k, spec in SOURCES.items():
        if not spec['point']:
            continue
        for f in rows(k):
            p = f['properties']
            if not f.get('geometry'):
                print('No gate location',k,p['source_id'])
                continue
            g = shape(f['geometry'])
            assert g.geom_type=='Point' and -126<g.x<-101 and 30<g.y<50
            state = p.get('StateAbbr',spec['state'])
            fields = {key:str(p[key]).strip() for key in spec['fields'].split(',') if p.get(key)}
            grouped[state].append(dict(type='Feature',geometry=mapping(g),
                properties=dict(kind=k,source_id=p['source_id'],**fields)))
    for state,features in sorted(grouped.items()):
        print(state,Counter(f['properties']['kind'] for f in features))
        if '--apply' in sys.argv:
            Path(f'public/road-facilities/{state.lower()}-gates.geojson').write_text(
                json.dumps(dict(type='FeatureCollection',features=features),separators=(',',':'))+'\n')


def merge(state):
    folder = ROOT/state.lower()
    manifest = folder/'index.json'
    meta = json.loads(manifest.read_bytes())
    specs = {k:v for k,v in SOURCES.items() if not v['point'] and v['state']==state}
    counties = {name:sh.make_valid(g) for label,name,g in boundaries(state) if label=='county'}
    features = []
    stats = Counter()
    for k,spec in specs.items():
        county = counties[spec['agency'].removesuffix(' County')]
        for r in rows(k):
            p = r['properties']
            g = shape(r['geometry']) if r.get('geometry') else None
            if not g or g.geom_type not in ('LineString','MultiLineString') or not county.covers(g):
                stats[k,'missing or outside']+=1
                continue
            features.append((g,dict(kind=k,source_id=p['source_id'],name=(p.get(spec['fields']) or '').strip(),
                accessClass=2,countySource=spec['agency'])))
    tiles = {t for g,p in features for t in keys(g,meta['tileScale'])}
    public,rights = {},{}
    for t in sorted(tiles.intersection(meta['tiles'])):
        for f in read_tile(folder,t):
            p=f['properties']
            ident=p['kind'],p['source_id']
            if p['accessClass']==0 or p['kind']=='usgs_county':
                public[ident]=shape(f['geometry'])
            if p['kind'] in ('easement_line','easement_area','fs_access','id_timber_road','wa_dnr_public'):
                rights[ident]=shape(f['geometry'])
    if state!='WA':
        for f in json.loads(Path(f'public/road-facilities/{state.lower()}-rights.geojson').read_bytes())['features']:
            rights['fs_access',f['properties']['source_id']]=shape(f['geometry'])
    lines=metric([g for g,p in features])
    length=sh.length(lines)
    overlap=corridor(lines,index_lines(metric(list(public.values()))))
    easement=sh.STRtree(metric(list(rights.values())))
    additions=defaultdict(list)
    for i,(g,p) in enumerate(features):
        k=p['kind']
        if length[i]<1 or overlap[i]>=min(20,length[i]*.5):
            stats[k,'short or public overlap']+=1
            continue
        if len(easement.query(lines[i],predicate='dwithin',distance=10)):
            stats[k,'near access record']+=1
            continue
        stats[k,'added']+=1
        f=dict(type='Feature',geometry=mapping(g),properties=p)
        for key in keys(g,meta['tileScale']):
            additions[key].append(f)
    print(state,stats,flush=True)
    if '--apply' not in sys.argv:
        return
    for key in sorted(set(meta['tiles'])|additions.keys()):
        path=folder/(key+'.json.gz')
        old=read_tile(folder,key) if path.exists() else []
        if key not in additions and not any(f['properties']['kind'] in specs for f in old):
            continue
        new=[f for f in old if f['properties']['kind'] not in specs]+additions[key]
        payload=json.dumps(new,separators=(',',':'),allow_nan=False).encode()
        if json.loads(payload)!=old:
            path.write_bytes(gzip.compress(payload,compresslevel=6,mtime=0))
    meta['tiles']=sorted(set(meta['tiles'])|additions.keys())
    for k,spec in specs.items():
        meta['counts'][k]=stats[k,'added']
        meta['sources'][k]=spec['url']
    manifest.write_text(json.dumps(meta,separators=(',',':'))+'\n')


if __name__=='__main__':
    gates()
    for state in sorted({s['state'] for s in SOURCES.values() if not s['point']}):
        merge(state)
