"""Pull active Idaho ownership, facility, lanes and surface for the road gap review."""
import concurrent.futures
import json
from pathlib import Path
from gap_land import locations
import requests
from fetch_state_road_sources import ITD,query
from audit_road_connectivity import INVERSE

BASE=ITD+'/HPMS/MapServer/'
def download(index):
    url=BASE+str(index)
    target=Path(f'out/gap-itd-{index}.json')
    meta=requests.get(url,params={'f':'json'},timeout=30).json()
    print(index,[a['name'] for a in meta['fields']],flush=True)
    Path(f'out/gap-itd-meta-{index}.json').write_text(json.dumps(meta))
    if target.exists():return
    items=[INVERSE.transform(*line.centroid.coords[0]) for key,r,line in locations() if r['state']=='ID']
    ids=set()
    for start in range(0,len(items),20):
        rings=[]
        for x,y in items[start:start+20]:
            a,b=.00019,.000135
            rings.append([[round(x+i*a,7),round(y+j*b,7)] for i,j in [(-1,-1),(-1,1),(1,1),(1,-1),(-1,-1)]])
        params=dict(where="ToDate IS NULL AND LocError='NO ERROR'",geometry=json.dumps(dict(rings=rings,spatialReference=dict(wkid=4326)),separators=(',',':')),
                    inSR=4326,geometryType='esriGeometryPolygon',spatialRel='esriSpatialRelIntersects',returnIdsOnly='true',f='json')
        result=query(url,**params)
        ids.update(result['objectIds'] or [])
    result=[]
    fields=[i['name'] for i in meta['fields'] if i['name'] in ('RouteID','Ownership','LocError','ToDate','FacilityType','ThroughLanes','SurfaceType','OBJECTID','Through_Lanes','Surface_Type')]
    print(index,len(ids),fields,flush=True)
    ids=sorted(ids)
    for i in range(0,len(ids),100):
        result.extend(query(url,objectIds=','.join(map(str,ids[i:i+100])),outSR=4326,
            outFields=','.join(fields),returnGeometry='true',f='geojson')['features'])
    assert sorted(f['properties']['OBJECTID'] for f in result)==ids
    target.write_text(json.dumps(result))
    print('Complete',index,len(result),flush=True)

if __name__=='__main__':
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        list(pool.map(download,[12,5,25,21]))
