"""Label Idaho local records and exclude ITD unbuilt stretches from the road layer."""
import csv
import gzip
import json
from collections import Counter,defaultdict
from pathlib import Path

from pyproj import Transformer
from fetch_itd_names import FOLDER
from merge_forest_roads import extract
from road_evidence import ROOT,sh,shape,mapping,metric
from reconcile_county_roads import read_tile


def index(routes):
    names=defaultdict(lambda:defaultdict(list))
    for start in range(0,len(routes),80):
        batch=json.loads((FOLDER/f'{start:06}.json').read_bytes())
        assert batch['ids']==routes[start:start+80]
        for row in batch['features']:
            p=row['properties']
            name=(p['FullRoadName'] or '').strip()
            if name.lower() in ('','future facility','unnamed','unknown','no name') or not row['geometry']:
                continue
            assert p['RouteID'] in batch['ids']
            names[p['RouteID']][name].append(shape(row['geometry']))
    future=defaultdict(list)
    folder=FOLDER.parent/'itd_future'
    ids=set(json.loads((folder/'source.json').read_bytes())['ids'])
    for start in range(0,len(ids),200):
        for row in json.loads((folder/f'{start:05}.json').read_bytes()):
            p=row['properties']
            ids.remove(p['OBJECTID'])
            assert p['FutureFacility'] in (1,2) and p['LocError']=='NO ERROR'
            future[p['RouteID']].append(shape(row['geometry']))
    assert not ids
    return names,future


def classify(line,spans):
    # The name must cover the whole line. Never choose the first of competing names.
    if line.length<10:
        return None
    hits=[name for name,span in spans.items() if span.covers(line)]
    return hits[0] if len(hits)==1 else None


def assemble():
    roads=list(extract('ID','itd_road'))
    names,future=index(sorted({p['RouteID'] for g,p in roads}))
    inv=Transformer.from_crs(5070,4326,always_xy=True)
    byroute=defaultdict(list)
    for g,p in roads:
        byroute[p['RouteID']].append((g,p))
    changes={}
    audit=[]
    for rid,rows in byroute.items():
        spans={k:sh.union_all(metric(gs)).buffer(3) for k,gs in names[rid].items()}
        planned=sh.union_all(metric(future[rid])).buffer(.5) if future[rid] else None
        for (g,p),m in zip(rows,metric([g for g,p in rows])):
            sid=p['source_id']
            updated=None
            if planned is not None:
                overlap=planned.intersection(m).length
                if overlap>4:
                    remaining=m.difference(planned)
                    audit.append([sid,rid,p['LRI_Jurisdiction_Primary'],p['accessClass'],round(m.length,2),round(overlap,2)])
                    if remaining.length<1:
                        changes[sid]=(rid,None,False)
                        continue
                    m=remaining
                    cut=sh.transform(m,inv.transform,interleaved=False)
                    updated=mapping(sh.set_precision(cut.simplify(.000015),.000001))
            changes[sid]=(rid,classify(m,spans),updated)
    return changes,audit


def apply(write=False):
    changes,audit=assemble()
    folder=ROOT/'id'
    meta=json.loads((folder/'index.json').read_bytes())
    seen=set()
    stats=Counter()
    for key in meta['tiles']:
        f=folder/(key+'.json.gz')
        records=[]
        dirty=False
        for row in read_tile(folder,key):
            p=row['properties']
            if p['kind']=='itd_road':
                sid=p['source_id']
                rid,name,geometry=changes[sid]
                assert p['RouteID']==rid
                if sid not in seen:
                    stats['excluded' if geometry is False else ('named' if name else 'unnamed')]+=1
                    seen.add(sid)
                if geometry is False:
                    dirty=True
                    continue
                if geometry:
                    row['geometry']=geometry
                    dirty=True
                if p.get('itdName')!=name:
                    dirty=True
                    if name:
                        p['itdName']=name
                    else:
                        p.pop('itdName',None)
            records.append(row)
        if dirty and write:
            data=json.dumps(records,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
            f.write_bytes(gzip.compress(data,compresslevel=6,mtime=0))
    assert len(seen)==meta['counts']['itd_road']
    print(stats,audit,flush=True)
    if write:
        meta['counts']['itd_road']-=stats['excluded']
        (folder/'index.json').write_text(json.dumps(meta,separators=(',',':'))+'\n')
        with open('docs/id-unbuilt.csv','w',newline='') as fh:
            writer=csv.writer(fh,lineterminator='\n')
            writer.writerow(['inventory_snapshot_id','route','jurisdiction','original_access_class','source_meters','unbuilt_overlap_meters'])
            writer.writerows(sorted(audit))


if __name__=='__main__':
    import sys
    apply(sys.argv[1:]==['--write'])
