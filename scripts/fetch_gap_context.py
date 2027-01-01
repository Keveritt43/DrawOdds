"""Snapshot federal cartography around near-public road gaps. No owner details."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path

from gap_land import locations, INVERSE, sh
from local_road_sources import get
from fetch_state_road_sources import BLM

CACHE = Path('out/extra35')
NHD = 'https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/'
CARTO = 'https://carto.nationalmap.gov/arcgis/rest/services/transportation/MapServer/'
SOURCES = {'water': NHD+'12', 'river': NHD+'9',
           'local': CARTO+'32', 'four': CARTO+'35', 'closedroad': CARTO+'36',
           'paths': CARTO+'37', 'rail': CARTO+'38', 'connect': CARTO+'31',
           'national': BLM+'/0', 'limited': BLM+'/1'}


def gaps():
    for state in ('ID', 'MT'):
        p = Path('public/road-facilities')/(state.lower()+'-gaps.geojson')
        markers = json.loads(p.read_bytes())['features']
        group = [t for t in locations() if t[1]['state'] == state
                 and int(t[1].get('public_samples', t[1].get('near_public')))]
        for f, (key, row, line) in zip(markers, group, strict=True):
            if not any(f['properties'].get(k) for k in ('spanMatch', 'bend', 'recStraight', 'recBend')):
                yield key, row, line, f


def collect(layer):
    path = CACHE/(layer+'.json')
    if path.exists():
        return
    url = SOURCES[layer]
    ids = set()
    size = 8
    for i in range(0, len(rings), size):
        partial = CACHE / f'{layer}-{i}-ids'
        if partial.exists():
            ids.update(json.loads(partial.read_bytes()))
            continue
        geometry = json.dumps(dict(rings=rings[i:i+size], spatialReference=dict(wkid=4326)), separators=(',', ':'))
        result = get(url, geometry=geometry, geometryType='esriGeometryPolygon', inSR=4326,
                     spatialRel='esriSpatialRelIntersects', returnIdsOnly='true', where='1=1', f='json')
        partial.write_text(json.dumps(result['objectIds'] or []))
        ids.update(result['objectIds'] or [])
    rows = []
    for i in range(0, len(ids), 60):
        batch = sorted(ids)[i:i+60]
        result = get(url, objectIds=','.join(map(str,batch)), outFields='*',
                     returnGeometry='true', outSR=4326, f='geojson')
        assert len(batch) == len(result['features'])
        rows.extend(result['features'])
    print(layer, len(rows), flush=True)
    path.write_text(json.dumps(rows), encoding='utf8')


if __name__ == '__main__':
    CACHE.mkdir(exist_ok=True)
    rings = []
    for _, _, line, _ in gaps():
        poly = sh.transform(line.buffer(30, cap_style='square'), INVERSE.transform, interleaved=False)
        rings.append([[round(x, 7), round(y, 7)] for x, y in poly.exterior.coords])
    with ThreadPoolExecutor(4) as pool:
        jobs = {pool.submit(collect, k): k for k in SOURCES}
        for job, key in jobs.items():
            if job.exception():
                print(key, str(job.exception())[:170], flush=True)
                job.result()
