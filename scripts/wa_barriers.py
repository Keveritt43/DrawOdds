"""Manual Washington barrier snapshot, separate from vehicle road classifications."""
import json
from collections import Counter
from pathlib import Path
from road_facilities import query

URL='https://gis.dnr.wa.gov/site3/rest/services/Transportation/Public_Forest_Roads/FeatureServer/1'


def snapshot():
    ids=sorted(query(URL,where='1=1',returnIdsOnly='true')['objectIds'])
    assert ids and len(ids)==len(set(ids))
    sites={}
    missing=set()
    for start in range(0,len(ids),300):
        batch=ids[start:start+300]
        data=query(URL,objectIds=','.join(map(str,batch)),outSR=4326,returnGeometry='true',
                   outFields='OBJECTID,RDBARR_LBL,RDBARR_STATUS_LBL')
        for row in data['features']:
            p=row['attributes']
            oid=p.pop('OBJECTID')
            assert oid in batch and oid not in sites
            g=row['geometry']
            if g['x']=='NaN' or g['y']=='NaN':
                missing.add(oid)
                continue
            assert -125<g['x']<-116 and 45<g['y']<49.1
            sites[oid]=dict(type='Feature',properties=dict(p,kind='dnr_gate',source_id=str(oid)),
                geometry=dict(type='Point',coordinates=[round(g['x'],6),round(g['y'],6)]))
    assert sorted(set(sites)|missing)==ids and sites
    print('Missing coordinates',len(missing))
    print(len(sites),Counter(f['properties']['RDBARR_STATUS_LBL'] for f in sites.values()))
    Path('public/road-facilities/wa-barriers.geojson').write_text(json.dumps(
        dict(type='FeatureCollection',features=[sites[k] for k in sorted(sites)]),separators=(',',':'))+'\n')


if __name__=='__main__':
    snapshot()
