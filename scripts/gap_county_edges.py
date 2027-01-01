"""Retain only non-address fields from 2025 Census all-lines county archives."""
import json
import shapefile
import requests
from shapely.geometry import shape, mapping
from fetch_gap_context import CACHE, gaps, INVERSE, sh
from pyproj import Transformer

TIGER = 'https://www2.census.gov/geo/tiger/TIGER2025/EDGES/tl_2025_'
fields = ['TLID','MTFCC','FULLNAME','ROADFLG','RAILFLG','HYDROFLG','TNIDF','TNIDT']


def collect():
    CACHE.mkdir(exist_ok=True, parents=True)
    names = {(r['state'],r['county']) for _,r,_,_ in gaps()}
    counties = [r.GEOID for r in shapefile.Reader('out/road-county.zip').iterRecords()
                if (r.STUSPS,r.NAME) in names]
    assert len(counties) == len(names)
    for code in counties:
        dest = CACHE / (code+'.zip')
        if not dest.exists():
            response = requests.get(TIGER+code+'_edges.zip', timeout=90)
            response.raise_for_status()
            assert response.content[:2] == b'PK'
            dest.write_bytes(response.content)
    points = [sh.transform(line.buffer(100), INVERSE.transform, interleaved=False) for _, _, line, _ in gaps()]
    tree = sh.STRtree(points)
    # Use equivalent WGS84 locations for the display coordinates.
    to_map = Transformer.from_crs(4269,4326,always_xy=True)
    rows = []
    for code in sorted(counties):
        path = CACHE / (code+'.zip')
        with shapefile.Reader(str(path), encoding='latin1') as edges:
            for g in edges.iterShapes():
                if not g.points or not len(tree.query(sh.box(*g.bbox))):
                    continue
                p = edges.record(g.oid, fields=fields).as_dict()
                if not any(p[k]=='Y' for k in ('ROADFLG','RAILFLG','HYDROFLG')):
                    continue
                geom = sh.transform(shape(g.__geo_interface__),to_map.transform,interleaved=False)
                if not len(tree.query(geom,predicate='intersects')):
                    continue
                rows.append(dict(geometry=mapping(geom),properties=dict(p,countyFips=path.stem)))
        print(path.stem,len(rows),flush=True)
    (CACHE/'edges.json').write_text(json.dumps(rows),encoding='utf8')


if __name__ == '__main__':
    collect()
