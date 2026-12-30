"""Check MT gap endpoints against the Ashland District MVUM and DNRC records."""
import csv
import json
from pathlib import Path
from fetch_state_road_sources import FS, DNRC_ROADS, query, write
from gap_land import locations
from gap_records import metric, shape, covers


def records(name,url,where):
    cache=Path('out/ashland-'+name+'.json')
    if not cache.exists():
        data=query(url,where=where,outFields='*',returnGeometry='true',outSR=4326,f='geojson')
        assert data['features'] and not data.get('exceededTransferLimit')
        write(cache,data['features'])
    data=json.loads(cache.read_bytes())
    return list(zip(metric([shape(f['geometry']) for f in data]),[f['properties'] for f in data]))


def build():
    fs=records('mvum',FS+'/4',"id IN ('4094','4095') AND districtname = 'Ashland Ranger District'")
    mt=records('dnrc',DNRC_ROADS,"RoadName2 IN ('4094','40946','4095') AND Status = 'Closed to Motorized Use'")
    print(len(fs),len(mt))
    file=Path('public/road-facilities/mt-gaps.geojson')
    data=json.loads(file.read_bytes())
    selected=[s for k,r,s in locations() if r['state']=='MT' and int(r['near_public'] if r.get('partial') else r['public_samples'])]
    rows=[]
    for f,line in zip(data['features'],selected,strict=True):
        p=f['properties']
        if not p.get('travelConflict') and 'mvum/' not in p.get('roadSourceIds',''):
            continue
        point=metric([shape(f['geometry'])])[0]
        assert line.centroid.distance(point)<.2
        federal=[(g,r) for g,r in fs if g.distance(line)<1 and not r['passengervehicle']]
        closures=[(g,r) for g,r in mt if g.distance(line)<1]
        assert len(federal)==1 and len(closures)==int(bool(p.get('travelConflict')))
        road,r=federal[0]
        assert r['jurisdiction']=='C - COUNTY, PARISH, BOROUGH'
        assert r['mvum_symbol_name']=='Roads open to highway legal vehicles only, Yearlong'
        assert all(r[field] is None for field in ('passengervehicle','highclearancevehicle','truck'))
        p.update(ashlandRoute=r['id'],ashlandRecord=r['globalid'],countySpan=covers(road,line))
        if closures:
            closure,c=closures[0]
            assert c['Status']=='Closed to Motorized Use'
            p.update(dnrcRoute=c['RoadName2'],dnrcRecord=c['GlobalID'],closureSpan=covers(closure,line))
        rows.append([*f['geometry']['coordinates'],p['route'],r['id'],r['globalid'],round(r['bmp'],3),
                     round(r['emp'],3),int(p['countySpan']),p.get('dnrcRoute',''),p.get('dnrcRecord',''),
                     int(p['closureSpan']) if closures else ''])
    assert len(rows)==15
    with open('docs/mt-ashland-road-gaps.csv','w',encoding='utf8',newline='') as out:
        writer=csv.writer(out,lineterminator='\n')
        writer.writerow('longitude latitude gap mvum_route mvum_guid from_mi to_mi county_span dnrc_route dnrc_guid closure_span'.split())
        writer.writerows(rows)
    file.write_text(json.dumps(data,separators=(',',':'))+'\n',encoding='utf8',newline='\n')


if __name__=='__main__':
    build()
