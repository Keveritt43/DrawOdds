"""Manual BLM road rule snapshot for Idaho and Montana. No route joins or extensions."""
import json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

from fetch_state_road_sources import BLM, BOUNDS, query, write

FIELDS=('OBJECTID','ADMIN_ST','PLAN_ROUTE_DSGNTN_AUTH','PLAN_OHV_ROUTE_DSGNTN',
        'OHV_ROUTE_DSGNTN_LIM','OHV_DSGNTN_LIM_EXPLAIN','ROUTE_PLAN_ID','PLAN_MODE_TRNSPRT',
        'PLAN_ALLOW_MODE_TRNSPRT','PLAN_ADD_MODE_TRNSPRT_RSTRT_CD','PLAN_ACCESS_RSTRCT',
        'PLAN_SEASON_RSTRCT_CODE','ROUTE_PRMRY_NM','GlobalID')


def select(p,state):
    return (p['ADMIN_ST']==state and p['PLAN_ROUTE_DSGNTN_AUTH']=='BLM' and
            (p['OHV_DSGNTN_LIM_EXPLAIN'] or
             str(p['PLAN_ACCESS_RSTRCT']).upper() in ('AUTHORIZED/PERMITTED USER ONLY','ADMIN ONLY') or
             str(p['PLAN_SEASON_RSTRCT_CODE']).upper()=='YES'))


def download(pair):
    state,layer=pair
    url=BLM+'/'+str(layer)
    raw=Path(f'out/designation-{state}{layer}.json')
    if not raw.exists():
        ids=sorted(query(url,where='1=1',geometry=BOUNDS[state],geometryType='esriGeometryEnvelope',
                  inSR=4326,spatialRel='esriSpatialRelIntersects',returnIdsOnly='true',f='json')['objectIds'])
        fields={}
        for start in range(0,len(ids),800):
            result=query(url,objectIds=','.join(map(str,ids[start:start+800])),outFields=','.join(FIELDS),
                         returnGeometry='false',f='json')
            for f in result['features']:
                p=f['attributes']
                fields[p['OBJECTID']]=p
        assert sorted(fields)==ids
        write(raw,fields)
    rows=json.loads(raw.read_bytes())
    ids=sorted(p['OBJECTID'] for p in rows.values() if select(p,state))
    items=[]
    for i in range(0,len(ids),100):
        result=query(url,objectIds=','.join(map(str,ids[i:i+100])),outFields=','.join(FIELDS),
                     returnGeometry='true',outSR=4326,f='geojson')
        for f in result['features']:
            p=f['properties']
            assert all(p[k]==rows[str(p['OBJECTID'])][k] for k in FIELDS)
            assert f['geometry'] and f['geometry']['type'] in ('LineString','MultiLineString')
            items.append(f)
    assert sorted(f['properties']['OBJECTID'] for f in items)==ids
    print(state,layer,len(items),flush=True)
    write(Path(f'out/rules-{state}{layer}.json'),items)


if __name__=='__main__':
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(download,[(state,i) for state in ('ID','MT') for i in (0,1)]))
