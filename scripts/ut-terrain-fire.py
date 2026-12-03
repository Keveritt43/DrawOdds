"""Cache and validate Utah-area NIFC wildfire perimeter records, by year.

These are source inputs only. No database access or production writes.
"""
import hashlib, json, pathlib, sys, time
sys.path.insert(0,'out/geodeps')
import requests

root=pathlib.Path('out/ut-terrain-fire-v2');root.mkdir(parents=True,exist_ok=True)
session=requests.Session()
urls={
 'history':'https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/InterAgencyFirePerimeterHistory_All_Years_View/FeatureServer/0',
 'wfigs':'https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters/FeatureServer/0',
}
def query(url,params):
 for attempt in range(4):
  try:
   response=session.get(url+'/query',params=params,timeout=180);response.raise_for_status();data=response.json()
   if 'error' in data:raise ValueError(data['error'])
   return data
  except Exception as error:
   print('retry',str(error),flush=True)
   if attempt==3:raise
   time.sleep(2*(attempt+1))

def fetch(year):
 kind='history' if year<2020 else 'wfigs';path=root/f'{kind}-{year}.json'
 if path.exists():
  data=json.loads(path.read_text(encoding='utf8'));print(year,'cached',data['count'],flush=True);return
 where=f"FIRE_YEAR_INT={year} AND FEATURE_CA LIKE 'Wildfire%'" if kind=='history' else f"attr_IncidentTypeCategory='WF' AND poly_FeatureCategory IN ('Wildfire Final Fire Perimeter','Wildfire Daily Fire Perimeter') AND attr_FireDiscoveryDateTime >= DATE '{year}-01-01 00:00:00' AND attr_FireDiscoveryDateTime < DATE '{year+1}-01-01 00:00:00'"
 bbox={'geometry':'-114.3,36.9,-108.9,42.1','geometryType':'esriGeometryEnvelope','inSR':4326,'spatialRel':'esriSpatialRelIntersects'}
 ids=query(urls[kind],{'f':'json','where':where,**bbox,'returnIdsOnly':'true'}).get('objectIds') or []
 if len(ids)!=len(set(ids)):raise ValueError((year,'duplicate IDs'))
 fields='OBJECTID,INCIDENT,IRWINID,UNQE_FIRE_ID,FIRE_YEAR_INT,FEATURE_CA,DATE_CUR' if kind=='history' else 'OBJECTID,poly_IncidentName,poly_FeatureCategory,poly_IRWINID,poly_DateCurrent,poly_PolygonDateTime,attr_IncidentName,attr_UniqueFireIdentifier,attr_FireDiscoveryDateTime,attr_IncidentTypeCategory,poly_GISAcres'
 features=[]
 for start in range(0,len(ids),100):
  features+=query(urls[kind],{'f':'geojson','objectIds':','.join(map(str,ids[start:start+100])),'outFields':fields,'outSR':5070,'returnGeometry':'true','maxAllowableOffset':10}).get('features',[])
  print(year,len(features),'/',len(ids),flush=True)
 found=[f['properties']['OBJECTID'] for f in features]
 if len(found)!=len(set(found)) or set(found)!=set(ids) or any(not f.get('geometry') for f in features):raise ValueError((year,'incomplete records'))
 path.write_text(json.dumps({'source':urls[kind],'where':where,'bbox':bbox['geometry'],'fetched':'2026-12-02','year':year,'count':len(ids),'features':features}),encoding='utf8')
 print('saved',year,hashlib.sha256(path.read_bytes()).hexdigest(),flush=True)

for y in (list(map(int,sys.argv[1:])) if len(sys.argv)>1 else range(2010,2027)):fetch(y)
