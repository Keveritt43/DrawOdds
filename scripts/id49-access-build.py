"""Build the Unit 49 access pilot from public agency GIS; no database access."""
import datetime, hashlib, json, pathlib, sys, time
sys.path.insert(0, str(pathlib.Path('out/geodeps').resolve()))
import requests
from shapely.geometry import shape, mapping
from shapely import make_valid

session=requests.Session()
def get(url, params):
    for attempt in range(4):
        try:
            response=session.get(url,params=params,timeout=120);response.raise_for_status();data=response.json()
            if 'error' in data: raise ValueError(data['error'])
            return data
        except Exception:
            if attempt==3: raise
            time.sleep(2*(attempt+1))

unit_url='https://gisportal-idfg.idaho.gov/hosting/rest/services/Hunting/MapServer/3'
unit_id=sys.argv[1] if len(sys.argv)>1 else '49'
if unit_id not in ('36','48','49','50','54'): raise ValueError('Unsupported unit')
unit=get(unit_url+'/query',{'where':f"NAME='{unit_id}'",'outFields':'NAME,OBJECTID_1','outSR':4326,'f':'geojson'})
if len(unit.get('features',[]))!=1:raise ValueError(f'Unit {unit_id} identity')
boundary=make_valid(shape(unit['features'][0]['geometry']))
roads='https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer/4'
trails='https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer/2'
blm='https://gis.blm.gov/idarcgis/rest/services/transportation/BLM_ID_Ground_Transportation_Linear_Features_GTLF/FeatureServer/0'
blmroads='https://gis.blm.gov/arcgis/rest/services/transportation/BLM_Natl_GTLF_Public_Display/MapServer'
yes='https://gisportal-idfg.idaho.gov/hosting/rest/services/Access/Access/MapServer/1'
agreements='https://gisportal-idfg.idaho.gov/hosting/rest/services/Access/Access/MapServer/5'
easement='https://gis.blm.gov/natlprograms/rest/services/recreation/BLM_Natl_MapLand/MapServer'
county='https://maps.blainecountyid.gov/server/rest/services/Road_Information_Map_V2/MapServer/10'
itd='https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/LocalRoadInventory/MapServer/1'
usgs='https://cartowfs.nationalmap.gov/arcgis/rest/services/transportation/MapServer'
county_where="(maintby IN (1,2,3,4,5,6,7,8) AND (local_roadclass IS NULL OR local_roadclass NOT IN ('Private Road','Private Driveway'))) OR local_roadclass = 'Private Road with Public Access'"
sources=[('fs_road',roads,'1=1','objectid'),('fs_trail',trails,'1=1','objectid'),('blm',blm,'1=1','OBJECTID'),('blm_public_road',blmroads+'/0','1=1','OBJECTID'),('blm_limited_road',blmroads+'/1','1=1','OBJECTID'),('county_road',county,county_where,'objectid'),('county_private',county,"local_roadclass IN ('Private Road','Private Driveway')",'objectid'),('easement_line',easement+'/0','1=1','OBJECTID'),('easement_area',easement+'/1','1=1','OBJECTID'),('access_yes',yes,'1=1','OBJECTID'),('access_agreement',agreements,'1=1','OBJECTID'),('itd_road',itd,'1=1','OBJECTID'),('usgs_road',usgs+'/7','1=1','objectid'),('usgs_interstate',usgs+'/3','1=1','objectid'),('usgs_us_highway',usgs+'/4','1=1','objectid'),('usgs_state_highway',usgs+'/5','1=1','objectid'),('usgs_trail',usgs+'/8','1=1','objectid')]
output=[];counts={}
for kind,url,where,idfield in sources:
    args={'where':where,'geometry':','.join(map(str,boundary.bounds)),'geometryType':'esriGeometryEnvelope','inSR':4326,'spatialRel':'esriSpatialRelIntersects','returnIdsOnly':'true','f':'json'}
    ids=get(url+'/query',args).get('objectIds') or []
    if len(ids)!=len(set(ids)):raise ValueError((kind,'duplicate source IDs'))
    found=[]
    for i in range(0,len(ids),100):
        chunk=ids[i:i+100]
        data=get(url+'/query',{'objectIds':','.join(map(str,chunk)),'outFields':'*','outSR':4326,'returnGeometry':'true','f':'geojson'})
        found.extend(data.get('features',[]))
    observed=[(f.get('properties') or {}).get(idfield,f.get('id')) for f in found]
    if len(observed)!=len(set(observed)) or set(observed)!=set(ids):raise ValueError((kind,'incomplete source features',len(ids),len(observed)))
    included=0
    for feature in found:
        if not feature.get('geometry'):raise ValueError((kind,'missing geometry'))
        geom=make_valid(shape(feature['geometry']))
        if not geom.intersects(boundary):continue
        clipped=geom.intersection(boundary)
        if clipped.is_empty:continue
        p=feature['properties']; allowed={}
        if kind.startswith('fs_'):
            fields=['id','name','mvum_symbol_name','jurisdiction','seasonal','passengervehicle','passengervehicle_datesopen','highclearancevehicle','highclearancevehicle_datesopen','atv','atv_datesopen','motorcycle','motorcycle_datesopen','forestname','districtname']
        elif kind in ('blm','blm_public_road','blm_limited_road'):
            fields=['ROUTE_PRMRY_NM','PLAN_ASSET_CLASS','PLAN_OHV_ROUTE_DSGNTN','PLAN_ALLOW_MODE_TRNSPRT','PLAN_ACCESS_RSTRCT','PLAN_SEASON_RSTRCT_CODE','OHV_DSGNTN_LIM_EXPLAIN','PLAN_ROUTE_DSGNTN_AUTH','PLAN_MODE_TRNSPRT','OBSRVE_ROUTE_USE_CLASS','OBSRVE_SRFCE_TYPE']
        elif kind=='itd_road':
            fields=['RouteID','RoadStatus','SurfaceType','IsLRI','LRI_Jurisdiction_Primary','LRI_Jurisdiction_Secondary','SystemModifyDate']
        elif kind.startswith('usgs_'):
            fields=['name','tnmfrc','mtfcc_code','source_originator','trailtype','hikerpedestrian','motorcycle','ohvover50inches','seasonopen','primarytrailmaintainer','sourceoriginator','trailsurface','trailnumber']
        elif kind in ('county_road','county_private'):
            fields=['full_stname','maintby','local_roadclass','surface','use_res','local_restriction','comments','hwy_num']
        elif kind.startswith('easement_'):
            fields=['FEATURE_NAME','MAP_LABEL','PUBLISHED_DATE','RECORDING_TYPE','RECORDING_NUMBER','RECORDING_LOCATION','RECORDING_DATE','RESTRICTIONS','ADMINISTRATIVE_UNIT_URL','AGENCY_UNIT']
        elif kind=='access_yes':
            fields=['NAME','ID','ACTIVE','AccessBegin','AccessEnd','BigGame','LandNotify','Description']
            if str(p.get('ACTIVE','')).upper() not in ('1','Y','YES','TRUE'):continue
        else:fields=['Name']
        allowed={key:p.get(key) for key in fields if p.get(key) is not None}
        allowed.update(kind=kind,source_id=str(p.get(idfield,feature.get('id'))))
        output.append({'type':'Feature','geometry':mapping(clipped),'properties':allowed});included+=1
    counts[kind]={'source_bbox':len(ids),'in_unit':included};print(kind,counts[kind],flush=True)
collection={'type':'FeatureCollection','features':output}
path=pathlib.Path(f'public/idaho-access/{unit_id}.geojson');path.parent.mkdir(parents=True,exist_ok=True);raw=json.dumps(collection,separators=(',',':')).encode();path.write_bytes(raw)
meta={'fetched':datetime.date.today().isoformat(),'unitSource':unit_url,'sources':{name:url for name,url,_,_ in sources},'counts':counts,'sha256':hashlib.sha256(raw).hexdigest()}
pathlib.Path(f'data/id{unit_id}-access-meta.json').write_text(json.dumps(meta,indent=2)+'\n',encoding='utf8')

