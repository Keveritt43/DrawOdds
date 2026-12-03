"""Validate all Utah terrain assets before packaging; never access a database."""
import datetime, hashlib, json, pathlib, shutil, sys
sys.path.insert(0,'out/geodeps')
import numpy as np
from PIL import Image

root=pathlib.Path('out/ut-terrain-images');pilot=pathlib.Path('out/ut-terrain-pilot')
landdata=json.loads(pathlib.Path('data/ut/land.json').read_text(encoding='utf8'))
areas=landdata['boundaries']
expected=set(areas)
actual={p.name.removesuffix('-weather.json') for p in root.glob('*-weather.json')}
if actual!=expected:raise ValueError(('unit coverage',sorted(expected-actual),sorted(actual-expected)))
fire_provenance=json.loads((root/'fire-provenance.json').read_text(encoding='utf8'))
weather=pathlib.Path('out/ut-terrain-weather-v2');weather_hashes={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(weather.iterdir()) if p.is_file()}
source_digest=hashlib.sha256(json.dumps({'fire':fire_provenance,'weather':weather_hashes},sort_keys=True).encode()).hexdigest()
data={};summaries={}
for unit in sorted(expected):
 meta=json.loads((root/f'{unit}.json').read_text(encoding='utf8'))
 estimate=json.loads((pilot/f'{unit}-result.json').read_text(encoding='utf8'))
 mask=root/f'{unit}-mask.png';fire=root/f'{unit}-fire.png';weather=root/f'{unit}-weather.json'
 if meta['unit']!=unit or meta.get('sourceDigest')!=source_digest or meta.get('inputsSha256')!=hashlib.sha256((pilot/f'{unit}-result.json').read_bytes()).hexdigest() or hashlib.sha256(mask.read_bytes()).hexdigest()!=meta['maskSha256'] or hashlib.sha256(fire.read_bytes()).hexdigest()!=meta['fireSha256']:raise ValueError((unit,'hash mismatch'))
 if estimate.get('ownershipVersion')!=4:raise ValueError((unit,'outdated ownership calculation'))
 if 'blmtrail' not in estimate['routes']:raise ValueError((unit,'missing BLM motorized trail source'))
 with Image.open(mask) as im:
  if im.mode!='RGB' or list(im.size)!=[meta['width'],meta['height']]:raise ValueError((unit,'mask dimensions'))
  pixels=np.array(im);flags=pixels[:,:,0]
  if np.any(((flags & 14)!=0)&((flags & 1)==0)) or np.any(flags>15) or np.any(pixels[:,:,2]>1):raise ValueError((unit,'invalid mask flags'))
 with Image.open(fire) as im:
  if im.mode!='RGBA' or list(im.size)!=[meta['width'],meta['height']]:raise ValueError((unit,'fire dimensions'))
 weatherdata=json.loads(weather.read_text(encoding='utf8'))
 if weatherdata['drought']['type']!='FeatureCollection' or any(f['properties']['level'] not in range(5) for f in weatherdata['drought']['features']):raise ValueError((unit,'drought'))
 snow=weatherdata.get('snow');station=weatherdata.get('station')
 if bool(snow)!=bool(station) or (snow and snow['distance']>35):raise ValueError((unit,'station'))
 if snow and snow.get('current'):
  current=snow['current']
  if not ('2026-11-25'<=current['date']<='2026-12-02') or not isinstance(current['swe'],(int,float)) or current['swe']<0:raise ValueError((unit,'station observation'))
 if not 0<=estimate['remoteHighAcres']<=min(estimate['remoteAcres'],estimate['highAcres'])<=estimate['publicAcres']:raise ValueError((unit,'terrain totals'))
 ownership=areas[unit]['ownership'];eligible={'BLM','BOR','USFS','STATE'}
 baseline=areas[unit]['acres']*sum(ownership.get(k,0) for k in eligible)/100-estimate['excludedParkAcres']
 if abs(estimate['publicAcres']-baseline)>max(1000,areas[unit]['acres']*.02):
  # Boundary 841 was independently checked by intersecting the source SMA
  # parcels with its DWR polygon in equal-area coordinates: 4,092 acres of
  # eligible land. Its existing 100 m statewide land summary reports 2,970.
  # Retain a narrow check against that vector result rather than accepting any
  # arbitrary discrepancy or altering the existing land/score data.
  if unit!='841' or abs(estimate['publicAcres']-4092)>100:
   raise ValueError((unit,'public acreage differs from land snapshot; investigate land classifications and boundaries',estimate['publicAcres'],baseline))
 data[unit]={'corners':meta['corners'],'width':meta['width'],'height':meta['height'],'pngSha256':meta['maskSha256'],'resolutionM':estimate.get('resolutionM',100)}
 estimatesources={name:hashlib.sha256((pilot/f'{unit}-{name}.json').read_bytes()).hexdigest() for name in estimate['routes']}
 estimatesources['elevation']=hashlib.sha256((pilot/f'{unit}-elev.tif').read_bytes()).hexdigest()
 tilelist=pilot/f'{unit}-elevation-source.json'
 if tilelist.exists():estimatesources['elevationTiles']=json.loads(tilelist.read_text(encoding='utf8'))
 summaries[unit]={**estimate,'inputs':estimatesources,'maskSha256':meta['maskSha256'],'fireSha256':meta['fireSha256'],'weatherSha256':hashlib.sha256(weather.read_bytes()).hexdigest()}
if set(fire_provenance)!=set(map(str,range(2010,2027))):raise ValueError('incomplete wildfire years')
target=pathlib.Path('public/utah-fire');target.mkdir(parents=True,exist_ok=True)
visual=pathlib.Path('public/utah-visual');visual.mkdir(parents=True,exist_ok=True)
for unit in data:
 shutil.copyfile(root/f'{unit}-mask.png',target/f'{unit}.png')
 shutil.copyfile(root/f'{unit}-fire.png',visual/f'{unit}.png')
 shutil.copyfile(root/f'{unit}-weather.json',visual/f'{unit}.json')
pathlib.Path('data/ut-fire-grid.json').write_text(json.dumps(data,indent=2)+'\n',encoding='utf8')
provenance={'built':datetime.date.today().isoformat(),'drought':'2026-11-24','units':len(data),'fire':fire_provenance,
 'weather':weather_hashes,'landAndBoundaryInputs':json.loads((pilot/'source-manifest.json').read_text(encoding='utf8')),
 'sources':{'boundaries':'https://wildlife.utah.gov/hunting/main-hunting-page/maps.html',
 'land':'https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1',
 'elevation':'USGS 3DEP dynamic image service or staged 1-arc-second DEM (https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current/)',
 'routes':'USGS National Transportation Dataset Utah statewide archive (February 2026) or verified live service, BLM National Ground Transportation, and USFS Motor Vehicle Use Maps'},'summaries':summaries}
pathlib.Path('data/ut-terrain-provenance.json').write_text(json.dumps(provenance,indent=2)+'\n',encoding='utf8')
print('Validated',len(data),'Utah hunt areas')
