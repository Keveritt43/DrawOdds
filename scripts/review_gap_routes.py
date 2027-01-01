"""Compare individual mapped bends, county status and federal route ends. Never draw a link."""
import csv
import json
from collections import defaultdict, Counter
from pathlib import Path
from shapely.ops import substring
from fetch_span_records import cache, sources
from gap_land import locations
from gap_records import OWNER, covers, metric, shape, sh
from review_private_spans import eligible

COUNTIES = ('flathead', 'missoula')
LAYERS = ('blm', 'mvum', 'dnrc', 'idown', 'closed', 'trail', 'mdt', 'usfs', *COUNTIES)
FIELDS = 'forestMeasures bend bendNote bendPrivate bendLimit countyStatus countyPrivate approaches approachRefs routeRefs adjoiningNote'.split()


def section(part, line):
    """Use one contiguous piece only. Reject loops, switchbacks and large detours."""
    ends = [sh.Point(pt) for pt in line.coords]
    error = max(part.distance(pt) for pt in ends)
    if error > 3:
        return
    sub = substring(part, *(part.project(pt) for pt in ends))
    if not sub.is_simple or not .90 * line.length <= sub.length <= 1.20 * line.length:
        return
    offset = sh.hausdorff_distance(sub, line)
    if offset > min(45, .22 * line.length):
        return
    progress = [line.project(sh.Point(pt)) for pt in sub.coords]
    if any(a > b + .1 for a, b in zip(progress, progress[1:])):
        return
    return tuple(round(float(n), 2) for n in (error, sub.length, offset))


def route_text(layer, p):
    if layer == 'idown' and p['Ownership'] in OWNER:
        return 'Idaho lists the '+OWNER[p['Ownership']]+' as owner on the bend ('+p['RouteID']+').'
    if layer == 'mdt' and p['ROUTE_ID']:
        return 'Montana DOT maps route '+p['ROUTE_ID']+' around the bend.'
    if layer == 'dnrc':
        name = (p['RoadName'] or '').strip() or 'this road'
        if eligible(p):
            return 'Montana DNRC lists '+name+' under private jurisdiction. Confirm permission or a public right of way.'
        if p['Status'] == 'Closed to Motorized Use':
            return 'Montana DNRC lists a motorized closure on '+name+'.'
        if p['Status'] in ('EX - EXISTING', '', None) and name != 'this road':
            return 'Montana DNRC maps '+name+' here.'
    if layer == 'blm':
        if p['PLAN_OHV_ROUTE_DSGNTN'] == 'CLOSED':
            return 'Idaho BLM shows an off-highway vehicle closure on the bend. Verify the responsible agency.'
        if p['PLAN_OHV_ROUTE_DSGNTN'] == 'LIMITED':
            return 'Idaho BLM lists limited off-highway vehicle use on the bend. Check local rules.'
        if p['PLAN_ROUTE_DSGNTN_AUTH'] != 'BLM':
            return 'The Idaho BLM inventory maps this bend without BLM designation authority.'
    if layer == 'closed':
        return 'Forest Service route '+p['id']+' appears in the closed-road inventory. Check current orders.'
    if layer == 'trail':
        return 'Forest Service trail '+p['id']+' follows this bend. Check vehicle type and width limits.'
    if layer in ('usfs', 'mvum'):
        return 'The Forest Service maps route '+p['id']+' here. Check the motor vehicle use map.'


def county_text(layer, p):
    if layer == 'flathead':
        if p['Class'] == 'Forest Service Road' or p['Designation'] not in ('PRIVATE', 'PUBLIC'):
            return
        return p['FullRdName'], p['Designation'].lower()
    if p['status'] == 'A' and p['county'] == 'MISSOULA' and p['roadclass'] != 'Forest Service':
        if p['access'] in ('Public', 'Private', 'Unknown'):
            return p['fullroadname'], p['access'].lower()


def approach(layer, p, row, n):
    if layer == 'blm' and row.get('source'+n) == 'blm_public_road':
        if not (p['DSTRBTE_EXTRNL_CODE'] == 'YES' and p['PLAN_ROUTE_DSGNTN_AUTH'] == 'BLM'
                and p['PLAN_OHV_ROUTE_DSGNTN'] == 'OPEN' and p['PLAN_ALLOW_MODE_TRNSPRT'] == 'ALL_MOTO_VEH'
                and p['PLAN_ACCESS_RSTRCT'] == 'NONE' and p['PLAN_SEASON_RSTRCT_CODE'] == 'NO'):
            return
        route = p['ROUTE_PLAN_ID']
        return 'BLM '+('route '+route if route else 'road · no plan number listed')
    if layer == 'mvum' and row.get('source'+n) == 'fs_road':
        name = (p['name'] or '').strip()
        if (not p['id'] or not name or name.casefold() != row['label'+n].strip().casefold()
                or p['jurisdiction'] != 'FS - FOREST SERVICE' or p['routestatus'] != 'EX - EXISTING'):
            return
        return 'Forest Service '+p['id']+' · '+name


def records(layer):
    for f in json.loads((cache/(layer+'.json')).read_bytes()):
        p = f['properties']
        if not f.get('geometry') or (layer == 'idown' and (p['ToDate'] or p['LocError'] != 'NO ERROR')):
            continue
        ref = (p.get('OBJECTID') or p.get('objectid')) if layer in (*COUNTIES, 'idown') else (
            p.get('GlobalID') or p.get('globalid'))
        if not ref:
            continue
        for part in sh.get_parts(metric([shape(f['geometry'])])[0]):
            if part.geom_type == 'LineString' and not part.is_empty:
                yield part, p, layer+'/'+str(ref)


def find(items):
    tree = sh.STRtree([line for _, _, line in items])
    evidence = defaultdict(list)
    ends = defaultdict(set)
    adjoining = defaultdict(list)
    for layer in LAYERS:
        for part, p, ref in records(layer):
            for i in tree.query(part, predicate='dwithin', distance=10):
                key, row, line = items[i]
                if layer in COUNTIES:
                    if row['county'].lower() != layer or row['state'] != 'MT':
                        continue
                elif sources[layer][1] not in ('ALL', row['state']):
                    continue
                if layer in ('blm', 'dnrc'):
                    adjoining[key, layer].append((part, p, ref))
                if layer in ('mvum', 'blm') and part.length >= 30:
                    for n, pt in zip('12', line.coords):
                        if sh.Point(pt).distance(part.boundary) <= 1:
                            label = approach(layer, p, row, n)
                            if label:
                                ends[key, n].add((label, ref))
                measures = section(part, line)
                if measures:
                    evidence[key].append((layer, p, ref, measures))
    return evidence, ends, adjoining


def joined(group, line, layer):
    """Recheck the four reviewed chains. Mixed records are never full owner matches."""
    if len(group) < 2:
        return
    for merged in sh.get_parts(sh.line_merge(sh.MultiLineString([g for g, p, ref in group]))):
        if not merged.is_simple or not covers(merged, line):
            continue
        sub = substring(merged, *(merged.project(sh.Point(pt)) for pt in line.coords))
        # Clipping can shift the first and last vertices by a fraction of a millimeter.
        pieces = [(p, ref) for g, p, ref in group if merged.covers(g)
                  and g.intersection(sub.buffer(.001)).length > .1]
        refs = sorted(set(ref for p, ref in pieces))
        if len(refs) < 2:
            continue
        if layer == 'blm':
            routes = {p['ROUTE_PLAN_ID'] for p, ref in pieces}
            if len(routes) == 1 and routes <= {'30351', '30263'} and {
                    p['PLAN_ROUTE_DSGNTN_AUTH'] for p, ref in pieces} == {'NON-BLM'}:
                return 'BLM route '+next(iter(routes))+' has adjoining sections outside BLM authority between the two ends. Check permission there.', refs
        else:
            names = {p['RoadName'] for p, ref in pieces}
            if names == {'UPPER DENVER'} and any(p['Status'] == 'Closed to Motorized Use' for p, ref in pieces):
                return 'Montana lists part of UPPER DENVER as closed to motorized use. Check Forest Service orders.', refs
            if names == {'FRONTAGE RD'} and all(not (p['Jurisdict'] or '').strip() for p, ref in pieces):
                return 'Montana maps adjoining sections of FRONTAGE RD without a listed jurisdiction.', refs


def annotate(p, item, evidence, ends, adjoining):
    key, row, line = item
    for field in FIELDS:
        p.pop(field, None)
    audit = []
    refs = []
    bends = []
    county = []
    for layer, fields, ref, measures in evidence[key]:
        if layer in COUNTIES:
            result = county_text(layer, fields)
            if not result:
                continue
            name, status = result
            note = row['county']+' County marks '+name+' as '+status+'.'
            if status == 'unknown':
                note = row['county']+' County lists access as unknown on '+name+'.'
            elif status == 'private':
                note += ' Confirm permission.'
                p['countyPrivate'] = True
            else:
                note += ' Check restrictions and both approaches.'
            county.append(note)
        else:
            if p.get('spanMatch'):
                continue
            note = route_text(layer, fields)
            if not note:
                continue
            bends.append(note)
            if layer == 'dnrc' and eligible(fields):
                p['bendPrivate'] = True
            if (layer in ('trail', 'closed') or fields.get('PLAN_OHV_ROUTE_DSGNTN') in ('CLOSED', 'LIMITED')
                    or fields.get('Status') == 'Closed to Motorized Use'):
                p['bendLimit'] = True
        if not p.get('spanMatch'):
            p['bend'] = True
        refs.append(ref)
        audit.append(['county' if layer in COUNTIES else 'bend', ref, *measures, note])
    if county:
        p['countyStatus'] = ' '.join(dict.fromkeys(county))
    if bends:
        p['bendNote'] = ' '.join(dict.fromkeys(bends))
    if not p.get('spanMatch') and not p.get('bend'):
        layer = 'blm' if row['state'] == 'ID' else 'dnrc'
        result = joined(adjoining[key, layer], line, layer)
        if result:
            note, records = result
            p['adjoiningNote'] = note
            refs.extend(records)
            audit.append(['adjoining', '|'.join(records), '', '', '', note])
    if refs:
        p['routeRefs'] = '|'.join(dict.fromkeys(refs))
    labels, links = [], []
    # Name the actual side of the gap, even when both route numbers agree.
    dx, dy = (float(row['lon2'])-float(row['lon1'])), (float(row['lat2'])-float(row['lat1']))
    sides = (('West', 'East') if dx > 0 else ('East', 'West')) if abs(dx)*.7 > abs(dy) else (
        ('South', 'North') if dy > 0 else ('North', 'South'))
    for n, side in zip('12', sides):
        if len(ends[key, n]) != 1:
            continue
        label, ref = next(iter(ends[key, n]))
        labels.append(side+' end · '+label)
        links.append(ref)
        audit.append(['end '+n, ref, '', '', '', labels[-1]])
    if labels:
        p['approaches'] = '\n'.join(labels)
        p['approachRefs'] = '|'.join(dict.fromkeys(links))
    return audit


def forest_index():
    # A route can contain many sections. Match the original segment by route key AND both mileposts.
    index = {}
    for layer in ('mvum', 'trail', 'usfs', 'closed'):
        for f in json.loads((cache/(layer+'.json')).read_bytes()):
            p = f['properties']
            index[layer+'/'+p['globalid']] = '/'.join(str(p[k]) for k in ('rte_cn', 'bmp', 'emp'))
    return index


def measure_refs(p, index):
    refs = set()
    for field in ('approachRefs', 'routeRefs', 'spanRefs'):
        refs.update(ref for ref in p.get(field, '').split('|')
                    if ref.split('/')[0] in ('mvum', 'trail', 'usfs', 'closed'))
    if p.get('ashlandRecord'):
        refs.add('mvum/'+p['ashlandRecord'])
    if refs:
        p['forestMeasures'] = '|'.join(ref.split('/')[1]+'/'+index[ref] for ref in sorted(refs))


def build():
    items = list(locations())
    matches = find(items)
    index = forest_index()
    rows = []
    for state in ('ID', 'MT'):
        for near in (True, False):
            path = Path('public/road-facilities')/(state.lower()+('-gaps' if near else '-other-gaps')+'.geojson')
            data = json.loads(path.read_bytes())
            subset = [t for t in items if t[1]['state'] == state and
                      bool(int(t[1].get('public_samples', t[1].get('near_public')))) == near]
            stats = Counter()
            for f, item in zip(data['features'], subset, strict=True):
                assert metric([shape(f['geometry'])])[0].distance(item[2].centroid) < .2
                p = f['properties']
                audit = annotate(p, item, *matches)
                measure_refs(p, index)
                for record in audit:
                    rows.append([state, p['county'], *f['geometry']['coordinates'], int(near), p['meters'], *record])
                stats.update(field for field in FIELDS if field in p)
            print(state, near, stats)
            path.write_text(json.dumps(data, separators=(',', ':'))+'\n', encoding='utf8', newline='\n')
    with open('docs/id-mt-gap-routes.csv', 'w', encoding='utf8', newline='') as out:
        writer = csv.writer(out, lineterminator='\n')
        writer.writerow('state county longitude latitude near_public gap_m evidence records max_end_error_m section_m max_offset_m note'.split())
        writer.writerows(rows)


if __name__ == '__main__':
    build()
