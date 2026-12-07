"""Snapshot official WA road inventories for four GMUs; no database writes."""
import datetime, hashlib, json, pathlib, sys, time
sys.path.insert(0, str(pathlib.Path('out/geodeps').resolve()))
import requests
from pyproj import Transformer
from shapely.geometry import shape, mapping
from shapely.ops import transform, unary_union
from shapely import make_valid

session=requests.Session()
def get(url,params):
 for attempt in range(4):
  try:
   r=session.get(url,params=params,timeout=120);r.raise_for_status();j=r.json()
   if 'error' in j:raise ValueError(j['error'])
   return j
  except Exception:
   if attempt==3:raise
   time.sleep(2*(attempt+1))

unitdata=json.loads(pathlib.Path('out/wa-terrain-sources/units.json').read_text(encoding='utf8'))
convert=Transformer.from_crs(5070,4326,always_xy=True).transform
unit_meters={str(f['properties']['WA_KEY']):make_valid(shape(f['geometry'])) for f in unitdata['features'] if str(f['properties']['WA_KEY']) in ['328','329','334','340']}
units={key:make_valid(transform(convert,geom)) for key,geom in unit_meters.items()}
coverage={key:make_valid(transform(convert,geom.buffer(16093.44))) for key,geom in unit_meters.items()}
if set(units)!={'328','329','334','340'}:raise ValueError('unit identities')
area=unary_union(list(coverage.values()))
sources=[
 ('green_2022','https://services.arcgis.com/4x406oNViizbGo13/arcgis/rest/services/Adding_GreenDotRoads/FeatureServer/0','OBJECTID',['GREENDOT_STATUS','SEASONAL','wdfw_map','ROAD_NM']),
 ('county','https://gis.co.kittitas.wa.us/kcgis/rest/services/COMPAS/TaxMap/MapServer/19','OBJECTID',['FULLNAME','ROADCLASS','OWNEDBY','MAINTBY','ROADSURFACE','COMMENT']),
 ('county_private','https://gis.co.kittitas.wa.us/kcgis/rest/services/COMPAS/TaxMap/MapServer/18','OBJECTID',['FULLNAME','ROADCLASS','OWNEDBY','MAINTBY','ROADSURFACE','COMMENT']),
 ('wsdot','https://data.wsdot.wa.gov/arcgis/rest/services/Shared/WSDOTPublicRoads/MapServer/6','OBJECTID',['RoadName','Jurisdiction','CityName','FederalFunctionalClassDesc']),
 ('dnr','https://gis.dnr.wa.gov/site3/rest/services/Transportation/Public_Forest_Roads/FeatureServer/8','OBJECTID',['ROAD_NM','ROAD_NO','ROAD_RESPONSIBILITY_LBL','ROAD_STATUS_LBL','ROAD_PUBLIC_ACCESS_LBL','ROAD_USGS_CLASS_LBL']),
 ('dnr_gate','https://gis.dnr.wa.gov/site3/rest/services/Transportation/Public_Forest_Roads/FeatureServer/1','OBJECTID',['RDBARR_LBL','RDBARR_STATUS_LBL','GATE_OWN_NM']),
 ('fs_road','https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer/4','objectid',['id','name','mvum_symbol_name','seasonal','passengervehicle','passengervehicle_datesopen','highclearancevehicle','highclearancevehicle_datesopen','forestname']),
 ('fs_trail','https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer/2','objectid',['id','name','mvum_symbol_name','seasonal','passengervehicle','passengervehicle_datesopen','highclearancevehicle','highclearancevehicle_datesopen','motorcycle','motorcycle_datesopen','atv','atv_datesopen','forestname']),
 ('usgs_road','https://cartowfs.nationalmap.gov/arcgis/rest/services/transportation/MapServer/7','objectid',['name','source_originator','tnmfrc']),
 ('usgs_interstate','https://cartowfs.nationalmap.gov/arcgis/rest/services/transportation/MapServer/3','objectid',['name','source_originator','tnmfrc']),
 ('usgs_us_highway','https://cartowfs.nationalmap.gov/arcgis/rest/services/transportation/MapServer/4','objectid',['name','source_originator','tnmfrc']),
 ('usgs_state_highway','https://cartowfs.nationalmap.gov/arcgis/rest/services/transportation/MapServer/5','objectid',['name','source_originator','tnmfrc']),
 ('usgs_trail','https://cartowfs.nationalmap.gov/arcgis/rest/services/transportation/MapServer/8','objectid',['name','trailnumber','trailtype','seasonopen','sourceoriginator']),
 ('easement','https://gis.blm.gov/natlprograms/rest/services/recreation/BLM_Natl_MapLand/MapServer/0','OBJECTID',['FEATURE_NAME','MAP_LABEL','RESTRICTIONS','RECORDING_LOCATION','RECORDING_NUMBER']),
]
outputs={key:[] for key in units};counts={key:{} for key in units}
for kind,url,idfield,fields in sources:
 args={'where':'1=1','geometry':','.join(map(str,area.bounds)),'geometryType':'esriGeometryEnvelope','inSR':4326,'spatialRel':'esriSpatialRelIntersects','returnIdsOnly':'true','f':'json'}
 ids=get(url+'/query',args).get('objectIds') or []
 if len(ids)!=len(set(ids)):raise ValueError((kind,'duplicate ids'))
 found=[]
 for i in range(0,len(ids),100):
  pending=ids[i:i+100]
  for attempt in range(10):
   batch=get(url+'/query',{'objectIds':','.join(map(str,pending)),'outFields':'*','outSR':4326,'returnGeometry':'true','f':'geojson'}).get('features',[])
   found.extend(batch)
   seen={(f.get('properties') or {}).get(idfield,f.get('id')) for f in batch}
   pending=[v for v in pending if v not in seen]
   if not pending:break
   time.sleep(0.3)
  if pending:raise ValueError((kind,'missing ids',len(pending)))
 observed=[(f.get('properties') or {}).get(idfield,f.get('id')) for f in found]
 if len(observed)!=len(set(observed)) or set(observed)!=set(ids):raise ValueError((kind,'missing features',len(ids),len(observed)))
 n={key:0 for key in units};within={key:0 for key in units}
 for f in found:
  if not f.get('geometry'):raise ValueError((kind,'missing geometry'))
  geom=make_valid(shape(f['geometry']));p=f['properties'];props={k:p.get(k) for k in fields if p.get(k) is not None};props.update(kind=kind,source_id=str(p.get(idfield,f.get('id'))))
  for key,boundary in coverage.items():
   if not geom.intersects(boundary):continue
   clipped=geom.intersection(boundary)
   if clipped.is_empty:continue
   in_unit=geom.intersects(units[key]);within[key]+=int(in_unit)
   outputs[key].append({'type':'Feature','geometry':mapping(clipped),'properties':{**props,'intersects_unit':in_unit}});n[key]+=1
 for key in units:counts[key][kind]={'source_bbox':len(ids),'in_unit':within[key],'in_coverage':n[key]}
 print(kind,'source',len(ids),'units',n,flush=True)
def round_coordinates(value):
 if isinstance(value,list):return [round_coordinates(x) for x in value]
 if isinstance(value,float):return round(value,6)
 return value
def quantize(geometry):
 if 'coordinates' in geometry:geometry['coordinates']=round_coordinates(geometry['coordinates'])
 for part in geometry.get('geometries',[]):quantize(part)
 return geometry

root=pathlib.Path('public/washington-access');root.mkdir(parents=True,exist_ok=True)
for key,features in outputs.items():
 for feature in features:quantize(feature['geometry'])
 raw=json.dumps({'type':'FeatureCollection','features':features},separators=(',',':')).encode();(root/f'{key}.geojson').write_bytes(raw)
 meta={'unit':key,'fetched':str(datetime.date.today()),'boundarySource':'out/wa-terrain-sources/units.json','sources':{kind:url for kind,url,_,_ in sources},'coordinatePrecision':6,'coverageMilesBeyondUnit':10,'greenDotDataLastEdited':'2022-05-05','counts':counts[key],'sha256':hashlib.sha256(raw).hexdigest()}
 pathlib.Path(f'data/wa-access-{key}-meta.json').write_text(json.dumps(meta,indent=2)+'\n',encoding='utf8')
