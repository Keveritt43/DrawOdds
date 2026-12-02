import json,pathlib,sys,time,hashlib
sys.path.insert(0,'out/geodeps')
import requests
root=pathlib.Path('out/nv-terrain-sources');root.mkdir(parents=True,exist_ok=True)
s=requests.Session()
def get(u,p):
 for i in range(4):
  try:
   r=s.get(u,params=p,timeout=180);r.raise_for_status();v=r.json()
   if 'error' in v:raise ValueError(v['error'])
   return v
  except Exception:
   if i==3:raise
   time.sleep(2*(i+1))
base='https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1/query';ids=sorted(get(base,{'f':'json','where':"ADMIN_ST IN ('NV','ID','OR','CA','UT')",'returnIdsOnly':'true'})['objectIds']);features=[]
for ident in ids:
 f=root/f'blm-{ident}.json'
 if not f.exists():f.write_text(json.dumps(get(base,{'f':'geojson','objectIds':ident,'outFields':'ADMIN_AGENCY_CODE,ADMIN_UNIT_NAME,ADMIN_ST,OBJECTID','outSR':5070,'returnGeometry':'true','maxAllowableOffset':20})),encoding='utf8')
 obj=json.loads(f.read_text(encoding='utf8'));part=obj.get('features',[])
 if len(part)!=1 or not part[0].get('geometry'):raise ValueError(('land source record',ident))
 features+=part;print('land',ident,flush=True)
(root/'land.json').write_text(json.dumps({'type':'FeatureCollection','features':features}),encoding='utf8')
u='https://services.arcgis.com/RyxlXSfFi87rAosq/arcgis/rest/services/NDOW_Hunt_Units/FeatureServer/0/query';q={'where':'1=1','returnIdsOnly':'true','f':'json'};ids=sorted(get(u,q)['objectIds']);v=get(u,{'f':'geojson','where':'1=1','outFields':'OBJECTID,display_name,is_open,is_active','outSR':5070,'returnGeometry':'true','maxAllowableOffset':10});fs=v['features'];actual=[f['properties']['OBJECTID'] for f in fs]
if set(actual)!=set(ids):raise ValueError(('NDOW source IDs',len(ids),len(actual)))
expected={x['name'] for x in json.loads(pathlib.Path('data/nv/units.json').read_text(encoding='utf8'))['units']};units=[]
for f in fs:
 name=str(f['properties'].get('display_name') or '').strip()
 if name in expected:f['properties']['NV_KEY']=name;units.append(f)
if {f['properties']['NV_KEY'] for f in units}!=expected:raise ValueError(('unit names differ',expected-{f['properties']['NV_KEY'] for f in units}))
(root/'units.json').write_text(json.dumps({'type':'FeatureCollection','features':units}),encoding='utf8');print('Prepared',len(units),'Nevada units',flush=True)
