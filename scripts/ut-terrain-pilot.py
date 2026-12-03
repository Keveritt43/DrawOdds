"""Build Utah unit terrain inputs; no database or sync operations.

Inputs are cached Utah boundaries and Utah BLM SMA GeoJSON.
Source routes are checked against ArcGIS object IDs before use. Outputs are
intermediate, not a production-ready or complete wildfire/terrain package.
"""
import concurrent.futures, hashlib, json, math, pathlib, sys, time, threading
sys.path.insert(0, str(pathlib.Path('out/geodeps').resolve()))
import numpy as np, rasterio, requests
sys.path.insert(0,'scripts')
from terrain_road_archive import RoadArchive, buffered_road_mask
from pyproj import Transformer
from rasterio.features import rasterize
from shapely.geometry import shape, mapping, Polygon
from shapely import STRtree, make_valid, union_all

if len(sys.argv) < 3:
    raise SystemExit('Usage: ut-terrain-pilot.py <cached-utah-gis-directory> <area key> [area key ...]')
inputs = pathlib.Path(sys.argv[1])
root = pathlib.Path('out/ut-terrain-pilot'); root.mkdir(parents=True, exist_ok=True)
manifest={name:hashlib.sha256((inputs/name).read_bytes()).hexdigest() for name in ['ut-boundaries-5070.json','ut-guidebooks-and-sma.json']}
manifest['transportation-2026-02.zip']=hashlib.sha256(pathlib.Path('out/state-road-archives/Utah.zip').read_bytes()).hexdigest()
(root/'source-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf8')
road_archive=RoadArchive('out/state-road-archives/Utah')
session = requests.Session()
elevation_semaphore=threading.Semaphore(1)
to_wgs84=Transformer.from_crs(5070,4326,always_xy=True)

def get(url, params, raw=False, attempts=4):
    for attempt in range(attempts):
        try:
            response = session.get(url, params=params, timeout=180)
            response.raise_for_status()
            if raw: return response.content
            value = response.json()
            if 'error' in value: raise ValueError(value['error'])
            return value
        except Exception as error:
            print('retry', url, type(error).__name__, flush=True)
            if attempt == attempts-1: raise
            time.sleep(2 * (attempt + 1))

landfile=inputs/'ut-guidebooks-and-sma.json'
if not landfile.exists():raise ValueError('Utah land source cache missing')
source_features=json.loads(landfile.read_text(encoding='utf8'))['sma']['features']
land=[];polys=[]
for f in source_features:
    code=f['properties'].get('ADMIN_AGENCY_CODE')
    if code not in {'BLM','USFS','NPS','FWS','USBR','DOD','USACE','USDA','DOE','GSA','VA','OTHFE','ST','LG','PVT','BIA','UND'}:raise ValueError(('unknown land code',code))
    g=shape(f['geometry'])
    for part in (g.geoms if g.geom_type=='MultiPolygon' else [g]):
        if not part.is_empty:
            try: valid=make_valid(part)
            except Exception: valid=part.buffer(0)
            if not valid.is_empty:polys.append(valid);land.append(f)
tree=STRtree(polys)
units=json.loads((inputs/'ut-boundaries-5070.json').read_text(encoding='utf8'))['boundaries']['features']
for f in units:f['properties']['UT_KEY']=str(f['properties']['BoundaryID'])
if len({f['properties']['UT_KEY'] for f in units})!=len(units):raise ValueError('duplicate boundary keys')
public={'BLM','USFS','USBR','ST'}

def ownership_mask(geometry,transform,dimensions,eligible=public):
    hits=tree.query(geometry,predicate='intersects')
    # Match the Montana land build: larger net polygon area is drawn first.
    parcels=sorted(hits,key=lambda i:(-polys[i].area,int(i)))
    shapes=((mapping(polys[i].intersection(geometry)),int(land[i]['properties'].get('ADMIN_AGENCY_CODE') in eligible)) for i in parcels)
    return rasterize(shapes,out_shape=dimensions,transform=transform,dtype='uint8').astype(bool) if len(parcels) else np.zeros(dimensions,dtype=bool)
sources = [
 ('usgsArchive','https://prd-tnm.s3.amazonaws.com/StagedProducts/Tran/Shape/TRAN_Utah_State_Shape.zip','all mapped road segments'),
 ('blm','https://services1.arcgis.com/KbxwQRRfWyEYLgp4/arcgis/rest/services/BLM_Natl_GTLF_Public_Motorized_Roads/FeatureServer/3','1=1'),
 ('blmtrail','https://services1.arcgis.com/KbxwQRRfWyEYLgp4/arcgis/rest/services/BLM_Natl_GTLF_Public_Motorized_Trails/FeatureServer/4','1=1'),
 ('fsroad','https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer/4','1=1'),
 ('fstrail','https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer/2',"symbol IN ('5','6','7','8','9','10','11','12','16','1')"),
]

legacy_usgs=[
 ('usgs3','https://carto-wfs.nationalmap.gov/arcgis/rest/services/transportation/MapServer/3','1=1'),
 ('usgs4','https://carto-wfs.nationalmap.gov/arcgis/rest/services/transportation/MapServer/4','1=1'),
 ('usgs5','https://carto-wfs.nationalmap.gov/arcgis/rest/services/transportation/MapServer/5','1=1'),
 ('usgs7','https://carto-wfs.nationalmap.gov/arcgis/rest/services/transportation/MapServer/7','1=1'),
]
def sources_for(result):
    return legacy_usgs+sources[1:] if all(n in result.get('routes',{}) for n,_,_ in legacy_usgs) else sources

def routes(name, url, where, bounds, unit):
    path = root/f'{unit}-{name}.json'
    if path.exists():
        cached=json.loads(path.read_text(encoding='utf8'))
        if cached['source']!=url or cached['where']!=where or cached['ids']!=len(cached['features']) or any(not f.get('geometry') for f in cached['features']):raise ValueError((unit,name,'invalid cached routes'))
        return cached['features']
    if name=='usgsArchive':
        features=road_archive.query(to_wgs84.transform_bounds(*bounds,densify_pts=21))
        path.write_text(json.dumps({'source':url,'where':where,'ids':len(features),'features':features}),encoding='utf8')
        return features
    def ids_for(b,depth=0):
        x1,y1,x2,y2=b
        def split():
            if x2-x1>=y2-y1:
                mid=(x1+x2)/2;return [(x1,y1,mid,y2),(mid,y1,x2,y2)]
            mid=(y1+y2)/2;return [(x1,y1,x2,mid),(x1,mid,x2,y2)]
        # The national local-roads service times out on large envelopes. Query
        # smaller, overlapping edges and deduplicate the complete source ID set.
        if name=='usgs7' and max(x2-x1,y2-y1)>25000 and depth<8:
            parts=split();return ids_for(parts[0],depth+1)|ids_for(parts[1],depth+1)
        # Forest Service route queries can reject very large statewide
        # envelopes. Query smaller envelopes and deduplicate their IDs.
        if name in {'fsroad','fstrail'} and max(x2-x1,y2-y1)>100000 and depth<8:
            parts=split();return ids_for(parts[0],depth+1)|ids_for(parts[1],depth+1)
        # Source services index WGS84 more reliably than projected envelopes;
        # densified transformed bounds enclose the entire 5070 query rectangle.
        geographic=to_wgs84.transform_bounds(*b,densify_pts=21)
        spatial = {'f':'json','where':where,'geometry':','.join(map(str,geographic)),
          'geometryType':'esriGeometryEnvelope','inSR':4326,'spatialRel':'esriSpatialRelIntersects','returnIdsOnly':'true'}
        try:
            found=get(url+'/query',spatial,attempts=1).get('objectIds') or []
            if len(found)!=len(set(found)): raise ValueError((unit,name,'duplicate IDs'))
            return set(found)
        except (requests.RequestException, ValueError):
            if depth>=8:raise
            parts=split()
            return ids_for(parts[0],depth+1)|ids_for(parts[1],depth+1)
    ids = sorted(ids_for(bounds))
    features=[]
    batchroot=root/'batches';batchroot.mkdir(exist_ok=True)
    def fetch_chunk(chunk):
        digest=hashlib.sha256(','.join(map(str,chunk)).encode()).hexdigest()[:16]
        batch=batchroot/f'{unit}-{name}-{digest}.json'
        if batch.exists():part=json.loads(batch.read_text(encoding='utf8'))
        else:
            try:part=get(url+'/query',{'f':'geojson','objectIds':','.join(map(str,chunk)),
              'outFields':'objectid','outSR':5070,'returnGeometry':'true','maxAllowableOffset':10},attempts=2)
            except (requests.RequestException, ValueError):
                if len(chunk)==1:raise
                mid=len(chunk)//2;return fetch_chunk(chunk[:mid])+fetch_chunk(chunk[mid:])
            batch.write_text(json.dumps(part),encoding='utf8')
        return part.get('features',[])
    for start in range(0,len(ids),100):features += fetch_chunk(ids[start:start+100])
    def ident(f):
        p=f.get('properties') or {}
        return p.get('objectid',p.get('OBJECTID',p.get('ObjectId',f.get('id'))))
    found=[ident(f) for f in features]
    if len(found)!=len(set(found)) or set(found)!=set(ids) or any(not f.get('geometry') for f in features): raise ValueError((unit,name,'source IDs differ or geometry missing'))
    path.write_text(json.dumps({'source':url,'where':where,'ids':len(ids),'features':features}),encoding='utf8')
    return features

def run(unit):
    resultfile=root/f'{unit}-result.json'
    if resultfile.exists() and (root/f'{unit}-elev.tif').exists():
        old=json.loads(resultfile.read_text(encoding='utf8'))
        def intact(name,url,where):
            p=root/f'{unit}-{name}.json'
            if name not in old['routes'] or not p.exists():return False
            cache=json.loads(p.read_text(encoding='utf8'))
            return cache['source']==url and cache['where']==where and cache['ids']==len(cache['features'])==old['routes'][name] and all(f.get('geometry') for f in cache['features'])
        if old.get('ownershipVersion')==4 and all(intact(name,url,where) for name,url,where in sources_for(old)):
            print(unit,'reviewed inputs cached',flush=True);return
    matches=[f for f in units if str(f['properties']['UT_KEY'])==unit]
    if len(matches)!=1: raise ValueError((unit,'unit identity',len(matches)))
    geometry=make_valid(shape(matches[0]['geometry']))
    hits=tree.query(geometry,predicate='intersects')
    known=union_all([polys[i].intersection(geometry) for i in hits])
    coverage=known.area/geometry.area
    if not .97<=coverage<=1.01: raise ValueError((unit,'land coverage',coverage))
    minx,miny,maxx,maxy=geometry.bounds
    # Broad statewide hunt boundaries cannot fit in one 100 m image. Use the
    # smallest 100 m increment that fits, and record it for the map label.
    resolution=max(100,100*math.ceil(max(maxx-minx,maxy-miny)/350000))
    width=max(2,math.ceil((maxx-minx)/resolution));height=max(2,math.ceil((maxy-miny)/resolution))
    bounds=(minx-1609.344,miny-1609.344,maxx+1609.344,maxy+1609.344)
    lines=[];counts={}
    for name,url,where in sources:
        observations=routes(name,url,where,bounds,unit);counts[name]=len(observations)
        lines.extend(shape(f['geometry']) for f in observations if f.get('geometry'))
        # Do not retain the large decoded source collection while the next
        # agency request is in flight; the line geometries are all we need.
        del observations
        print(unit,name,counts[name],flush=True)
    # A verified empty source set is valid in roadless areas such as Thorofare.
    tif=root/f'{unit}-elev.tif'
    if not tif.exists():
        # USGS 3DEP's staged 1-arc-second tiles are range-readable and avoid
        # the dynamic image service's recurring gateway timeouts. Resample to
        # the same 100 m equal-area grid used for land and route analysis.
        from rasterio.transform import from_bounds
        from rasterio.warp import reproject, Resampling
        minlon,minlat,maxlon,maxlat=to_wgs84.transform_bounds(*geometry.bounds,densify_pts=21)
        grid=np.full((height,width),-9999,dtype='float32')
        transform=from_bounds(*geometry.bounds,width,height)
        sources_used=[]
        with elevation_semaphore:
            for lat in range(math.floor(minlat)+1,math.ceil(maxlat)+1):
                for lon in range(math.floor(-maxlon)+1,math.ceil(-minlon)+1):
                    url=f'https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current/n{lat}w{lon}/USGS_1_n{lat}w{lon}.tif'
                    with rasterio.open('/vsicurl/'+url) as src:
                        reproject(rasterio.band(src,1),grid,src_transform=src.transform,src_crs=src.crs,src_nodata=src.nodata,
                          dst_transform=transform,dst_crs='EPSG:5070',dst_nodata=-9999,init_dest_nodata=False,resampling=Resampling.bilinear)
                    sources_used.append(url)
        with rasterio.open(tif,'w',driver='GTiff',height=height,width=width,count=1,dtype='float32',crs='EPSG:5070',transform=transform,nodata=-9999) as dst:
            dst.write(grid,1)
        (root/f'{unit}-elevation-source.json').write_text(json.dumps(sources_used,indent=2),encoding='utf8')
    with rasterio.open(tif) as ds:
        elev=ds.read(1,masked=True);transform=ds.transform
        mask=ownership_mask(geometry,transform,elev.shape)
        near=buffered_road_mask(lines,elev.shape,transform)
        valid=mask & ~np.ma.getmaskarray(elev) & np.isfinite(elev.data) & (elev.data>-1000)
        if mask.sum() and valid.sum()/mask.sum()<.99: raise ValueError((unit,'elevation coverage'))
        cell=abs(transform.a*transform.e)/4046.8564224
        parks=np.zeros(elev.shape,dtype=bool)
        result={'unit':unit,'resolutionM':resolution,'elevationSource':('USGS staged 1-arc-second DEM' if (root/f'{unit}-elevation-source.json').exists() else 'USGS 3DEP dynamic image service'),'ownershipVersion':4,'landCoverage':coverage,'excludedParkAcres':round(parks.sum()*cell),'publicAcres':round(valid.sum()*cell),
          'remoteAcres':round((valid & ~near).sum()*cell),'highAcres':round((valid & (elev.data>=2743.2)).sum()*cell),
          'remoteHighAcres':round((valid & ~near & (elev.data>=2743.2)).sum()*cell),'routes':counts}
    resultfile.write_text(json.dumps(result,indent=2),encoding='utf8')
    print('PILOT',json.dumps(result),flush=True)

if __name__=='__main__':
    ordered = [str(f['properties']['UT_KEY']) for f in sorted(units,key=lambda f:shape(f['geometry']).envelope.area)]
    if sys.argv[2:] == ['--all']:
        requested = ordered
    elif sys.argv[2:] == ['--pending']:
        # Bound memory use on desktop machines; each invocation processes the
        # next small batch and retains the same validation as a full run.
        def complete(unit):
            try:
                result=json.loads((root/f'{unit}-result.json').read_text(encoding='utf8'))
                return result.get('ownershipVersion')==4 and (root/f'{unit}-elev.tif').exists()
            except (OSError,ValueError):return False
        remaining=[unit for unit in ordered if not complete(unit)]
        print('Pending Utah boundaries:',len(remaining),'processing:',min(20,len(remaining)),flush=True)
        requested=remaining[:20]
    else:
        requested=sys.argv[2:]
    failures={}
    # Statewide boundaries have far more roads and land polygons than ordinary
    # units. Process those one at a time to bound peak memory.
    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        jobs={pool.submit(run,unit):unit for unit in requested}
        for job in concurrent.futures.as_completed(jobs):
            try: job.result()
            except Exception as error:
                failures[jobs[job]]=str(error);print('FAILED',jobs[job],str(error),flush=True)
    if failures:
        (root/'failures.json').write_text(json.dumps(failures,indent=2),encoding='utf8')
        raise SystemExit(f'{len(failures)} units failed; review and retry')
