"""Snapshot FWP 2026 Block Management features and Montana routes for antelope district 620."""
import sys,json,time,hashlib,datetime,pathlib
sys.path.insert(0,str(pathlib.Path('out/geodeps').resolve()))
import requests
from shapely.geometry import shape,mapping
from shapely import make_valid
s=requests.Session()
def get(url,params):
 for attempt in range(4):
  try:
   r=s.get(url,params=params,timeout=120);r.raise_for_status();d=r.json()
   if 'error' in d:raise ValueError(d['error'])
   return d
  except Exception:
   if attempt==3:raise
   time.sleep(2+attempt*2)
unit='https://fwp-gis.mt.gov/arcgis/rest/services/admbnd/huntingDistricts/MapServer/3'
features=get(unit+'/query',{'where':"DISTRICT='620'",'outFields':'DISTRICT,REGYEAR','outSR':4326,'f':'geojson'})['features']
if len(features)!=1 or features[0]['properties']['DISTRICT']!='620':raise ValueError('incorrect district')
boundary=make_valid(shape(features[0]['geometry']))
base='https://fwp-gis.mt.gov/arcgis/rest/services/wild/hpNewBMA_MIL/MapServer'
sources=[('bma_point',base+'/1',"STATUS='Active'",['BMANUM','BMANAME','CLASS','PTYPE','REGION','STATUS','ENDDATE','ACCESSINFO']),('bma_route',base+'/2',"STATUS='Active'",['BMANUM','BMANAME','CLASS','PTYPE','REGION','STATUS','ENDDATE','PDFMAP']),('bma_restricted',base+'/3','1=1',['BMANUM','BMANAME','CLASS','PTYPE','REGION','STATUS','ENDDATE']),('bma_closed',base+'/4','1=1',['BMANUM','BMANAME','PTYPE','REGION','STATUS','PDFMAP']),('bma_area',base+'/5','1=1',['BMANUM','BMANAME','PTYPE','REGION','PDFMAP']),('mt_road','https://gisservice.mt.gov/ArcGIS/rest/services/msdi_transportation_map_v1/MapServer/0','1=1',['St_Name','St_PosTyp','RoadClass','Access','Ownership','SurfaceType','Effective','Expire','DateUpdate']),('dnrc_road','https://gis.dnrc.mt.gov/arcgis/rest/services/DNRALL/Statewide_Roads/FeatureServer/2','1=1',['RoadName','RoadType','System','CommonName','Status','OpenForUseTo','Surface','Jurisdict','SymbolName','Source']),('blm_road','https://services1.arcgis.com/KbxwQRRfWyEYLgp4/arcgis/rest/services/BLM_Natl_GTLF_Public_Motorized_Roads/FeatureServer/3','1=1',['ROUTE_PRMRY_NM','PLAN_OHV_ROUTE_DSGNTN','PLAN_ALLOW_MODE_TRNSPRT','PLAN_ACCESS_RSTRCT','PLAN_SEASON_RSTRCT_CODE','OHV_DSGNTN_LIM_EXPLAIN']),('easement_line','https://gis.blm.gov/natlprograms/rest/services/recreation/BLM_Natl_MapLand/MapServer/0','1=1',['FEATURE_NAME','MAP_LABEL','RESTRICTIONS','RECORDING_LOCATION','RECORDING_NUMBER']),('easement_area','https://gis.blm.gov/natlprograms/rest/services/recreation/BLM_Natl_MapLand/MapServer/1','1=1',['FEATURE_NAME','MAP_LABEL','RESTRICTIONS','RECORDING_LOCATION','RECORDING_NUMBER'])]
out=[];counts={}
for kind,url,where,fields in sources:
 params={'where':where,'geometry':','.join(map(str,boundary.bounds)),'geometryType':'esriGeometryEnvelope','inSR':4326,'spatialRel':'esriSpatialRelIntersects','returnIdsOnly':'true','f':'json'}
 ids=get(url+'/query',params).get('objectIds') or []
 if len(set(ids))!=len(ids):raise ValueError((kind,'duplicate ids'))
 found=[]
 for i in range(0,len(ids),100):
  p={'objectIds':','.join(map(str,ids[i:i+100])),'outFields':','.join(['OBJECTID']+fields),'outSR':4326,'returnGeometry':'true','f':'geojson'}
  found.extend(get(url+'/query',p).get('features',[]))
 observed=[f.get('properties',{}).get('OBJECTID',f.get('id')) for f in found]
 if len(observed)!=len(set(observed)) or set(observed)!=set(ids):raise ValueError((kind,'incomplete response',len(ids),len(observed)))
 n=0
 for f in found:
  if not f.get('geometry'):raise ValueError((kind,'null geometry'))
  g=make_valid(shape(f['geometry']))
  if not g.intersects(boundary):continue
  g=g.intersection(boundary)
  if g.is_empty:continue
  p={k:v for k,v in f['properties'].items() if k in fields and v is not None};p.update(kind=kind,source_id=str(f.get('id',f['properties'].get('OBJECTID'))))
  if kind=='mt_road':
   p['route_group']='restricted' if p.get('RoadClass')=='Private' or p.get('Ownership')=='Private' or p.get('Access') in ('Authorized only','Closed','Gated') else 'unverified'
  if kind=='dnrc_road':
   status=str(p.get('Status','')).upper();p['route_group']='restricted' if any(word in status for word in ('RESTRICT','PRIVATE','CLOSED','RESIDENTIAL')) else 'unverified'
  out.append({'type':'Feature','geometry':mapping(g),'properties':p});n+=1
 counts[kind]={'source_bbox':len(ids),'in_unit':n};print(kind,counts[kind],flush=True)
pdfs={f"{f['properties'].get('REGION')}-{f['properties'].get('BMANUM')}":f['properties'].get('PDFMAP') for f in out if f['properties']['kind']=='bma_area' and f['properties'].get('PDFMAP')}
for f in out:
 p=f['properties']
 if p['kind'] in ('bma_point','bma_restricted') and not p.get('PDFMAP'):
  pdf=pdfs.get(f"{p.get('REGION')}-{p.get('BMANUM')}")
  if pdf:p['PDFMAP']=pdf
raw=json.dumps({'type':'FeatureCollection','features':out},separators=(',',':')).encode();p=pathlib.Path('public/montana-access/a620.geojson');p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(raw)
meta={'fetched':datetime.date.today().isoformat(),'districtYear':features[0]['properties']['REGYEAR'],'districtSource':unit,'sources':{kind:url for kind,url,_,_ in sources},'counts':counts,'sha256':hashlib.sha256(raw).hexdigest()}
pathlib.Path('data/mt-a620-access-meta.json').write_text(json.dumps(meta,indent=2)+'\n',encoding='utf8')
