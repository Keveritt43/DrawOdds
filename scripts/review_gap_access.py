"""Add separate road, trail and polygon evidence without changing route access."""
import csv
import json
import re
from collections import Counter
from pathlib import Path

from fetch_gap_access import CACHE, OTHER
from gap_land import locations
from gap_records import covers, metric, sh, shape
from idaho_private_crossings import SYMBOLS, crossing
from review_gap_routes import section

FIELDS = ('accessRefs', 'recNote', 'recStraight', 'recBend', 'crossingCaution',
          'forestRight', 'easementNote', 'trailNote', 'recLimit')


def layer_index(folder, key):
    features = json.loads((folder/(key+'.json')).read_bytes())
    return sh.STRtree(metric([shape(f['geometry']) for f in features])), [f['properties'] for f in features]


def line_match(geom, line):
    parts = [g for g in sh.get_parts(geom) if g.geom_type == 'LineString' and g.is_simple]
    if any(covers(g, line) for g in parts):
        return 'straight'
    if any(section(g, line) for g in parts):
        return 'bend'


def extent(geom, line):
    # The screened gap is a straight comparison axis, never an inferred traveled route.
    polygon = sh.make_valid(geom)
    interior = polygon.buffer(-.5).intersection(line).length
    if interior < max(10, .20*line.length):
        return
    if polygon.covers(line):
        return 'full'
    return 'partial'


def route_note(a):
    symbol = a['SYMBOL']
    if symbol not in SYMBOLS:
        return
    label = ' · '.join(str(v) for v in (a['ID'], a['NAME'], SYMBOLS[symbol]) if v)
    if a['JURISDICTION']:
        label += ' · listed jurisdiction '+a['JURISDICTION']
    note = 'Idaho recreation map · '+label+'.'
    text = (a['Narrative'] or '').lower()
    if crossing(a):
        note += ' Idaho flags private ground here. Public access is unverified.'
    elif 'private land' in text and 'not assured' in text:
        note += ' Idaho warns that passage across private land between sections is uncertain.'
    elif 'access limited to non-motorized' in text:
        note += ' Check the nonmotorized limit near the forest boundary.'
    elif 'bridge approach' in text:
        note += ' Check the bridge width and wheelbase restrictions.'
    return note


def polygon_note(layer, a, match):
    scope = 'the entire straight gap' if match == 'full' else 'part of the straight gap'
    if layer == 'fsright':
        if not (a['righttype'] or '').startswith('Road Right-Of-Way') or a['expirationdate'] is not None:
            return
        case = a['localcaseid']
        return 'Forest Service road right-of-way area covers '+scope+'.'+(' Case '+case+'.' if case else '')
    number = (a['recording_number'] or '').strip()
    ref = ' Recording '+number+'.' if re.fullmatch(r'[0-9-]+', number) else ''
    return 'Forest Service easement area covers '+scope+'.'+ref


def annotate(p, line, layers):
    for field in FIELDS:
        p.pop(field, None)
    audit, refs, notes = [], [], {}
    for key, (tree, fields) in layers.items():
        for i in sorted(tree.query(line, predicate='dwithin', distance=10)):
            a, geom = fields[i], tree.geometries[i]
            if key == 'helena' and p['county'] != 'Lewis and Clark':
                continue
            if key in ('fsright', 'fsrow'):
                match = extent(geom, line)
                if not match:
                    continue
                note = polygon_note(key, a, match)
                if not note:
                    continue
                field = 'forestRight' if key == 'fsright' else 'easementNote'
                ref = a['surfacerightid'] if key == 'fsright' else a['geometry_id']
            else:
                match = line_match(geom, line)
                if not match:
                    continue
                field = 'recNote'
                if key == 'fswalk':
                    # Snow routes often follow the same road and say nothing about summer use.
                    if a['trail_type'] != 'TERRA' or a['terra_motorized'] != 'N':
                        continue
                    ref = a['trail_cn']
                    field = 'trailNote'
                    note = 'Forest Service trail '+str(a['trail_no'])+' is listed as nonmotorized. Check the separate road rules.'
                elif key == 'helena':
                    if not a['FULLNAME']:
                        continue
                    ref = a['GlobalID']
                    note = 'Lewis and Clark County maps '+a['FULLNAME']+' for emergency response. Access is unconfirmed.'
                else:
                    ref = a['GlobalID']
                    note = route_note(a)
                    if not note:
                        continue
                    if crossing(a):
                        p['crossingCaution'] = True
                    if p.get('limitedSpan') or p.get('bendLimit'):
                        note += ' A route symbol does not override vehicle restrictions.'
                    if p.get('adjoiningNote') and a['JURISDICTION'] == 'BLM' and 'outside BLM authority' in p['adjoiningNote']:
                        note += ' The maps disagree on who manages this section. Check locally.'
                    if a['SYMBOL'] not in (1, 5, 15) or 'nonmotorized limit' in note:
                        p['recLimit'] = True
                if field == 'recNote' and not (p.get('spanMatch') or p.get('bend')):
                    p['recStraight' if match == 'straight' else 'recBend'] = True
            assert ref
            identity = key+'/'+ref
            if identity not in refs:
                refs.append(identity)
            notes.setdefault(field, {})[note] = None
            audit.append([identity, match, note])
    if p.get('recStraight'):
        p.pop('recBend', None)
    if refs:
        p['accessRefs'] = '|'.join(refs)
    for field, lines in notes.items():
        p[field] = ' '.join(lines)
    return audit


def build():
    items = list(locations())
    rows = []
    for near, folder in [(True, CACHE), (False, OTHER)]:
        common = {k: layer_index(folder, k) for k in ('fsright', 'fsrow')}
        if near:
            common['fswalk'] = layer_index(folder, 'fswalk')
        for st in ('ID', 'MT'):
            layers = dict(common)
            if st == 'ID':
                layers['idpr'] = layer_index(folder, 'idpr')
            else:
                layers['helena'] = layer_index(OTHER, 'helena')
            path = Path('public/road-facilities')/(st.lower()+('-gaps' if near else '-other-gaps')+'.geojson')
            data = json.loads(path.read_bytes())
            subset = [g for _, r, g in items if r['state'] == st
                      and bool(int(r.get('public_samples', r.get('near_public')))) == near]
            stats = Counter()
            for f, line in zip(data['features'], subset, strict=True):
                assert metric([shape(f['geometry'])])[0].distance(line.centroid) < .2
                p = f['properties']
                matches = annotate(p, line, layers)
                for record in matches:
                    rows.append([st, p['county'], *f['geometry']['coordinates'], int(near), p['meters'], *record])
                stats.update(key for key in FIELDS if key in p)
            print(st, near, stats)
            path.write_text(json.dumps(data, separators=(',', ':'))+'\n', encoding='utf8', newline='\n')
    with open('docs/id-mt-gap-access.csv', 'w', newline='', encoding='utf8') as out:
        writer = csv.writer(out, lineterminator='\n')
        writer.writerow('state county longitude latitude near_public meters source match note'.split())
        writer.writerows(rows)


if __name__ == '__main__':
    build()
