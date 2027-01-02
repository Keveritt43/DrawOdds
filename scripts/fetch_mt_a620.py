"""Cache the six district road inventories and the CMR guide for mt_a620_roads.py."""
from collections import Counter
import gzip
import hashlib
import json
import re

from pyproj import Transformer
import pymupdf
import requests
from shapely.geometry import LineString, mapping

from fetch_hpms_west import FIELDS
from mt_a620_roads import CACHE, LINKS

GUIDE = 'https://www.fws.gov/sites/default/files/documents/2024-03/2024-cmr-guide-map.pdf'
GUIDE_DIGEST = '5be5ee491c3da79683b640dca7549df9a71936a946814861d433887a13af9b69'


def fetch(name, url):
    dest = CACHE / (name+'.geojson.gz')
    if dest.exists():
        return
    where, fields = '1=1', '*'
    if name == 'roads':
        where = 'STATE_ID=30 AND DATA_YEAR=2024 AND F_SYSTEM IN (5,6,7)'
        fields = FIELDS
    elif name == 'state':
        where = "SYSTEM IN ('Off System','Urban')"
        fields = ('OBJECTID,ROUTE_ID,ROUTE_NAME,SYSTEM,ROUTE_CATG,THRU_LANES,SEASONAL,SURF_TYPE,'
                  'SURF_WIDTH,COUNTY,CITY,FUNC_CLASS,BEGIN_MILE,END_MILE,RECORD_LENGTH')
    response = requests.get(url+'/query', params=dict(
        where=where, returnIdsOnly='true', f='json', geometry='-109.06,47.44,-107.19,48.49',
        geometryType='esriGeometryEnvelope', inSR=4326, spatialRel='esriSpatialRelIntersects'),timeout=60)
    response.raise_for_status()
    ids = sorted(response.json()['objectIds'])
    if not ids or len(set(ids)) != len(ids):
        raise ValueError(name)
    (CACHE / (name+'ids.json')).write_bytes(response.content)
    results = []
    for i in range(0,len(ids),120):
        batch = ids[i:i+120]
        response = requests.get(url+'/query', params=dict(
            objectIds=','.join(map(str,batch)), outFields=fields, returnGeometry='true',
            outSR=4326, f='geojson'),timeout=65)
        response.raise_for_status()
        rows = response.json()['features']
        if sorted(x['properties']['OBJECTID'] for x in rows) != batch:
            raise ValueError(f'Incomplete {name} batch at {i}')
        results.extend(rows)
    data = dict(url=url, where=where, features=results)
    dest.write_bytes(gzip.compress(json.dumps(data,separators=(',',':')).encode(),mtime=0))


def guide():
    path = CACHE/'cmr.pdf'
    if not path.exists():
        response = requests.get(GUIDE, timeout=90)
        response.raise_for_status()
        path.write_bytes(response.content)
    if hashlib.sha256(path.read_bytes()).hexdigest()!=GUIDE_DIGEST:
        raise ValueError('Recheck the new map legend, viewport and restrictions')
    doc = pymupdf.open(path)
    page = doc[0]
    viewport = doc.xref_get_key(page.xref,'VP')[1]

    def field(tag):
        return [float(n) for n in re.search('/'+tag+r'\[([^]]+)\]',viewport)[1].split()]

    # The viewport is rotated. Interpolate along the bottom and left edges in NAD83 UTM 13N.
    x0,y0,x1,y1 = field('BBox')
    to_utm = Transformer.from_crs(4269,26913,always_xy=True)
    to_metric = Transformer.from_crs(26913,5070,always_xy=True)
    ll = field('GPTS')
    (cx,cy),(ax,ay),(ex,ey),_ = [to_utm.transform(ll[i+1],ll[i]) for i in range(0,8,2)]

    height = page.rect.height
    def coords(pt):
        u = (pt[0]-x0)/(x1-x0)
        v = (height-pt[1]-y0)/(y1-y0)
        return to_metric.transform(ax+u*(ex-ax)+v*(cx-ax),ay+u*(ey-ay)+v*(cy-ay))

    dashed = '[ 2.9999998 1.9999999 ] 0'
    legend = {((0,0,0),1,'[] 0'):'dirt', ((.518,0,.659),2,'[] 0'):'gravel',
              ((1,0,0),1,dashed):'seasonal', ((0,0,0),1,dashed):'private',
              ((.663,0,.902),1.5,'[] 0'):'tour'}
    lines = []
    for drawing in page.get_drawings():
        if not drawing['color'] or drawing['rect'].y1>height-y0:
            continue
        style = (tuple(round(v,3) for v in drawing['color']),round(drawing['width'],2),drawing['dashes'])
        if style not in legend:
            continue
        points = []
        for item in drawing['items']:
            if item[0]!='l':
                continue
            if points and points[-1]!=item[1]:
                lines.append((legend[style],mapping(LineString([coords(p) for p in points]))))
                points = []
            if not points:
                points.append(item[1])
            points.append(item[2])
        if points:
            lines.append((legend[style],mapping(LineString([coords(p) for p in points]))))
    if Counter(kind for kind,g in lines)!=dict(dirt=1130,tour=132,gravel=110,private=37,seasonal=4):
        raise ValueError('Recheck PDF stroke extraction')
    (CACHE/'guide.json').write_text(json.dumps(lines))


if __name__=='__main__':
    CACHE.mkdir(exist_ok=True,parents=True)
    for name,url in LINKS.items():
        fetch(name,url)
    guide()
