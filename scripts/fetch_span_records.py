"""Full-length candidate corridor queries. Use an empty out/gap-full cache on refresh."""
from pathlib import Path
import concurrent.futures,json
from gap_land import locations,INVERSE
from road_evidence import sh
from fetch_state_road_sources import ITD,FS,DNRC_ROADS,query
from district_sources import BLM_ID
from connection_midpoints import FOREST
MT='https://gis.mtmdt.us/server/rest/services/MDTGIS/'
sources={
    'usfs':(FOREST+'0','ALL'),'closed':(FOREST+'1','ALL'),
    'mvum':(FS+'/4','ALL'),'trail':(FS+'/2','ALL'),
    'idown':(ITD+'/HPMS/MapServer/12','ID'),
    'blm':(BLM_ID,'ID'),'inventory':(ITD+'/LocalRoadInventory/MapServer/1','ID'),
    'mdt':(MT+'MT_Statewide_Routes/MapServer/0','MT'),'valid':(MT+'Fuel_Tax/MapServer/3','MT'),
    'reject':(MT+'Fuel_Tax/MapServer/2','MT'),'dnrc':(DNRC_ROADS,'MT')
}
cache=Path('out/gap-full')
def collect(name):
 url,state=sources[name]
 target=cache/(name+'.json')
 if target.exists():return
 rows=[(k,g) for k,r,g in items if r['state']==state or state=='ALL']
 ids=set()
 batch=9 if name=='idown' else 45
 for start in range(0,len(rows),batch):
  part=cache/f'{name}-{start}-ids'
  if not part.exists():
   rings=[]
   for k,g in rows[start:start+batch]:
    area=sh.transform(g.buffer(18,quad_segs=1,cap_style='square'),INVERSE.transform,interleaved=False)
    ring=[[round(x,7),round(y,7)] for x,y in area.exterior.coords]
    rings.append(ring)
   where="ToDate IS NULL AND LocError='NO ERROR'" if name=='idown' else '1=1'
   result=query(url,geometry=json.dumps(dict(rings=rings,spatialReference=dict(wkid=4326)),separators=(',',':')),inSR=4326,geometryType='esriGeometryPolygon',spatialRel='esriSpatialRelIntersects',returnIdsOnly='true',where=where,f='json')
   part.write_text(json.dumps(sorted(result['objectIds'] or [])))
  ids.update(json.loads(part.read_bytes()))
 ids=sorted(ids)
 print(name,'ids',len(ids),flush=True)
 data=[]
 for i in range(0,len(ids),175):
  file=cache/f'{name}-{i}-batch'
  if not file.exists():
   result=query(url,objectIds=','.join(map(str,ids[i:i+175])),outFields='*',returnGeometry='true',outSR=4326,f='geojson')
   assert len(result['features'])==len(ids[i:i+175])
   file.write_text(json.dumps(result['features']))
  data.extend(json.loads(file.read_bytes()))
 assert len(ids)==len(data)
 target.write_text(json.dumps(data))
 print(name,'done',flush=True)
if __name__=='__main__':
 cache.mkdir(exist_ok=True)
 items=list(locations())
 with concurrent.futures.ThreadPoolExecutor(5) as pool:
  list(pool.map(collect,sources))
