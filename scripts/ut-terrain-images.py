"""Build Utah terrain, wildfire, drought and snow-station images from verified caches."""
import concurrent.futures, hashlib, importlib.util, io, json, pathlib, shutil, sys, zipfile
sys.path.insert(0,'out/geodeps')
import numpy as np, rasterio, shapefile
from PIL import Image
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.warp import calculate_default_transform, reproject, Resampling
from shapely import STRtree, make_valid, union_all
from shapely.geometry import shape, mapping, Point
from shapely.ops import transform as transform_geom

if len(sys.argv)<3: raise SystemExit('Usage: ut-terrain-images.py <cached-utah-gis-directory> <area key> [area key ...]')
spec=importlib.util.spec_from_file_location('mt_terrain','scripts/ut-terrain-pilot.py')
terrain=importlib.util.module_from_spec(spec);spec.loader.exec_module(terrain)
root=pathlib.Path('out/ut-terrain-pilot');out=pathlib.Path('out/ut-terrain-images');out.mkdir(parents=True,exist_ok=True)
records=[];geometries=[];provenance={}
for year in range(2010,2027):
    path=pathlib.Path('out/ut-terrain-fire-v2')/f'{"history" if year<2020 else "wfigs"}-{year}.json'
    raw=path.read_bytes();data=json.loads(raw);ids=[f['properties']['OBJECTID'] for f in data['features']]
    if len(ids)!=data['count'] or len(ids)!=len(set(ids)):raise ValueError((year,'fire source IDs'))
    if data.get('bbox')!='-114.3,36.9,-108.9,42.1' or data.get('fetched')!='2026-12-02':raise ValueError((year,'fire source extent or snapshot'))
    provenance[str(year)]={'count':len(ids),'sha256':hashlib.sha256(raw).hexdigest(),'where':data['where'],'bbox':data['bbox'],'fetched':data['fetched']}
    for f in data['features']:
        original=shape(f['geometry'])
        try:g=make_valid(original)
        except Exception:g=original.buffer(0)
        if g.geom_type=='GeometryCollection':g=union_all([p for p in g.geoms if p.geom_type in ('Polygon','MultiPolygon')])
        if g.is_empty or g.geom_type not in ('Polygon','MultiPolygon'):
            refetched=terrain.get(data['source']+'/query',{'f':'geojson','objectIds':str(f['properties']['OBJECTID']),'outFields':'OBJECTID','outSR':5070,'returnGeometry':'true'})
            if len(refetched.get('features',[]))!=1:raise ValueError((year,f['properties']['OBJECTID'],'perimeter refetch failed'))
            g=make_valid(shape(refetched['features'][0]['geometry']))
            if g.geom_type=='GeometryCollection':g=union_all([p for p in g.geoms if p.geom_type in ('Polygon','MultiPolygon')])
            if g.is_empty or g.geom_type not in ('Polygon','MultiPolygon'):raise ValueError((year,f['properties']['OBJECTID'],'unusable perimeter'))
        records.append(year);geometries.append(g)
firetree=STRtree(geometries)
palette=np.array([[0,0,0,0],[237,204,56,205],[44,167,89,205],[241,139,28,205],[219,48,47,205]],dtype='uint8')
weather=pathlib.Path('out/ut-terrain-weather-v2');project=Transformer.from_crs(4326,5070,always_xy=True).transform;unproject=Transformer.from_crs(5070,4326,always_xy=True).transform
archive=zipfile.ZipFile(weather/'drought.zip');names={name.lower():name for name in archive.namelist()};drought={}
for level in range(5):
    name=next(n for n in names if n.endswith(f'_d{level}.shp'));stem=name[:-4]
    kwargs={ext:io.BytesIO(archive.read(names[stem+'.'+ext])) for ext in ('shp','shx','dbf')}
    polys=[]
    for s in shapefile.Reader(**kwargs).shapes():
        if s.bbox[0]>-108.9 or s.bbox[2]<-114.3 or s.bbox[1]>42.1 or s.bbox[3]<36.9:continue
        p=make_valid(transform_geom(project,shape(s.__geo_interface__)))
        if not p.is_empty:polys.append(p)
    drought[level]=union_all(polys)
stations=[]
for station in json.loads((weather/'stations.json').read_text(encoding='utf8')):
    if station.get('latitude') and station.get('longitude'):
        station['point']=transform_geom(project,Point(station['longitude'],station['latitude']));stations.append(station)
current={}
for station in json.loads((weather/'snow.json').read_text(encoding='utf8')):
    data=station.get('data',[]);values=data[0].get('values',[]) if data else []
    values=[v for v in values if isinstance(v.get('value'),(int,float))]
    if values:
        v=max(values,key=lambda v:v['date']);median=v.get('median')
        current[station['stationTriplet']]={'swe':v['value'],'median':median,'percent':round(v['value']/median*100) if isinstance(median,(int,float)) and median>=1 else None,'date':v['date']}
source_bundle={'fire':provenance,'weather':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(weather.iterdir()) if p.is_file()}}
source_digest=hashlib.sha256(json.dumps(source_bundle,sort_keys=True).encode()).hexdigest()

def build(unit):
    result=json.loads((root/f'{unit}-result.json').read_text(encoding='utf8'))
    f=next(f for f in terrain.units if str(f['properties']['UT_KEY'])==unit);g=make_valid(shape(f['geometry']))
    # DWR publishes these two different IDs for the same exact geometry.
    # Reuse only after checking geometry, every source input and the prior
    # output hashes; each boundary keeps its own identity and input digest.
    if unit=='848' and (out/'847.json').exists():
        other=make_valid(shape(next(f for f in terrain.units if str(f['properties']['UT_KEY'])=='847')['geometry']))
        original=json.loads((root/'847-result.json').read_text(encoding='utf8'))
        meta=json.loads((out/'847.json').read_text(encoding='utf8'))
        def digest(path):
            h=hashlib.sha256()
            with path.open('rb') as stream:
                for chunk in iter(lambda:stream.read(1024*1024),b''):h.update(chunk)
            return h.hexdigest()
        suffixes=['elev.tif']+[name+'.json' for name in result['routes']]
        identical=(g.equals(other) and g.bounds==other.bounds and
            {k:v for k,v in result.items() if k!='unit'}=={k:v for k,v in original.items() if k!='unit'} and
            meta.get('sourceDigest')==source_digest and meta.get('inputsSha256')==digest(root/'847-result.json') and
            all(digest(root/f'847-{s}')==digest(root/f'848-{s}') for s in suffixes) and
            all(digest(out/f'847-{kind}.png')==meta[key] for kind,key in [('mask','maskSha256'),('fire','fireSha256')]))
        if identical:
            for suffix in ('mask.png','fire.png','weather.json'):shutil.copyfile(out/f'847-{suffix}',out/f'848-{suffix}')
            meta.update(unit=unit,inputsSha256=digest(root/'848-result.json'))
            (out/'848.json').write_text(json.dumps(meta,indent=2),encoding='utf8')
            return meta
    hits=terrain.tree.query(g,predicate='intersects')
    bounds=tuple((v-1609.344 if i<2 else v+1609.344) for i,v in enumerate(g.bounds))
    lines=[]
    for name,url,where in terrain.sources_for(result):
        path=root/f'{unit}-{name}.json'
        cached=json.loads(path.read_text(encoding='utf8'))
        if cached['source']!=url or cached['where']!=where or len(cached['features'])!=result['routes'][name]:raise ValueError((unit,name,'stale routes'))
        lines.extend(shape(x['geometry']) for x in cached['features'] if x.get('geometry'))
        del cached
    byyear={y:[] for y in range(2010,2027)}
    for i in firetree.query(g,predicate='intersects'):
        part=geometries[i].intersection(g)
        if not part.is_empty and part.area>0:byyear[records[i]].append(part)
    with rasterio.open(root/f'{unit}-elev.tif') as ds:
        elev=ds.read(1,masked=True);z=elev.filled(np.nan).astype('float32');t=ds.transform;h,w=z.shape
        land=terrain.ownership_mask(g,t,(h,w))
        valid=land & np.isfinite(z) & (z>-1000)
        near=terrain.buffered_road_mask(lines,(h,w),t)
        dy,dx=np.gradient(z,abs(t.e),abs(t.a));slope=np.degrees(np.arctan(np.hypot(dx,dy)));steep=np.isfinite(slope)&(slope>=20)
        flags=(valid.astype('uint8') | ((valid & ~near).astype('uint8')<<1) | ((valid & (z>=2743.2)).astype('uint8')<<2) | ((valid & steep).astype('uint8')<<3))
        low=np.zeros((h,w),dtype='uint8');high=np.zeros((h,w),dtype='uint8');classes=np.zeros((h,w),dtype='uint8')
        unitmask=rasterize([(mapping(g),1)],out_shape=(h,w),transform=t,dtype='uint8').astype(bool)
        for year,parts in byyear.items():
            if not parts:continue
            burn=rasterize(((mapping(p),1) for p in parts),out_shape=(h,w),transform=t,dtype='uint8')
            classes[(burn!=0)&unitmask]=4 if year==2026 else 3 if year>=2022 else 2 if year>=2016 else 1
            if 2018<=year<2026:low |= burn << (year-2018)
            elif year==2026:high |= burn
        dst,ww,hh=calculate_default_transform(ds.crs,'EPSG:3857',w,h,*ds.bounds)
        if max(ww,hh)>5000:raise ValueError((unit,'image too large'))
        bands=[]
        for src in (flags,low,high,classes):
            dest=np.zeros((hh,ww),dtype='uint8');reproject(src,dest,src_transform=t,src_crs=ds.crs,dst_transform=dst,dst_crs='EPSG:3857',resampling=Resampling.nearest);bands.append(dest)
        maskpath=out/f'{unit}-mask.png';firepath=out/f'{unit}-fire.png'
        Image.fromarray(np.stack(bands[:3],axis=2),mode='RGB').save(maskpath,optimize=True)
        Image.fromarray(palette[bands[3]],mode='RGBA').save(firepath,optimize=True)
        left,top=dst.c,dst.f;right=left+dst.a*ww;bottom=top+dst.e*hh;project=Transformer.from_crs(3857,4326,always_xy=True)
        corners=[list(project.transform(x,y)) for x,y in [(left,top),(right,top),(right,bottom),(left,bottom)]]
    summary={'unit':unit,'corners':corners,'width':ww,'height':hh,'maskSha256':hashlib.sha256(maskpath.read_bytes()).hexdigest(),'fireSha256':hashlib.sha256(firepath.read_bytes()).hexdigest(),'inputsSha256':hashlib.sha256((root/f'{unit}-result.json').read_bytes()).hexdigest(),'sourceDigest':source_digest,'fireRecords':sum(map(len,byyear.values()))}
    drought_features=[]
    for level,polygon in drought.items():
        if polygon.is_empty or not polygon.intersects(g):continue
        clip=make_valid(polygon.intersection(g)).simplify(75,preserve_topology=True)
        if not clip.is_empty:drought_features.append({'type':'Feature','properties':{'level':level},'geometry':mapping(transform_geom(unproject,clip))})
    nearby=min(stations,key=lambda s:g.centroid.distance(s['point'])) if stations else None
    distance=g.centroid.distance(nearby['point'])/1609.344 if nearby else None
    station=None;snow=None
    if nearby and distance<=35:
        station={'longitude':nearby['longitude'],'latitude':nearby['latitude']}
        snow={'station':nearby['name'],'distance':round(distance,1),'current':current.get(nearby['stationTriplet'])}
    (out/f'{unit}-weather.json').write_text(json.dumps({'drought':{'type':'FeatureCollection','features':drought_features},'station':station,'snow':snow},separators=(',',':')),encoding='utf8')
    (out/f'{unit}.json').write_text(json.dumps(summary,indent=2),encoding='utf8');return summary

requested=sys.argv[2:]
if requested in (['--available'], ['--pending']):
    pending_batch = requested == ['--pending']
    requested=[]
    large=set()
    for p in root.glob('*-result.json'):
        name=p.name.removesuffix('-result.json');summary=out/f'{name}.json';weatherfile=out/f'{name}-weather.json'
        result=json.loads(p.read_text(encoding='utf8'))
        if result.get('ownershipVersion')!=4 or 'blmtrail' not in result['routes']:continue
        if result.get('resolutionM',100)>100 or result.get('publicAcres',0)>5000000:large.add(name)
        old=json.loads(summary.read_text(encoding='utf8')) if summary.exists() else {}
        if not weatherfile.exists() or old.get('inputsSha256')!=hashlib.sha256(p.read_bytes()).hexdigest() or old.get('sourceDigest')!=source_digest:requested.append(name)
    if pending_batch:
        first_large=next((i for i,name in enumerate(requested) if name in large),None)
        limit=40 if first_large is None else max(1,min(40,first_large))
        requested=requested[:limit]
errors={}
with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
    jobs={pool.submit(build,name):name for name in requested}
    for job in concurrent.futures.as_completed(jobs):
        try:print('IMAGE',json.dumps(job.result()),flush=True)
        except Exception as error:errors[jobs[job]]=str(error);print('FAILED',jobs[job],str(error),flush=True)
(out/'fire-provenance.json').write_text(json.dumps(provenance,indent=2),encoding='utf8')
if errors:
    (out/'failures.json').write_text(json.dumps(errors,indent=2),encoding='utf8')
    raise SystemExit(f'{len(errors)} image builds failed; review and retry')
