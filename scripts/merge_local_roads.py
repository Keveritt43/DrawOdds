"""Merge direct county evidence after reconcile_county_roads.py, before terrain generation."""
from local_road_sources import SOURCES
from reconcile_county_roads import read_tile, corridor
from road_evidence import ROOT, CACHE, metric, index_lines, sh, shape, mapping, np, Polygon
from collections import defaultdict, Counter
from pathlib import Path
import gzip, json, math, sys


def candidates(kind):
    folder = CACHE / 'local' / kind
    ids = json.loads((folder/'index.json').read_bytes())
    for i in range(0,len(ids),125):
        batch = json.loads((folder/f'{i}.json').read_bytes())
        assert [int(f['properties']['source_id']) for f in batch] == ids[i:i+125]
        for f in batch:
            if not f.get('geometry'):
                continue
            p = f['properties']
            if kind == 'missoula':
                if p['county'] != 'MISSOULA' or p['access'] not in ('Public','Private'):
                    continue
                private = p['access']=='Private'
                if not private and (p['jurisdiction'] not in ('City','County','State') or p['roadclass']=='Driveway'):
                    continue
                p['name'] = p.pop('fullroadname')
            elif kind == 'flathead':
                if p['Class']=='Forest Service Road' or p['Designation'] not in ('PUBLIC','PRIVATE'):
                    continue
                private = p['Designation']=='PRIVATE'
                p['name'] = p.pop('FullRdName')
            else:
                private = False
                if kind == 'yakima':
                    p['name'] = p.pop('RDNAME')
            line = sh.set_precision(shape(f['geometry']).simplify(.000015),.000001)
            if not line.is_empty and line.geom_type in ('LineString','MultiLineString'):
                yield line,p,private


def keys(line, scale):
    a,b,c,d = [math.floor(v*scale) for v in line.bounds]
    for x in range(a,c+1):
        for y in range(b,d+1):
            yield f'{x}_{y}'


def merge(state):
    folder = ROOT/state.lower()
    meta = json.loads((folder/'index.json').read_bytes())
    kinds = SOURCES[state]
    rows = [row for k in kinds for row in candidates(k)]
    tiles = {key for g,_,_ in rows for key in keys(g,meta['tileScale'])}
    groups = [[],[]]
    seen = set()
    for key in tiles.intersection(meta['tiles']):
        for f in read_tile(folder,key):
            p = f['properties']
            ident = p['kind'],p['source_id']
            if ident in seen or ident[0] in kinds:
                continue
            if p['accessClass']==0:
                groups[0].append(shape(f['geometry']))
            elif p['accessClass']==2 or p.get('ownershipConflict') or ident[0] in ('dnr_closure','dnrc_closure'):
                groups[1].append(shape(f['geometry']))
            seen.add(ident)
    if state=='WA':
        sheets = sh.STRtree([Polygon(s['coordinates']) for s in
            json.loads(Path('data/wa-green-dot-sheets.json').read_bytes()).values()])
    else:
        from mt_local_match import ownership
        _, restricted = ownership(index_lines)
    public = index_lines(metric(groups[0]))
    veto = index_lines(metric(groups[1]+[g for g,p,private in rows if private]))
    lines = metric([g for g,p,private in rows])
    length = sh.length(lines)
    overlap = corridor(lines,public)
    threshold = np.minimum(25,length*.5)
    conflict = corridor(lines,veto)>=threshold
    if state=='MT':
        conflict |= corridor(lines,restricted)>=threshold
    added = defaultdict(list)
    counts = Counter()
    for i,(g,p,private) in enumerate(rows):
        if length[i]<1:
            continue
        if private:
            if overlap[i]>=threshold[i]:
                continue
        elif conflict[i] or (state=='WA' and len(sheets.query(g,predicate='intersects'))):
            continue
        # A Yakima log number alone does not document public access.
        elif p['kind']=='yakima' and (length[i]<25 or overlap[i]<.995*length[i]):
            continue
        p['accessClass'] = 2 if private else 0
        counts[p['kind'],p['accessClass']] += 1
        f = dict(type='Feature',geometry=mapping(g),properties=p)
        for key in keys(g,meta['tileScale']):
            added[key].append(f)
    for key in sorted(set(meta['tiles'])|added.keys()):
        file = folder/(key+'.json.gz')
        old = read_tile(folder,key) if file.exists() else []
        data = [f for f in old if f['properties']['kind'] not in kinds]+added[key]
        if data!=old:
            payload=json.dumps(data,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
            file.write_bytes(gzip.compress(payload,compresslevel=6,mtime=0))
    meta['tiles']=sorted(set(meta['tiles'])|added.keys())
    for k,spec in kinds.items():
        meta['sources'][k]=spec[0]
        meta['counts'][k]=counts[k,0]+counts[k,2]
    (folder/'index.json').write_text(json.dumps(meta,separators=(',',':'))+'\n')
    print(state,counts,flush=True)


if __name__=='__main__':
    for state in sys.argv[1:]:
        merge(state)
