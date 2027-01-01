"""Check surface management along a comparison axis. Never infer a road or an easement."""
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from fetch_gap_context import gaps, CACHE, INVERSE
from gap_land import SERVICES
from local_road_sources import get

LAND = CACHE / 'management'
FRACTIONS = (.25, .5, .75)


def check(item):
    key, row, line, _ = item
    path = LAND / (key+'.json')
    if path.exists():
        return
    url, field = SERVICES[row['state']]
    samples = []
    for f in FRACTIONS:
        p = line.interpolate(f, normalized=True)
        x, y = INVERSE.transform(p.x, p.y)
        result = get(url, geometry=f'{x:.8f},{y:.8f}', geometryType='esriGeometryPoint', inSR=4326,
                     spatialRel='esriSpatialRelIntersects', where='1=1', outFields='OBJECTID,'+field,
                     returnGeometry='false', f='json')
        assert 'features' in result and not result.get('exceededTransferLimit')
        samples.append(sorted((a['attributes']['OBJECTID'], a['attributes'][field] or 'UNKNOWN')
                              for a in result['features']))
    path.write_text(json.dumps(samples), encoding='utf8')


if __name__ == '__main__':
    LAND.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        jobs = [pool.submit(check,item) for item in gaps()]
        errors = []
        for i, job in enumerate(as_completed(jobs),1):
            if job.exception():
                errors.append(str(job.exception())[:155])
                print(errors[-1], flush=True)
            if i%25 == 0:
                print(i,flush=True)
        assert not errors, len(errors)
