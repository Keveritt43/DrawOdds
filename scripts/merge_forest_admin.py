"""Add ADMIN-only roads from the closed-road inventory without changing access classes."""
from collections import defaultdict
import csv
import json
import gzip
from pathlib import Path
import sys
from merge_forest_roads import extract
from road_evidence import ROOT,metric,index_lines,shape,sh,np,mapping
from reconcile_county_roads import corridor,read_tile
from merge_local_roads import keys
from fetch_forest_admin import URL

PILOTS={'ID':('idaho',['36','48','49','50','54']),'MT':('montana',['a620'])}


def screen(state):
    folder=ROOT/state.lower()
    meta=json.loads((folder/'index.json').read_bytes())
    rows=list(extract(state,'fs_admin'))
    paths=set(k for g,p in rows for k in keys(g.buffer(.0002),meta['tileScale']))
    veto={}
    for key in sorted(paths.intersection(meta['tiles'])):
        for row in read_tile(folder,key):
            p=row['properties']
            k=p['kind']
            if (p['accessClass'] in (0,2,3) or p.get('ownershipConflict') or
                k in ('fs_trail','fs_road','id_timber_road','blm_limited_road','blm_public_road','bma_route')):
                veto[k,p['source_id']]=row['geometry']
    name,pilots=PILOTS[state]
    for pilot in pilots:
        for row in json.loads(Path(f'public/{name}-access/{pilot}.geojson').read_bytes())['features']:
            p=row['properties']
            if row['geometry']['type'] in ('LineString','MultiLineString') and not p['kind'].startswith('usgs_'):
                veto[pilot,p['kind'],p['source_id']]=row['geometry']
    geom=metric([g for g,p in rows])
    lengths=sh.length(geom)
    hit=corridor(geom,index_lines(metric([shape(x) for x in veto.values()])))
    added=defaultdict(list)
    report=[]
    for (g,p),length,overlap in zip(rows,lengths,hit):
        assert p['openforuseto']=='ADMIN' and p['route_status']=='EX - EXISTING' and p['accessClass']==-1
        reason='short' if length<25 else 'overlap' if overlap>=min(25,length/2) else 'shown'
        report.append([state,p['source_id'],p['county'],p['id'],round(length,1),round(overlap,1),reason])
        if reason!='shown':
            continue
        simple=sh.set_precision(g.simplify(.000012),.000001)
        assert not simple.is_empty
        for key in keys(simple,meta['tileScale']):
            added[key].append(dict(type='Feature',geometry=mapping(simple),properties=p))
    assert added.keys()<=set(meta['tiles'])
    shown=[row for row in report if row[-1]=='shown']
    print(state,len(rows),len(shown),len(added),round(sum(r[4] for r in shown)/1609.344,2),flush=True)
    return meta,added,report


def run(write):
    results={state:screen(state) for state in PILOTS}
    if not write:
        return
    with open('docs/forest-admin-review.csv','w',newline='',encoding='utf8') as file:
        writer=csv.writer(file,lineterminator='\n')
        writer.writerow(['state','source_id','county','agency_route','meters','overlap_meters','screen'])
        for state,(meta,added,report) in results.items():
            writer.writerows(report)
            folder=ROOT/state.lower()
            meta['sources']['fs_admin']=URL
            meta['counts']['fs_admin']=sum(r[-1]=='shown' for r in report)
            for key in meta['tiles']:
                path=folder/(key+'.json.gz')
                old=read_tile(folder,key)
                items=[r for r in old if r['properties']['kind']!='fs_admin']
                if len(items)==len(old) and key not in added:
                    continue
                data=json.dumps(items+added[key],separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
                path.write_bytes(gzip.compress(data,compresslevel=6,mtime=0))
            (folder/'index.json').write_text(json.dumps(meta,separators=(',',':'))+'\n')


if __name__=='__main__':
    run(sys.argv[1:]==['--write'])
