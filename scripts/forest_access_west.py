"""Prepare the seven additional MAPLand layers without personal names or access claims."""
import json
import sys
from pathlib import Path
from forest_sources import EASEMENT, fetch_source
from merge_forest_roads import extract
from road_evidence import sh, mapping

WEST='AZ CO NM NV OR UT WY'.split()


def package(state):
    features=[]
    for geom,p in extract(state,'fs_access'):
        g=sh.make_valid(geom)
        assert g.geom_type in ('Polygon','MultiPolygon')
        g=sh.set_precision(g.simplify(.000004),.000001)
        if g.is_empty:
            print(state,'empty',p['source_id'])
            continue
        props=dict(kind='fs_access',source_id=p['source_id'],accessClass=-1,
                   RECORDING_NUMBER=p['recording_number'],name=p['agency_unit'])
        features.append(dict(type='Feature',geometry=mapping(g),properties=props))
    output=Path(f'public/road-facilities/{state.lower()}-rights.geojson')
    output.write_text(json.dumps(dict(type='FeatureCollection',features=features),separators=(',',':'))+'\n')
    print(state,len(features),output.stat().st_size,flush=True)


if __name__=='__main__':
    for state in WEST:
        if '--fetch' in sys.argv:
            fetch_source(state,EASEMENT)
        package(state)
