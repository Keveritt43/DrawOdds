import sys,json,pathlib
sys.path.insert(0,'scripts')
from az_build_land import esri_polys,to_geojson
root=pathlib.Path('out/az-terrain-sources');root.mkdir(parents=True,exist_ok=True)
source=pathlib.Path(r'C:\Users\keato\Downloads\huntapp\az\az-sma-5070.json');s=json.loads(source.read_text(encoding='utf8'))['sma'];target=[]
for f in s:
 p=esri_polys(f['geometry'])
 if p:target.append({'type':'Feature','properties':f['attributes'],'geometry':to_geojson(p)})
(root/'land.json').write_text(json.dumps({'type':'FeatureCollection','features':target}),encoding='utf8')
x=json.loads(pathlib.Path('data/az/source/gmu-5070.json').read_text(encoding='utf8'))['features'];expected=set(json.loads(pathlib.Path('data/az/land.json').read_text(encoding='utf8'))['gmus']);units=[]
for f in x:
 name=str(f['attributes'].get('GMUNAME') or '').strip().upper()
 if name in expected:units.append({'type':'Feature','properties':{'AZ_KEY':name},'geometry':to_geojson(esri_polys(f['geometry']))})
assert {f['properties']['AZ_KEY'] for f in units}==expected
(root/'units.json').write_text(json.dumps({'type':'FeatureCollection','features':units}),encoding='utf8')
print('Prepared',len(units),'Arizona units and',len(target),'land features')
