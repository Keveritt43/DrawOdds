"""Add authoritative transportation routes to the existing access pilot snapshots."""
import datetime
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys

sys.path.insert(0, str(Path('out/geodeps').resolve()))
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from pyproj import Transformer
from shapely import make_valid
from shapely.geometry import shape, mapping
from shapely.ops import transform, unary_union

ITD = 'https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/RoadNetwork_Primary/MapServer'
WSDOT = 'https://data.wsdot.wa.gov/arcgis/rest/services/Shared/WSDOTPublicRoads/MapServer'
CRAB = 'https://data.wsdot.wa.gov/arcgis/rest/services/Shared/CRABRoutes/MapServer/0'
MDT = 'https://gis.mtmdt.us/server/rest/services/MDTGIS/State_Maintained_Routes/MapServer'
IDFG = 'https://gisportal-idfg.idaho.gov/hosting/rest/services/Hunting/MapServer/3'
FWP = 'https://fwp-gis.mt.gov/arcgis/rest/services/admbnd/huntingDistricts/MapServer/3'
WA_UNITS = Path('out/wa-terrain-sources/units.json')

SOURCES = {
    'idaho': [('itd_highway', ITD + '/6', 'RouteId,SHSNumber,Travelway,RoadType', 'ToDate IS NULL')],
    'washington': [
        *[(f'wsdot_state_{i}', f'{WSDOT}/{i}', 'RouteID,StateRouteNumber,DISPLAY', '1=1')
          for i in (1, 2, 3, 4)],
        ('wa_county_public', CRAB, 'RoadNumber,RouteIdentifier,LRSDate', '1=1'),
    ],
    'montana': [(f'mdt_{i}', f'{MDT}/{i}', 'ROUTE_ID,ROUTE_NAME,SIGN_ROUTE,SYSTEM', '1=1')
                for i in (0, 1, 2)],
}

def fetch(url, **params):
    with requests.Session() as session:
        session.mount('https://', HTTPAdapter(max_retries=Retry(total=4, backoff_factor=1, status_forcelist=[429,500,502,503,504])))
        response = session.get(url + '/query', params=params, timeout=75)
        response.raise_for_status()
        data = response.json()
    if 'error' in data:
        raise ValueError((url, data['error']))
    return data

def boundary(url, where):
    features = fetch(url, where=where, outSR=4326, f='geojson')['features']
    if len(features) != 1:
        raise ValueError((url, where, len(features)))
    return make_valid(shape(features[0]['geometry']))

def read_roads(spec, areas):
    kind, url, fields, where = spec
    bounds = unary_union(list(areas.values())).bounds
    ids_result = fetch(url, where=where, geometry=','.join(map(str,bounds)),
                       geometryType='esriGeometryEnvelope', inSR=4326,
                       spatialRel='esriSpatialRelIntersects', returnIdsOnly='true', f='json')
    ids = ids_result['objectIds'] or []
    oid = ids_result['objectIdFieldName']
    features = []
    for offset in range(0, len(ids), 100):
        batch = ids[offset:offset+100]
        features.extend(fetch(url, objectIds=','.join(map(str,batch)), outFields=f'{oid},{fields}',
                              outSR=4326, returnGeometry='true', f='geojson')['features'])
    seen = [f['properties'][oid] for f in features]
    if sorted(seen) != sorted(ids) or len(set(ids)) != len(ids):
        raise ValueError((kind, 'incomplete or duplicate source IDs'))
    output = {unit: [] for unit in areas}
    for feature in features:
        geometry = make_valid(shape(feature['geometry']))
        properties = {k: v for k,v in feature['properties'].items() if k != oid and v is not None}
        properties.update(kind=kind, source_id=str(feature['properties'][oid]))
        for unit, area in areas.items():
            if geometry.intersects(area):
                clipped = geometry.intersection(area)
                if clipped.length > 0:
                    output[unit].append(dict(type='Feature', geometry=mapping(clipped), properties=properties))
    return spec, output, len(ids)

def update(state, areas, units=None):
    with ThreadPoolExecutor(max_workers=5) as pool:
        results = list(pool.map(lambda spec: read_roads(spec, areas), SOURCES[state]))
    if not any(features for _, groups, _ in results for features in groups.values()):
        raise ValueError((state, 'no authoritative roads found'))
    for unit in areas:
        path = Path(f'public/{state}-access/{unit}.geojson')
        meta_path = Path('data') / {
            'idaho': f'id{unit}-access-meta.json', 'washington': f'wa-access-{unit}-meta.json',
            'montana': 'mt-a620-access-meta.json',
        }[state]
        collection = json.loads(path.read_bytes())
        prior_kinds = {spec[0] for spec, _, _ in results}
        collection['features'] = [f for f in collection['features'] if f['properties']['kind'] not in prior_kinds]
        metadata = json.loads(meta_path.read_bytes())
        metadata['publicRoadsFetched'] = datetime.date.today().isoformat()
        for (kind, url, *_), groups, source_bbox in results:
            features = groups[unit]
            if units:
                for feature in features:
                    feature['properties']['intersects_unit'] = shape(feature['geometry']).intersects(units[unit])
            metadata['sources'][kind] = url
            metadata['counts'][kind] = {'source_bbox': source_bbox, 'in_unit': sum(f['properties'].get('intersects_unit', True) for f in features)}
            if units:
                metadata['counts'][kind]['in_coverage'] = len(features)
            collection['features'].extend(features)
            print(state, unit, kind, len(features), flush=True)
        raw = json.dumps(collection, separators=(',', ':')).encode()
        path.write_bytes(raw)
        metadata['sha256'] = hashlib.sha256(raw).hexdigest()
        meta_path.write_text(json.dumps(metadata, indent=2) + '\n', encoding='utf-8')

if __name__ == '__main__':
    state = sys.argv[1]
    if state == 'idaho':
        ids = ('36','48','49','50','54')
        with ThreadPoolExecutor(max_workers=5) as pool:
            areas = dict(zip(ids, pool.map(lambda unit: boundary(IDFG, f"NAME='{unit}'"), ids)))
        update(state, areas)
    elif state == 'washington':
        to_lonlat = Transformer.from_crs(5070,4326,always_xy=True).transform
        features = json.loads(WA_UNITS.read_bytes())['features']
        meters = {str(f['properties']['WA_KEY']): make_valid(shape(f['geometry']))
                  for f in features if str(f['properties']['WA_KEY']) in ('328','329','334','340')}
        if len(meters) != 4:
            raise ValueError('Expected all four Washington pilot units')
        update(state, {u: transform(to_lonlat, g.buffer(16093.44)) for u,g in meters.items()},
               {u: transform(to_lonlat, g) for u,g in meters.items()})
    elif state == 'montana':
        update(state, {'a620': boundary(FWP, "DISTRICT='620'")})
    else:
        raise ValueError(state)
