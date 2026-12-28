"""Manual snapshot of mapped facilities. Never use these points as road evidence."""
from collections import Counter
import json
from pathlib import Path
import sys

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from fetch_state_road_sources import BOUNDS

FS = 'https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_InfraRecreationSites_01/MapServer/0'
BLM = 'https://gis.blm.gov/natl/rest/services/recreation/BLM_Natl_Recs_pts/MapServer/'
SOURCES = {
    'fs': (FS, "site_subtype='TRAILHEAD' AND development_status='EXISTING'",
           'objectid,site_cn,site_name,recarea_status,public_site_name,usda_portal_url'),
    'parking': (BLM+'8', "WEB_DISPLAY='YES'", 'OBJECTID,FET_NAME,GlobalID,WEB_LINK'),
    'blm': (BLM+'14', "WEB_DISPLAY='YES'", 'OBJECTID,FET_NAME,GlobalID,WEB_LINK'),
}
client = requests.Session()
client.mount('https://', HTTPAdapter(max_retries=Retry(total=3,backoff_factor=1,status_forcelist=[429,502,503,504])))


def query(url,**params):
    r=client.get(url+'/query',params=dict(f='json',**params),timeout=60)
    r.raise_for_status()
    data=r.json()
    if 'error' in data or data.get('exceededTransferLimit'):
        raise ValueError(str(data.get('error','Incomplete facility response')))
    return data


def snapshot(state):
    points=[]
    raw=Path('out/road-facilities')/state
    raw.mkdir(parents=True,exist_ok=True)
    for kind,(url,where,fields) in SOURCES.items():
        args=dict(geometry=BOUNDS[state],geometryType='esriGeometryEnvelope',inSR=4326,
                  spatialRel='esriSpatialRelIntersects',where=where)
        ids=sorted(query(url,returnIdsOnly='true',**args)['objectIds'] or [])
        print(state,kind,len(ids),flush=True)
        seen=set()
        for start in range(0,len(ids),200):
            batch=ids[start:start+200]
            response=query(url,objectIds=','.join(map(str,batch)),outFields=fields,
                           returnGeometry='true',outSR=4326,where=where)
            (raw/f'{kind}-{start}.json').write_text(json.dumps(response))
            for feature in response['features']:
                g=feature['geometry']
                p={k.lower():v for k,v in feature['attributes'].items()}
                assert p['objectid'] in batch and p['objectid'] not in seen
                seen.add(p['objectid'])
                key=p.get('site_cn') or p.get('globalid')
                assert key and -130<g['x']<-100 and 30<g['y']<51
                name=p.get('public_site_name') or p.get('site_name') or p.get('fet_name')
                status=p.get('recarea_status')
                props={'kind':kind,'key':key,'name':name or 'Unnamed site'}
                if status and status.lower() not in ('none','unknown','open'):
                    props['status']=status
                link=p.get('usda_portal_url') or p.get('web_link')
                if link and link.startswith(('https://www.fs.usda.gov/','https://www.blm.gov/')):
                    props['link']=link
                points.append({'type':'Feature','properties':props,'geometry':{'type':'Point',
                               'coordinates':[round(g['x'],6),round(g['y'],6)]}})
        assert seen==set(ids)
    assert len({(p['properties']['kind'],p['properties']['key']) for p in points})==len(points)
    print(state,Counter(p['properties'].get('status') for p in points).most_common(10),flush=True)
    path=Path('public/road-facilities')
    path.mkdir(exist_ok=True)
    data={'type':'FeatureCollection','features':sorted(points,key=lambda p:str(p['properties']['key']))}
    (path/(state.lower()+'.geojson')).write_text(json.dumps(data,separators=(',',':'))+'\n')


if __name__=='__main__':
    for state in sys.argv[1:]:
        snapshot(state)
