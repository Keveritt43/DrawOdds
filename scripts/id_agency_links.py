"""Review short Idaho connectors using current ITD ownership, planning and travel records."""
import csv
import gzip
import json
import sys
from collections import defaultdict
from pathlib import Path
from fetch_state_road_sources import ITD, query
from road_evidence import ROOT, metric, shape, mapping, sh
from merge_local_roads import keys
from reconcile_county_roads import read_tile

LAYERS=['HPMS/MapServer/12','Planning/MapServer/0','HPMS/MapServer/5']
FIELDS=['Ownership','FunctionalClass','FacilityType']


def load(names):
    assert names and all(n.isalnum() for n in names)
    where="ToDate IS NULL AND LocError='NO ERROR' AND RouteID"
    for layer,field in zip(LAYERS,FIELDS):
        found=defaultdict(list)
        for start in range(0,len(names),15):
            batch=sorted(names)[start:start+15]
            clause=where+" IN ('"+"','".join(batch)+"')"
            data=query(ITD+'/'+layer,where=clause,outFields='OBJECTID,RouteID,'+field,outSR=4326,returnGeometry='true',f='geojson')
            assert not data.get('exceededTransferLimit') and len(data['features'])<1000
            for f in data['features']:
                p=f['properties']
                if f['geometry']:
                    found[p['RouteID']].append((p[field],str(p['OBJECTID']),shape(f['geometry'])))
        yield found


def review():
    folder=ROOT/'id'
    meta=json.loads((folder/'index.json').read_bytes())
    with open('out/connectivity-ID.csv') as src:
        rows=[r for r in csv.DictReader(src) if r['same_label']=='1' and r['label1'].isalnum()
              and r['source1'].startswith('itd') and r['source2'].startswith('itd')]
    owners,classes,facilities=load({r['label1'] for r in rows})
    for r in rows:
        name=r['label1']
        gap=metric([sh.LineString([(float(r['lon'+i]),float(r['lat'+i])) for i in '12'])])[0]
        for code,key,g in owners[name]:
            if code!=25 or g.geom_type!='LineString':
                continue
            line=metric([g])[0]
            if line.distance(gap.centroid)>5:
                continue
            result=dict(route=name,ownership_id=key,gap_m=r['gap_m'],class_id='',facility_id='',decision='hold - geometry differs')
            if sh.hausdorff_distance(line,gap)>3:
                yield result,None
                continue
            def cover(layer,codes):
                return next(((v,k) for v,k,a in layer[name] if v in codes and metric([a])[0].buffer(2).covers(line)),(None,''))
            fc,result['class_id']=cover(classes,(3,4,5))
            mode,result['facility_id']=cover(facilities,(2,))
            if not fc or not mode:
                result['decision']='hold - incomplete arterial or collector and two-way coverage'
                yield result,None
                continue
            adjacent=set()
            conflict=False
            for tile in keys(g.buffer(.0003),meta['tileScale']):
                if tile not in meta['tiles']:
                    continue
                for f in read_tile(folder,tile):
                    p=f['properties']
                    if p['kind']=='itd_hpms' and str(p['source_id'])==key:
                        conflict=True
                    if p.get('accessClass')==0 and p['kind'] in ('itd_road','itd_hpms') and p.get('RouteID')==name:
                        for i in '12':
                            if p['kind']==r['source'+i] and str(p['source_id'])==r['id'+i]:
                                adjacent.add(i)
                    if p.get('accessClass')==2 or p.get('ownershipConflict') or p['kind'] in ('fs_admin','fs_road','fs_trail','county_private','usgs_private'):
                        other=shape(f['geometry'])
                        if other.distance(g)<.0003 and metric([other])[0].distance(line)<=10:
                            conflict=True
            if conflict or len(adjacent)!=2:
                result['decision']='hold - conflict or missing adjacent verified route'
                yield result,None
                continue
            result['decision']='verified'
            props=dict(kind='itd_hpms',source_id=key,RouteID=name,Ownership=25,LocError='NO ERROR',
                       RouteSystemCode='OH',FunctionalClass=fc,FacilityType=mode,accessClass=0)
            yield result,dict(type='Feature',geometry=mapping(sh.set_precision(g,.000001)),properties=props)


def main():
    rows=list(review())
    with open('out/id-connectors.csv','w',newline='') as f:
        w=csv.DictWriter(f,fieldnames=rows[0][0].keys(),lineterminator='\n')
        w.writeheader()
        w.writerows(r for r,_ in rows)
    features=[f for _,f in rows if f]
    assert len({f['properties']['source_id'] for f in features})==len(features)
    print(len(rows),len(features))
    if '--apply' not in sys.argv:
        return
    assert Path('docs/id-connectors.csv').read_bytes()==Path('out/id-connectors.csv').read_bytes()
    folder=ROOT/'id'
    path=folder/'index.json'
    meta=json.loads(path.read_bytes())
    extra=defaultdict(list)
    for f in features:
        for tile in keys(shape(f['geometry']),meta['tileScale']):
            assert tile in meta['tiles']
            extra[tile].append(f)
    for tile,add in extra.items():
        payload=json.dumps(read_tile(folder,tile)+add,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
        (folder/(tile+'.json.gz')).write_bytes(gzip.compress(payload,compresslevel=6,mtime=0))
    meta['counts']['itd_hpms']+=len(features)
    path.write_text(json.dumps(meta,separators=(',',':'))+'\n')


if __name__=='__main__':
    main()
