"""Manual download of explicit ADMIN routes on the USFS closed-road layer."""
import json
from concurrent.futures import ThreadPoolExecutor
import requests
from fetch_state_road_sources import CACHE,write
URL='https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RoadBasic_01/MapServer/1'

def query(**params):
    response=requests.get(URL+'/query',params=params,timeout=65)
    response.raise_for_status()
    data=response.json()
    if data.get('error') or data.get('exceededTransferLimit'):
        raise ValueError(str(data)[:120])
    return data


def fetch(state):
    folder=CACHE/state/'fs_admin'
    folder.mkdir(exist_ok=True)
    where=f"county LIKE '{state} - %' AND route_status='EX - EXISTING' AND openforuseto='ADMIN'"
    ids=sorted(query(where=where,f='json',returnIdsOnly='true')['objectIds'])
    write(folder/'source.json',dict(url=URL,ids=ids))
    def batch(start):
        wanted=ids[start:start+100]
        file=folder/f'{start:06}.json'
        if file.exists() and sorted(int(r['properties']['source_id']) for r in json.loads(file.read_bytes()))==wanted:
            return
        rows=query(objectIds=','.join(map(str,wanted)),outFields='objectid,id,name,admin_org,county,openforuseto,route_status',returnGeometry='true',outSR=4326,f='geojson')['features']
        for r in rows:
            p=r['properties']
            assert p['openforuseto']=='ADMIN' and p['county'].startswith(state+' - ') and p['route_status']=='EX - EXISTING',p
            p.update(kind='fs_admin',source_id=str(p.pop('objectid')),accessClass=-1)
        assert sorted(int(r['properties']['source_id']) for r in rows)==wanted
        write(file,rows)
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(batch,range(0,len(ids),100)))
    kept=[]
    for start in range(0,len(ids),100):
        file=folder/f'{start:06}.json'
        rows=json.loads(file.read_bytes())
        valid=[r for r in rows if r.get('geometry') and r['geometry'].get('coordinates')]
        if len(rows)!=len(valid):
            print('no geometry',state,[r['properties']['source_id'] for r in rows if r not in valid])
            write(file,valid)
        kept.extend(int(r['properties']['source_id']) for r in valid)
    write(folder/'source.json',dict(url=URL,ids=sorted(kept)))
    (folder/'ready').write_text(str(len(kept)))
    print(state,len(ids),flush=True)

if __name__=='__main__':
    for state in ['MT','ID']:
        fetch(state)
