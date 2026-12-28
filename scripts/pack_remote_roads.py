"""Pack 0.001-degree verified vehicle road cells by published vehicle schedule.
Manual build from local road files only, after select-road-terrain-features.ts.
"""
from collections import defaultdict
import gzip
import json
import math
from pathlib import Path
import runpy
import sys
import numpy as np
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling
from shapely.geometry import box,shape

base=runpy.run_path('scripts/build-road-terrain.py')
PILOTS=base['PILOTS']
ROAD=Path('public/access-road-tiles')


def schedule(p):
    if p['kind'] not in ('fs_road','fs_trail'):
        return ()
    keys=[k for k in ('passengervehicle','highclearancevehicle') if str(p.get(k)).lower()=='open']
    dates={str(p.get(k+'_datesopen') or '').strip() for k in keys}
    if '' in dates or '01/01-12/31' in dates:
        return ()
    return tuple(sorted(dates))


def pack(code):
    folder=ROAD/code
    meta=json.loads((folder/'index.json').read_bytes())
    assert meta['tileScale']==4
    groups=defaultdict(list)
    for tile in meta['tiles']:
        x,y=map(int,tile.split('_'))
        groups[x//4,y//4].append(tile)
    extra=defaultdict(list)
    for unit in PILOTS[code][1]:
        for f in json.loads(Path(f'out/road-terrain/{code}-{unit}.features').read_bytes()):
            a,b,c,d=map(math.floor,shape(f['geometry']).bounds)
            for x in range(a,c+1):
                for y in range(b,d+1):
                    extra[x,y].append(f)
    sheets=list(base['green_dot_sources']()) if code=='wa' else []
    out=Path('public/remote-roads')/code
    out.mkdir(parents=True,exist_ok=True)
    keys=[]
    for x,y in sorted(set(groups)|set(extra)):
        by_date=defaultdict(list)
        seen=set()
        for tile in groups[x,y]:
            for row in json.loads(gzip.decompress((folder/(tile+'.json.gz')).read_bytes())):
                p=row['properties']
                if p['accessClass']!=0:
                    continue
                identity=(p['kind'],p['source_id'])
                if identity in seen:
                    continue
                seen.add(identity)
                by_date[schedule(p)].append(row['geometry'])
        for row in extra[x,y]:
            by_date[schedule(row['properties'])].append(row['geometry'])
        transform=from_bounds(x,y,x+1,y+1,1000,1000)
        header=[]
        raw=[]
        by_date[()]
        for dates in sorted(by_date):
            shapes=by_date[dates]
            mask=rasterize(shapes,out_shape=(1000,1000),transform=transform,all_touched=True,dtype='uint8') if shapes else np.zeros((1000,1000),dtype=np.uint8)
            if not dates:
                for bounds,alpha,src in sheets:
                    if not bounds.intersects(box(x,y,x+1,y+1)):
                        continue
                    dst=np.zeros_like(mask)
                    reproject(alpha.astype(np.uint8),dst,src_transform=src,src_crs='EPSG:4326',
                              dst_transform=transform,dst_crs='EPSG:4326',resampling=Resampling.max)
                    mask|=dst
            ids=np.flatnonzero(mask)
            if len(ids):
                header.append([dates,len(ids)])
                raw.append(np.diff(ids,prepend=0).astype('<u4').tobytes())
        if header:
            key=f'{x}_{y}'
            payload=json.dumps(header,separators=(',',':')).encode()+b'\n'+b''.join(raw)
            (out/(key+'.bin.gz')).write_bytes(gzip.compress(payload,mtime=0,compresslevel=5))
            keys.append(key)
    assert keys
    (out/'index.json').write_text(json.dumps(keys,separators=(',',':'))+'\n')
    print(code,len(keys),sum(f.stat().st_size for f in out.glob('*.gz')),flush=True)


if __name__=='__main__':
    for state in sys.argv[1:]:
        pack(state)
