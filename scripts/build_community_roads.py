"""Prepare standalone ODbL overlays. Never assign an agency access class."""
import gzip
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import shapefile
from shapely.ops import substring
from extract_community_roads import CACHE, SKIP, restriction, reports
from gap_land import locations, INVERSE
from review_gap_access import line_match, metric, sh, shape

SCALE = 2
ROOT = Path('public/community-roads')


def outline(state):
    counties = [shape(row.shape.__geo_interface__) for row in
                shapefile.Reader('out/road-county.zip').iterShapeRecords() if row.record.STUSPS == state]
    mask = sh.union_all(sh.make_valid(counties))
    sh.prepare(mask)
    return mask


def matches(state, nearby):
    """Check only unmatched gaps. Publish the portion of the observed way, never a connector."""
    ways = [(i, xy, tags) for i, xy, tags in nearby if tags.get('service') not in SKIP]
    tree = sh.STRtree(metric([sh.LineString(coords) for _, coords, _ in ways]))
    for near in (True, False):
        suffix = '-gaps' if near else '-other-gaps'
        path = Path('public/road-facilities') / (state.lower() + suffix + '.geojson')
        points = json.loads(path.read_bytes())['features']
        lines = [g for _, r, g in locations() if r['state'] == state
                 and bool(int(r.get('public_samples', r.get('near_public')))) == near]
        count = Counter()
        for point, gap in zip(points, lines, strict=True):
            p = point['properties']
            assert metric([shape(point['geometry'])])[0].distance(gap.centroid) < .2
            if any(p.get(k) for k in ('spanMatch', 'bend', 'recStraight', 'recBend')):
                continue
            found = False
            for i in sorted(tree.query(gap.buffer(10))):
                way = tree.geometries[i]
                match = line_match(way, gap)
                if not match:
                    continue
                segment = substring(way, *(way.project(sh.Point(pt)) for pt in gap.coords))
                geom = sh.transform(segment, INVERSE.transform, interleaved=False)
                ref, _, tags = ways[i]
                found = True
                yield 'osm_match', ref, geom, dict(reports(tags), match=match)
            count[p['county'] if found else 'remaining'] += 1
        print(state, 'near' if near else 'other', count, flush=True)


def features(state, data, nearby):
    mask = outline(state)
    for ref, (x, y, tags) in data['nodes'].items():
        pt = sh.Point(x, y)
        if mask.covers(pt):
            yield 'osm_barrier', ref, pt, tags
    for ref, coords, tags in data['ways']:
        line = sh.LineString(coords)
        if not mask.covers(line):
            parts = [p for p in sh.get_parts(mask.intersection(line)) if p.geom_type == 'LineString' and p.length]
            if not parts:
                continue
            line = sh.MultiLineString(parts)
        yield 'osm_limit', ref, line, tags
    yield from matches(state, nearby)


def tile_keys(bounds):
    x0, y0, x1, y1 = [math.floor(v * SCALE) for v in bounds]
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            yield f'{x}_{y}'


def compact(data):
    return json.dumps(data, separators=(',', ':'), ensure_ascii=False).encode()


def build(state):
    directory = ROOT / state.lower()
    directory.mkdir(exist_ok=True, parents=True)
    data = json.loads((CACHE / (state + '-limits.json')).read_bytes())
    nearby = json.loads((CACHE / (state + '.json')).read_bytes())
    assert data['date'] and data['date'] == nearby['date']
    tiles = defaultdict(list)
    counts = Counter()
    seen = Counter()
    for kind, ref, geom, tags in features(state, data, nearby['ways']):
        key = kind, str(ref)
        if seen[key]:
            assert kind == 'osm_match'
            tags['part'] = seen[key]
        seen[key] += 1
        props = dict(kind=kind, source_id=str(ref), **tags)
        limit = restriction(tags)
        if limit:
            props['limit'] = limit
        counts[kind, limit or 'unspecified'] += 1
        if tags.get('locked') == 'yes':
            counts['locked', kind] += 1
        assert geom.is_valid and not geom.is_empty
        item = dict(type='Feature', properties=props, geometry=geom.__geo_interface__)
        for tile in tile_keys(geom.bounds):
            tiles[tile].append(item)
    print(state, counts, flush=True)
    for tile, items in tiles.items():
        (directory / (tile + '.json.gz')).write_bytes(gzip.compress(compact(items), compresslevel=6, mtime=0))
    manifest = dict(tiles=sorted(tiles), tileScale=SCALE, snapshot=data['date'],
                    attribution='© OpenStreetMap contributors', license='Open Database License (ODbL) 1.0',
                    sources=dict(copyright='https://www.openstreetmap.org/copyright',
                                 terms='https://opendatacommons.org/licenses/odbl/1-0/'))
    (directory / 'index.json').write_bytes(compact(manifest) + b'\n')


if __name__ == '__main__':
    for code in ('ID', 'MT'):
        build(code)
