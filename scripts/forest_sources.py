"""Manual road and access cross-check sources. Use a fresh cache for a new snapshot."""
from concurrent.futures import ThreadPoolExecutor
from fetch_state_road_sources import fetch_source, BOUNDS, FS as MVUM, query, write, CACHE

FS = 'https://apps.fs.usda.gov/arcx/rest/services/EDW/'
FOREST = ('fs_basic', FS+'EDW_RoadBasic_01/MapServer/0', '1=1',
          'id,name,openforuseto,oper_maint_level,route_status,symbol_name,admin_org')
EASEMENT = ('fs_access', FS+'EDW_MAPLandEasement_01/MapServer/0', '1=1',
            'feature_name,recording_number,agency_unit,restrictions')
BEAVERHEAD = ('beaverhead','https://services6.arcgis.com/4Q5KtBdRdkRWZXQ9/arcgis/rest/services/ActiveCountyRoads/FeatureServer/0',
              '1=1','ROAD_NAME,STATUS,NUMB')
LINCOLN = ('lincoln','https://services.arcgis.com/M8seqoJdDgYgyFge/arcgis/rest/services/NG911_Core_Data_VIEWER/FeatureServer/2',
           'Ownership IS NOT NULL','FullRoadName,Ownership,Access,RD_CLASS')
SPECS = {'MT':[FOREST,EASEMENT,BEAVERHEAD,LINCOLN],'WA':[FOREST,EASEMENT]}

def districts(state):
    data = query(MVUM+'/13',where='1=1',geometry=BOUNDS[state],
                 geometryType='esriGeometryEnvelope',inSR=4326,
                 spatialRel='esriSpatialRelIntersects',f='json',
                 returnGeometry='false',outFields='*')
    assert not data.get('exceededTransferLimit')
    rows=[{k.split('.')[-1]:v for k,v in f['attributes'].items()} for f in data['features']]
    codes=sorted({r['districtorgcode'] for r in rows if not r['roadmvum']})
    assert codes and all(c.isdigit() for c in codes)
    return codes


def closed(state):
    codes=districts(state)
    write(CACHE/state/'fs_no_mvum.json',codes)
    fetch_source(state,('fs_closed_check',FS+'EDW_RoadBasic_01/MapServer/1',
                        'admin_org IN ('+','.join("'"+c+"'" for c in codes)+')','id,admin_org'))


if __name__=='__main__':
    with ThreadPoolExecutor(4) as pool:
        jobs=[pool.submit(fetch_source,s,spec) for s in SPECS for spec in SPECS[s]]
        for j in jobs:
            j.result()
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(closed,SPECS))
