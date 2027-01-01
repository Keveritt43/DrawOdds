"""Fetch optional USGS stream intersections. Never infer a dry crossing from a missing response."""
import json
from concurrent.futures import ThreadPoolExecutor

import requests
from pyproj import Transformer

from fetch_gap_context import CACHE, NHD, gaps, sh

PROJECT = Transformer.from_crs(5070,3857,always_xy=True)


def collect(item):
    i,(key,_,g,_) = item
    target = CACHE / (key+'.geojson')
    if target.exists():
        return
    bounds = sh.transform(g.buffer(5),PROJECT.transform,interleaved=False).bounds
    try:
        result = requests.get(NHD+'6/query',params=dict(
            geometry=','.join(f'{x:.2f}' for x in bounds),geometryType='esriGeometryEnvelope',
            inSR=3857,outSR=4326,outFields='OBJECTID,ftype,fcode,gnis_name,permanent_identifier',
            returnGeometry='true',spatialRel='esriSpatialRelIntersects',where='ftype IN (460,336)',f='geojson'),
            timeout=(10,50))
        result.raise_for_status()
        data = result.json()
        assert not data.get('exceededTransferLimit')
        target.write_text(json.dumps(data['features']),encoding='utf8')
    except (requests.RequestException,KeyError,AssertionError):
        print('No response',key,flush=True)


def combine():
    data = {}
    unavailable = []
    for key,row,g,f in gaps():
        file = CACHE / (key+'.geojson')
        if not file.exists():
            unavailable.append(key)
            continue
        for r in json.loads(file.read_bytes()):
            r['properties'] = {k.upper():v for k,v in r['properties'].items()}
            data[r['properties']['PERMANENT_IDENTIFIER']] = r
    print(len(data),'flowlines,',len(unavailable),'queries unavailable')
    (CACHE/'stream.json').write_text(json.dumps(list(data.values())),encoding='utf8')
    (CACHE/'missing.json').write_text(json.dumps(unavailable),encoding='utf8')


if __name__=='__main__':
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(collect,enumerate(gaps())))
    combine()
