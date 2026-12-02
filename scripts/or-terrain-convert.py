import sys,json,pathlib
sys.path.insert(0,'scripts')
from or_build_land import esri_polys,geojson
root=pathlib.Path('out/or-terrain-sources');root.mkdir(parents=True,exist_ok=True)
source=pathlib.Path(r'C:\Users\keato\Downloads\or-gis-5070.json');x=json.loads(source.read_text(encoding='utf8'));out=[]
for f in x['sma']:
 p=esri_polys(f['rings'])
 if p:out.append({'type':'Feature','properties':f['a'],'geometry':geojson(p)})
(root/'land.json').write_text(json.dumps({'type':'FeatureCollection','features':out}),encoding='utf8')
expected=set(json.loads(pathlib.Path('data/or/land.json').read_text(encoding='utf8'))['units']);units=[]
for f in x['wmu']:
 a=f['attributes'];name=str(int(a.get('UNIT_NUM',a.get('UNIT_NUMBER'))))
 if name in expected:units.append({'type':'Feature','properties':{'OR_KEY':name},'geometry':geojson(esri_polys(f['geometry']['rings']))})
for f in x['deerAreas']:
 a=f['attributes'];name=a['HuntArea'].strip()
 if name in expected:units.append({'type':'Feature','properties':{'OR_KEY':name},'geometry':geojson(esri_polys(f['geometry']['rings']))})
assert {f['properties']['OR_KEY'] for f in units}==expected
(root/'units.json').write_text(json.dumps({'type':'FeatureCollection','features':units}),encoding='utf8')
print('Prepared',len(units),'Oregon boundaries and',len(out),'land features')
