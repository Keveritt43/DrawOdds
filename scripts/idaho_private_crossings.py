"""Publish only state warnings that explicitly question public passage over private ground."""
from collections import Counter
import csv
import json
from pathlib import Path
from audit_road_miles import boundaries, MILE
from fetch_gap_access import CACHE
from road_evidence import metric, sh, shape, mapping

# Keys from the Idaho Recreation Trails symbol renderer. Keep trails distinct from roads.
SYMBOLS = {0:'nonmotorized', 1:'automobile', 2:'seasonal automobile', 3:'highway legal vehicles, OHVs prohibited',
           4:'seasonal highway legal vehicles', 5:'high clearance', 6:'seasonal high clearance',
           7:'50 inches or narrower', 8:'seasonal, 50 inches or narrower', 9:'motorcycle',
           10:'seasonal motorcycle', 15:'other road', 16:'seasonal other road', 18:'UTV',
           19:'seasonal UTV', 51:'non-mechanized', 52:'e-bike, check class'}
WARNINGS = {
    'Route segment identified as over private ground, right of public access is not validated: Respect landowner, signs, & gates.',
    'Right of public access over private ground is not validated, contact Ranger District for more information.',
    'Right of public access over private ground is not validated.',
}


def crossing(p):
    return p['JURISDICTION'] == 'Private' and p['Narrative'] in WARNINGS


def build():
    counties = [(name, sh.make_valid(geo)) for kind, name, geo in boundaries('ID') if kind == 'county']
    index = sh.STRtree([g for name, g in counties])
    output, audit, reasons = [], [], Counter()
    seen = set()
    for f in json.loads((CACHE/'idpr-all.json').read_bytes()):
        p = f['properties']
        if not crossing(p):
            reasons['different notice'] += 1
            continue
        assert p['GlobalID'] and p['GlobalID'] not in seen
        seen.add(p['GlobalID'])
        geom = shape(f['geometry'])
        matches = sorted(counties[i][0] for i in index.query(geom, predicate='intersects'))
        if not matches:
            reasons['outside Idaho'] += 1
            continue
        length = metric([geom])[0].length
        simple = sh.set_precision(geom.simplify(.000004), .000001)
        if length < 1 or simple.is_empty:
            reasons['too short'] += 1
            continue
        assert simple.geom_type in ('LineString', 'MultiLineString')
        props = dict(guid=p['GlobalID'], category=SYMBOLS[p['SYMBOL']], county=' / '.join(matches))
        if p.get('NAME'):
            props['name'] = p['NAME']
        audit.append([p['GlobalID'], '|'.join(matches), p['ID'], p['NAME'], p['SYMBOL'], round(length, 2)])
        output.append(dict(type='Feature', properties=props, geometry=mapping(simple)))
        reasons[props['category']] += 1
    dest = Path('public/road-facilities/id-private-crossings.geojson')
    dest.write_text(json.dumps(dict(type='FeatureCollection', features=output),
                               separators=(',', ':'))+'\n', encoding='utf8', newline='\n')
    with open('docs/id-private-crossings.csv', 'w', encoding='utf8', newline='') as out:
        writer = csv.writer(out, lineterminator='\n')
        writer.writerow('global_id counties route name symbol meters'.split())
        writer.writerows(audit)
    print(reasons, len(output), round(sum(row[-1] for row in audit)/MILE, 2), 'source miles')


if __name__ == '__main__':
    build()
