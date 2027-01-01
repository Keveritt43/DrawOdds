"""Manual snapshot of route and recorded access layers. Use a fresh cache on refresh."""
import json
from pathlib import Path
from fetch_state_road_sources import query as post
from forest_sources import EASEMENT, FS
from gap_land import INVERSE, locations, sh
from local_road_sources import get

CACHE = Path('out/check32')
OTHER = Path('out/check32other')
SOURCES = {
    'idpr': 'https://services1.arcgis.com/CNPdEkvnGl65jCX8/arcgis/rest/services/Idaho_Recreation_Trails/FeatureServer/128',
    'fsrow': EASEMENT[1],
    'fsright': FS+'EDW_RightofWay_01/MapServer/0',
    'fswalk': FS+'EDW_TrailNFSPublish_01/MapServer/0',
}
PRIVATE = ("JURISDICTION='Private' OR UPPER(Narrative) LIKE '%PRIVAT%' OR "
           "UPPER(Narrative) LIKE '%EASEMENT%' OR UPPER(Narrative) LIKE '%PERMISSION%'")


def collect(layer, folder, lines):
    url = SOURCES[layer]
    # The hosted Idaho service rejects long geometry URLs.
    query = post if layer == 'idpr' else get
    folder.mkdir(parents=True, exist_ok=True)
    name = layer if lines is not None else layer+'-all'
    target = folder/(name+'.json')
    if target.exists():
        return
    if lines is None:
        ids = set(query(url, where=PRIVATE, returnIdsOnly='true', f='json')['objectIds'])
    else:
        ids = set()
        for start in range(0, len(lines), 12):
            part = folder/f'{name}-{start}-ids'
            if not part.exists():
                rings = []
                for line in lines[start:start+12]:
                    area = sh.transform(line.buffer(15, quad_segs=1, cap_style='square'),
                                        INVERSE.transform, interleaved=False)
                    rings.append([[round(x, 7), round(y, 7)] for x, y in area.exterior.coords])
                mask = dict(rings=rings, spatialReference=dict(wkid=4326))
                result = query(url, geometry=json.dumps(mask, separators=(',', ':')), inSR=4326,
                               geometryType='esriGeometryPolygon', spatialRel='esriSpatialRelIntersects',
                               returnIdsOnly='true', where='1=1', f='json')
                part.write_text(json.dumps(result['objectIds'] or []))
            ids.update(json.loads(part.read_bytes()))
    fields = {'fsright':'objectid,surfacerightid,righttype,localcaseid,expirationdate,rw_routeno,rw_jurisdiction',
              'fsrow':'objectid,geometry_id,recording_number,restrictions',
              'fswalk':'objectid,trail_cn,trail_no,trail_type,terra_motorized,trail_name',
              'idpr':'OBJECTID,GlobalID,JURISDICTION,ID,NAME,SYMBOL,Narrative,Season_Auto,Season_Jeep'}
    data = []
    for start in range(0, len(ids), 100):
        batch = sorted(ids)[start:start+100]
        result = query(url, objectIds=','.join(map(str, batch)), outFields=fields[layer],
                       returnGeometry='true', outSR=4326, f='geojson')
        rows = result['features']
        assert sorted((f['properties'].get('objectid') or f['properties'].get('OBJECTID')) for f in rows) == batch
        data.extend(rows)
    target.write_text(json.dumps(data), encoding='utf8')


def helena(items):
    url = 'https://helenamontanamaps.org/arcgisadp/rest/services/OpenData/ODRoads/MapServer/1'
    roads = {}
    for _, row, line in items:
        if row['state'] != 'MT' or row['county'] != 'Lewis and Clark':
            continue
        bbox = sh.transform(line.buffer(20), INVERSE.transform, interleaved=False).bounds
        result = get(url, geometry=','.join(str(round(x, 7)) for x in bbox),
                     geometryType='esriGeometryEnvelope', inSR=4326, where='1=1',
                     spatialRel='esriSpatialRelIntersects', outFields='OBJECTID,FULLNAME,CLASS,STRT_ID,GlobalID,SURFACE',
                     returnGeometry='true', outSR=4326, f='geojson')
        assert not result.get('exceededTransferLimit')
        for feature in result['features']:
            roads[feature['properties']['OBJECTID']] = feature
    (OTHER/'helena.json').write_text(json.dumps(list(roads.values())), encoding='utf8')



if __name__ == '__main__':
    items = list(locations())
    for key in SOURCES:
        for near, folder in [(True, CACHE), (False, OTHER)]:
            if key == 'fswalk' and not near:
                continue
            collect(key, folder, [g for _, r, g in items
                    if (key != 'idpr' or r['state'] == 'ID')
                    and bool(int(r.get('public_samples', r.get('near_public')))) == near])
    collect('idpr', CACHE, None)
    helena(items)
