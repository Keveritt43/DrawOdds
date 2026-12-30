"""Snapshot management polygons touching a 10 m search area around each gap. No owner details."""
import csv
import concurrent.futures
import json
import threading
from pathlib import Path

from audit_road_connectivity import INVERSE
from road_evidence import sh, metric
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

SERVICES={
    'ID':('https://gis1.idl.idaho.gov/arcgis/rest/services/Portal/Idaho_Surface_Management_Agency/MapServer/0','MGMT_AGNCY'),
    'MT':('https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1','ADMIN_AGENCY_CODE')
}
CACHE=Path('out/gap-land')
local=threading.local()


def locations():
    for state in SERVICES:
        with open('docs/road-gap-review.csv', encoding='utf8') as f:
            rows=[r for r in csv.DictReader(f) if r['state']==state]
        with open('docs/id-mt-gap-changes.csv', encoding='utf8') as f:
            rows.extend(dict(r,partial=True) for r in csv.DictReader(f)
                        if r['state']==state and r['change']=='partial or crossing')
        for r in rows:
            coords=[(float(r['lon'+i]),float(r['lat'+i])) for i in '12']
            line=metric([sh.LineString(coords)])[0]
            key=state+'-'+'-'.join(str(round(x*1e6)) for xy in coords for x in xy)
            yield key,r,line


def fetch(item):
    key,r,line=item
    path=CACHE/(key+'.json')
    if path.exists():
        return
    url,field=SERVICES[r['state']]
    if not hasattr(local,'session'):
        local.session=requests.Session()
        local.session.mount('https://',HTTPAdapter(max_retries=Retry(total=4,backoff_factor=1,
            status_forcelist=[429,500,502,503,504])))
    area=sh.transform(line.buffer(10,quad_segs=4),INVERSE.transform,interleaved=False)
    ring=[[round(x,8),round(y,8)] for x,y in area.exterior.coords]
    params=dict(f='json',where='1=1',geometry=json.dumps({'rings':[ring],'spatialReference':{'wkid':4326}}),
                geometryType='esriGeometryPolygon',inSR=4326,spatialRel='esriSpatialRelIntersects',
                outFields='OBJECTID,'+field,returnGeometry='false')
    response=local.session.get(url+'/query',params=params,timeout=45)
    response.raise_for_status()
    result=response.json()
    if 'features' not in result or result.get('exceededTransferLimit'):
        raise ValueError((key,str(result)[:190]))
    rows=[(p['attributes']['OBJECTID'],p['attributes'][field]) for p in result['features']]
    path.write_text(json.dumps(sorted(rows)),encoding='utf8')


if __name__=='__main__':
    CACHE.mkdir(exist_ok=True)
    items=list(locations())
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        calls={pool.submit(fetch,item):item[0] for item in items}
        for n,call in enumerate(concurrent.futures.as_completed(calls),1):
            if call.exception():
                print(calls[call],str(call.exception())[:180],flush=True)
            if n%100==0:
                print(n,flush=True)
    assert all((CACHE/(key+'.json')).exists() for key,r,line in items)
    print('Completed',len(items))
