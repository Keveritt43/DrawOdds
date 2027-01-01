"""Snapshot only public road attributes from county maps around Montana gap markers."""
import json
from fetch_span_records import cache
from gap_land import locations, INVERSE, sh
from local_road_sources import SOURCES, get


def fetch(county):
    url, _, fields = SOURCES['MT'][county.lower()]
    rings = []
    for _, row, line in locations():
        if row['state'] != 'MT' or row['county'] != county:
            continue
        area = sh.transform(line.buffer(25, quad_segs=1, cap_style='square'),
                            INVERSE.transform, interleaved=False)
        rings.append([[round(x, 7), round(y, 7)] for x, y in area.exterior.coords])
    ids = set()
    for i in range(0, len(rings), 5):
        mask = dict(rings=rings[i:i+5], spatialReference=dict(wkid=4326))
        result = get(url, geometry=json.dumps(mask, separators=(',', ':')), inSR=4326,
                     geometryType='esriGeometryPolygon', spatialRel='esriSpatialRelIntersects',
                     returnIdsOnly='true', where='1=1', f='json')
        ids.update(result['objectIds'] or [])
    assert ids
    oid = result['objectIdFieldName']
    features = []
    for start in range(0, len(ids), 125):
        batch = sorted(ids)[start:start+125]
        rows = get(url, objectIds=','.join(map(str, batch)), outFields=oid+','+fields,
                   returnGeometry='true', outSR=4326, f='geojson')['features']
        assert {f['properties'][oid] for f in rows} == set(batch)
        features.extend(rows)
    cache.mkdir(exist_ok=True, parents=True)
    (cache/(county.lower()+'.json')).write_text(json.dumps(features), encoding='utf8')
    print(county, len(rings), len(features))


if __name__ == '__main__':
    for name in ('Flathead', 'Missoula'):
        fetch(name)
