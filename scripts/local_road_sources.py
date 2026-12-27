"""Manual county road extracts. Verify the exact returned object IDs for each batch."""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from fetch_state_road_sources import CACHE, requests, Retry, HTTPAdapter

SOURCES = {
    "MT": {
    "flathead":("https://maps.flathead.mt.gov/server/rest/services/IMA/Transportation/MapServer/7","Designation IN ('PUBLIC','PRIVATE')","FullRdName,Designation,Class"),
    "missoula":("https://gis.missoulacounty.us/arcgis/rest/services/Base/Base/MapServer/21","status='A'","fullroadname,access,jurisdiction,roadclass,county,status")},
    "WA": {
    "king":("https://gismaps.kingcounty.gov/arcgis/rest/services/Roads/KingCo_Roads/MapServer/3","1=1",""),
    "yakima":("https://maps.yakimacounty.us/server/rest/services/CountyRoads/RoadSegments/MapServer/0","LOG > 0","RDNAME,LOG,FFC")}}
def get(u,**kw):
    with requests.Session() as s:
        s.mount('https://',HTTPAdapter(max_retries=Retry(total=3,backoff_factor=.5,status_forcelist=[429,502,503,504])))
        r=s.get(u+'/query',params=kw,timeout=30)
        r.raise_for_status()
        j=r.json()
        if 'error' in j:raise ValueError(j['error'])
        return j

def fetch(k,spec):
    u,w,fields=spec
    folder=CACHE/'local'/k
    folder.mkdir(parents=True,exist_ok=True)
    (folder/'index.json').unlink(missing_ok=True)
    index=get(u,where=w,returnIdsOnly='true',f='json')
    oid=index['objectIdFieldName']
    ids=sorted(index['objectIds'])
    assert ids and len(ids)==len(set(ids))
    print(k,len(ids),flush=True)
    def batch(i):
        path=folder/f'{i}.json'
        target=ids[i:i+125]
        if '--resume' in sys.argv and path.exists() and [r['properties']['source_id'] for r in json.loads(path.read_bytes())]==list(map(str,target)):return
        d=get(u,objectIds=','.join(map(str,target)),outFields=','.join(filter(None,[oid,fields])),outSR=4326,returnGeometry='true',f='geojson')
        result={}
        for r in d['features']:
            p=r['properties']
            ident=p.pop(oid)
            p.update(kind=k,source_id=str(ident))
            result[ident]=r
        assert sorted(result)==target
        path.write_text(json.dumps([result[n] for n in target]))
    with ThreadPoolExecutor(3) as pool:list(pool.map(batch,range(0,len(ids),125)))
    (folder/'index.json').write_text(json.dumps(ids))
    print(k,'done',flush=True)
if __name__=='__main__':
    names=set(sys.argv[1:])-{'--resume'}
    unknown=names-{k for group in SOURCES.values() for k in group}
    if unknown:raise ValueError(unknown)
    with ThreadPoolExecutor(4) as pool:
        jobs=[pool.submit(fetch,k,v) for group in SOURCES.values() for k,v in group.items() if not names or k in names]
        for job in jobs:job.result()
