"""Manual ITD names for routes already present in Idaho's local inventory."""
import json,requests
from concurrent.futures import ThreadPoolExecutor
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from merge_forest_roads import extract
from fetch_state_road_sources import CACHE,ITD,write
SOURCE=ITD+'/RoadNetwork_Other/MapServer/3'
FOLDER=CACHE/'ID'/'id_names_by_route'

def fetch(routes):
    FOLDER.mkdir(exist_ok=True,parents=True)
    def batch(start):
        wanted=routes[start:start+80]
        file=FOLDER/f'{start:06}.json'
        if file.exists() and json.loads(file.read_bytes())['ids']==wanted:
            return
        with requests.Session() as client:
            client.mount("https://",HTTPAdapter(max_retries=Retry(total=3,backoff_factor=1,status_forcelist=[429,500,502,503,504])))
            r=client.get(SOURCE+'/query',params=dict(f='geojson',outSR=4326,returnGeometry='true',
               outFields='RouteID,FullRoadName,FullRoadName1,FromMeasure,ToMeasure,OBJECTID',
               where="ToDate IS NULL AND LocError='NO ERROR' AND RouteID IN ('"+"','".join(wanted)+"')"),timeout=65)
            r.raise_for_status()
            j=r.json()
            if 'features' not in j or j.get('exceededTransferLimit') or j.get('properties',{}).get('exceededTransferLimit'):
                raise ValueError((start,str(j)[:150]))
            write(file,dict(ids=wanted,features=j['features']))
        if start%800==0:
            print(start,len(routes),flush=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(batch,range(0,len(routes),80)))

def future():
    u=ITD+'/RoadNetwork_Other/MapServer/0'
    j=requests.get(u+'/query',params={'where':'ToDate IS NULL AND FutureFacility IN (1,2)','returnIdsOnly':'true','f':'json'},timeout=20).json()
    folder=FOLDER.parent/'itd_future'
    folder.mkdir(exist_ok=True)
    for i in range(0,len(j['objectIds']),200):
        file=folder/f'{i:05}.json'
        ids=j['objectIds'][i:i+200]
        d=requests.get(u+'/query',params={'objectIds':','.join(map(str,ids)),'returnGeometry':'true','outFields':'RouteID,FutureFacility,LocError,FromMeasure,ToMeasure,OBJECTID','outSR':4326,'f':'geojson'},timeout=60).json()
        assert set(ids)=={x['properties']['OBJECTID'] for x in d['features']}
        write(file,d['features'])
    write(folder/'source.json',{'ids':j['objectIds'],'source':u})


if __name__=='__main__':
    future()
    fetch(sorted({p['RouteID'] for g,p in extract('ID','itd_road')}))
