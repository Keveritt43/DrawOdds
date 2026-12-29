"""Manual download of 2024 state-submitted FHWA highway data. Do not run at startup."""
import gzip
import json
import sys
import time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import requests

URL='https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/HPMS_National_2024_FullJoin_FHWA/FeatureServer/0'
STATES={'ID':16,'MT':30,'CO':8,'WY':56,'UT':49,'OR':41,'NV':32,'AZ':4,'NM':35}
CACHE=Path('out/hpms-2024')
FIELDS='OBJECTID,STATE_ID,ROUTE_ID,DATA_YEAR,OWNERSHIP,F_SYSTEM,FACILITY_TYPE,IS_RESTRICTED,THROUGH_LANES,RouteName,COUNTY_ID'
BATCH=1000


def query(**params):
    for n in range(4):
        try:
            call=requests.get if 'returnIdsOnly' in params else requests.post
            r=call(URL+'/query',**({'params':params} if call==requests.get else {'data':params}),timeout=(15,90))
            r.raise_for_status()
            data=r.json()
            if 'error' in data or data.get('exceededTransferLimit'):
                raise ValueError(str(data.get('error','truncated results')))
            return data
        except (ValueError,requests.RequestException):
            if n==3:raise
            time.sleep(2**n)


def fetch(st):
    folder=CACHE/st
    folder.mkdir(exist_ok=True,parents=True)
    where=f'STATE_ID={STATES[st]} AND DATA_YEAR=2024 AND OWNERSHIP IN (1,2,3,4) AND FACILITY_TYPE IN (1,2) AND IS_RESTRICTED IS NULL AND F_SYSTEM BETWEEN 1 AND 7 AND THROUGH_LANES>0'
    path=folder/'index.json'
    if not path.exists():
        ids=sorted(query(where=where,returnIdsOnly='true',f='json')['objectIds'])
        assert ids and len(set(ids))==len(ids)
        path.write_text(json.dumps(dict(ids=ids,where=where,url=URL)))
    meta=json.loads(path.read_bytes())
    assert meta['url']==URL and meta['where']==where
    ids=meta['ids']
    print(st,len(ids),flush=True)
    def batch(i):
        file=folder/f'{i:07}.json.gz'
        if file.exists():return
        subset=ids[i:i+BATCH]
        data=query(objectIds=','.join(map(str,subset)),outFields=FIELDS,returnGeometry='true',outSR=4326,geometryPrecision=6,f='geojson')
        rows=data['features']
        assert sorted(row['properties']['OBJECTID'] for row in rows)==subset
        tmp=file.with_suffix('.tmp')
        tmp.write_bytes(gzip.compress(json.dumps(rows,separators=(',',':')).encode(),compresslevel=3))
        tmp.replace(file)
    with ThreadPoolExecutor(max_workers=3) as pool:
        for n,_ in enumerate(pool.map(batch,range(0,len(ids),BATCH))):
            if n%25==0:print(st,n,flush=True)
    (folder/'ready').touch()


if __name__=='__main__':
    for state in sys.argv[1:]:
        fetch(state)
