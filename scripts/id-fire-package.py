import pathlib,json,hashlib,time,sys,os
sys.path.insert(0,'out/geodeps')
from PIL import Image
from shapely import make_valid
from shapely.geometry import shape
root=pathlib.Path('out/id-fire'); output={};masks={}
terrain=json.loads(pathlib.Path('data/id-terrain.json').read_text(encoding='utf8'))
boundary_root=pathlib.Path('out/id-terrain')
boundary_files=sorted(boundary_root.glob('units-ordered-*.json')) or [p for p in boundary_root.glob('units-*.json') if 'count' not in p.name]
boundary_rows=[feature for p in boundary_files for feature in json.loads(p.read_bytes())['features']]
unit_acres={f['properties']['NAME']:round(make_valid(shape(f['geometry'])).area/4046.8564224,2) for f in boundary_rows}
if len(unit_acres)!=len(boundary_rows) or set(unit_acres)!=set(terrain['units']):raise ValueError('Unit acreage boundaries do not match the wildfire inventory')
for p in root.glob('*-summary.json'):
 j=json.loads(p.read_text(encoding='utf8'));u=j['unit']
 if u in output or u not in terrain['units']: raise ValueError(('unexpected unit',u))
 image=pathlib.Path('public/idaho-fire')/(u+'.png')
 if not image.exists() or hashlib.sha256(image.read_bytes()).hexdigest()!=j['pngSha256']:raise ValueError(('image checksum',u))
 with Image.open(image) as im:
  if list(im.size)!=[j['width'],j['height']] or im.mode!='RGB':raise ValueError(('image dimensions',u))
 for period in ('recent','mature','five','all'):
  both=j['overlapAcres'][period]; t=terrain['units'][u]
  if not 0<=both['remoteHigh']<=both['remote']<=t['remoteAcres'] or both['remoteHigh']>t['remoteHighAcres']:raise ValueError(('overlap',u,period,both,t))
  if not 0<=j['periodAcres'][period]<=unit_acres[u]:raise ValueError(('area',u,period))
 output[u]={k:j[k] for k in ['annualAcres','periodAcres','overlapAcres','fires','perimeterRecords']};output[u]['unitAcres']=unit_acres[u];masks[u]={k:j[k] for k in ['corners','width','height','pngSha256']}
if set(output)!=set(terrain['units']):raise ValueError(('missing units',set(terrain['units'])-set(output)))
provenance={}
year=int(os.environ.get('ID_REFRESH_SNAPSHOT','2026-11-22')[:4])
for y in range(2018,year+1):
 p=root/f'{"history" if y<2020 else "wfigs"}-{y}.json';j=json.loads(p.read_text(encoding='utf8'));ids=[f['properties']['OBJECTID'] for f in j['features']]
 if len(ids)!=j['count'] or len(set(ids))!=len(ids):raise ValueError(('source records',y))
 provenance[str(y)]={'count':len(ids),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'where':j['where']}
artifact={'built':os.environ.get('ID_REFRESH_SNAPSHOT',time.strftime('%Y-%m-%d',time.gmtime())),'coverage':f'2018–{year}; {year} may be incomplete','units':output}
pathlib.Path('data/id-fire.json').write_text(json.dumps(artifact,indent=2)+'\n',encoding='utf8')
pathlib.Path('data/id-fire-grid.json').write_text(json.dumps(masks,indent=2)+'\n',encoding='utf8')
pathlib.Path('data/id-fire-provenance.json').write_text(json.dumps(provenance,indent=2)+'\n',encoding='utf8')
print('Validated units:',len(output),'source records:',sum(x['count'] for x in provenance.values()))

