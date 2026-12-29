"""Query route designations at the midpoints of the actual review pairs, in batches."""
import csv
import json
from pathlib import Path
from district_sources import BLM_ID, SPEC
from fetch_state_road_sources import query, write

FOREST='https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RoadBasic_01/MapServer/'
LAYERS={
    'blm':(BLM_ID,SPEC[-1]),
    'forest':(FOREST+'0','id,name,openforuseto,route_status,oper_maint_level,jurisdiction'),
    'closed':(FOREST+'1','id,name,openforuseto,route_status,oper_maint_level,jurisdiction')
}


def fetch(key,points):
    url,fields=LAYERS[key]
    found={}
    ids=set()
    for i in range(0,len(points),20):
        rings=[]
        for x,y in points[i:i+20]:
            dx,dy=.00022,.00015
            rings.append([[x-dx,y-dy],[x-dx,y+dy],[x+dx,y+dy],[x+dx,y-dy],[x-dx,y-dy]])
        geometry=dict(rings=rings,spatialReference=dict(wkid=4326))
        result=query(url,where='1=1',geometry=json.dumps(geometry),geometryType='esriGeometryPolygon',
                     inSR=4326,outSR=4326,spatialRel='esriSpatialRelIntersects',
                     returnIdsOnly='true',f='json')
        if 'objectIds' not in result:
            raise ValueError(str(result)[:240])
        ids.update(result['objectIds'] or [])
        print(key,i,len(ids),flush=True)
    ordered=sorted(ids)
    for i in range(0,len(ids),125):
        result=query(url,objectIds=','.join(map(str,ordered[i:i+125])),
                     outFields='OBJECTID,'+fields,returnGeometry='true',outSR=4326,f='geojson')
        for f in result['features']:
            p=f['properties']
            number=next((v for k,v in p.items() if k.lower().endswith('objectid')),f.get('id'))
            if number is None or not f.get('geometry'):
                raise ValueError((key,i,f.get('id'),str(p)[:180]))
            found[number]=f
        print(key,i,len(found),flush=True)
    if ids!=set(found):
        raise ValueError((key,len(ids),len(found)))
    write(Path('out/connection-'+key+'.json'),list(found.values()))


if __name__=='__main__':
    with open('docs/road-gap-review.csv',encoding='utf8') as f:
        rows=[r for r in csv.DictReader(f) if r['state'] in ('ID','MT')]
    def midpoint(r):
        return [(float(r[k+'1'])+float(r[k+'2']))/2 for k in ('lon','lat')]
    for key in LAYERS:
        points=[midpoint(r) for r in rows if (r['state']=='ID' if key=='blm' else
                any(r['source'+i].startswith('fs_') for i in '12') or int(r['public_samples']))]
        fetch(key,points)
