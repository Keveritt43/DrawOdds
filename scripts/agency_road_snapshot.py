"""Download the public source layers used by the Idaho and Montana restriction review."""
import json
from pathlib import Path
from district_sources import BLM_ID
from fetch_state_road_sources import DNRC_ROADS,query

CACHE=Path('out/gap-full')
SPECS=[
    (DNRC_ROADS,"Jurisdict='P - PRIVATE' OR System='P - PRIVATE'",CACHE/'mt-private.json'),
    (BLM_ID,"PLAN_ROUTE_DSGNTN_AUTH='BLM' AND (PLAN_OHV_ROUTE_DSGNTN='CLOSED' OR PLAN_ACCESS_RSTRCT IN ('ALL','ADMIN ONLY','AUTHORIZED/PERMITTED USER ONLY'))",Path('out/agency-closed.json')),
    ('https://gis.achdidaho.org/server/rest/services/Maintenance/Road_Centerline/MapServer/7',
     "Private='Y'",CACHE/'achd_street.json')
]


def snapshot(url,where,path):
    ids=sorted(query(url,where=where,returnIdsOnly='true',f='json')['objectIds'])
    records=[]
    for start in range(0,len(ids),150):
        batch=query(url,objectIds=','.join(map(str,ids[start:start+150])),outFields='*',
                    returnGeometry='true',outSR=4326,f='geojson')
        assert not batch.get('exceededTransferLimit')
        records.extend(batch['features'])
    assert ids and sorted(r['properties']['OBJECTID'] for r in records)==ids
    path.write_text(json.dumps(records))
    print(path,len(records))


if __name__=='__main__':
    CACHE.mkdir(parents=True,exist_ok=True)
    for spec in SPECS:
        snapshot(*spec)
