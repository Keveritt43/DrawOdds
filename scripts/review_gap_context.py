"""Review agency road continuity, mapped crossings and land at interior sample points."""
import csv
import json
from collections import Counter
from pathlib import Path

from shapely.ops import substring

from fetch_gap_context import CACHE, SOURCES, gaps, sh
from gap_management_samples import LAND
from review_gap_access import line_match, metric, shape

BASE = Path('out/gap-full')
ROAD_LAYERS = ('idown', 'blm', 'dnrc', 'closed', 'mvum', 'usfs', 'idpr', 'helena',
               'mdt', 'flathead', 'missoula', 'national', 'limited', 'local', 'four',
               'closedroad', 'connect', 'edges')
PATHS = {'idpr': Path('out/check32/idpr.json'), 'helena': Path('out/check32other/helena.json')}
ID_ONLY = {'idown','blm','idpr'}
MT_ONLY = {'dnrc','mdt','helena','flathead','missoula'}


def is_road(layer, p):
    if layer == 'idpr':
        return p['SYMBOL'] in (1,2,3,4,5,6,15,16)
    if layer == 'idown':
        return not p['ToDate'] and p['LocError'] == 'NO ERROR'
    if layer == 'edges':
        return p['ROADFLG'] == 'Y' and p['MTFCC'] not in ('S1710','S1720','S1780','S1820','S1830')
    if layer == 'blm':
        return 'TRAIL' not in (p['PLAN_ASSET_CLASS'] or '')
    return True


def layers():
    data = {}
    for name in (*ROAD_LAYERS, 'river', 'water', 'rail', 'stream'):
        folder = CACHE if name in SOURCES or name in ('edges','stream') else BASE
        path = PATHS.get(name, folder/(name+'.json'))
        rows = [(shape(f['geometry']),f['properties']) for f in json.loads(path.read_bytes()) if f.get('geometry')]
        geoms = metric([g for g,p in rows])
        data[name] = sh.STRtree(geoms), [p for g,p in rows]
    return data


def nearby(data, state, line):
    for name,(tree,props) in data.items():
        if (name in ID_ONLY and state!='ID') or (name in MT_ONLY and state!='MT'):
            continue
        records = []
        for i in sorted(tree.query(line,predicate='dwithin',distance=90)):
            for part in sh.get_parts(tree.geometries[i]):
                if not part.is_empty and part.distance(line)<=90:
                    records.append((part,props[i]))
        if records:
            yield name,records


def extent(road, line):
    if road.geom_type != 'LineString' or not road.is_simple or road.is_ring:
        return
    ends = [sh.Point(c) for c in line.coords]
    error = max(road.distance(pt) for pt in ends)
    if error > 10:
        return
    sub = substring(road, *(road.project(pt) for pt in ends))
    if sub.geom_type != 'LineString' or not sub.is_simple:
        return
    result = line_match(road,line)
    offset = sh.hausdorff_distance(sub,line)
    ratio = sub.length / line.length
    if not result:
        # Show other nearby bends separately from the original straight/curved matches.
        if not .90 <= ratio <= 1.50 or offset > min(90, .4*line.length):
            return
        progress = [line.project(sh.Point(pt)) for pt in sub.coords]
        if any(a>b+1 for a,b in zip(progress,progress[1:])):
            return
        result = 'nearby bend'
    return (result, round(error,2), round(sub.length,2), round(float(offset),2)), sub


def routes(group, line):
    for road,p in group:
        match = extent(road,line)
        if match:
            yield match[0], [p], match[1]
    if len(group)<2:
        return
    # Only exact shared endpoints within the same layer. Never bridge a break, branch or crossing.
    merged = sh.line_merge(sh.MultiLineString([g for g,p in group]))
    for part in sh.get_parts(merged):
        match = extent(part,line)
        if not match:
            continue
        info,sub = match
        records = [p for g,p in group if part.covers(g) and g.intersection(sub.buffer(.001)).length>.1]
        if len(records)>=2 and abs(sum(g.intersection(sub.buffer(.001)).length for g,p in group if part.covers(g))-sub.length)<.1:
            yield info,records,sub
# References remain specific to their source. Never publish personal ownership information.
def reference(name, p):
    if name == 'edges':
        return f"edges/{p['countyFips']}/{p['TLID']}"
    if name in ('river','water','stream'):
        return name+'/'+str(p['PERMANENT_IDENTIFIER'])+'/'+str(p['OBJECTID'])
    if name in ('local','four','connect','closedroad','rail'):
        return name+'/'+p['permanent_identifier']
    if name in ('idown','flathead','missoula'):
        return name+'/'+str(p.get('OBJECTID') or p['objectid'])
    return name+'/'+str(p.get('GlobalID') or p['globalid'])


def management(samples, state):
    assert len(samples)==3
    values = ['/'.join(sorted({code for oid,code in sample})) or 'NO_MATCH' for sample in samples]
    result = {'landSamples':'|'.join(values)}
    private = 'PRIVATE' if state=='ID' else 'PVT'
    if all(v==private for v in values):
        result['allPrivateSamples'] = True
    if 'NO_MATCH' in values:
        result['incompleteSamples'] = True
    return result


def continuous_owner(records):
    rows = sorted(records,key=lambda a:a['FromMeasure'])
    return (len({p['RouteID'] for p in rows})==1 and all(p['Ownership']==64 for p in rows)
            and all(abs(a['ToMeasure']-b['FromMeasure'])<=1e-7 for a,b in zip(rows,rows[1:])))


def source_note(name, records):
    p = records[0]
    if name == 'idown':
        return 'Idaho Transportation Department · '+', '.join(sorted({v['RouteID'] for v in records}))
    if name == 'idpr':
        return 'Idaho recreation map · '+(p.get('NAME') or p.get('ID') or 'unnamed route')
    if name == 'blm':
        return 'Idaho BLM inventory · '+(p['ROUTE_PLAN_ID'] or 'unassigned route number')
    if name == 'dnrc':
        return 'Montana DNRC · '+(p['RoadName'] or '').strip()
    if name in ('usfs','closed'):
        return 'Forest Service · '+p['id']+' '+(p['name'] or '')
    if name == 'edges':
        return '2025 Census road map'+(' · '+p['FULLNAME'] if p.get('FULLNAME') else '')
    if name in ('local','four'):
        return 'USGS '+('four-wheel-drive' if name=='four' else 'local')+' road layer'
    return {'helena':'Lewis and Clark County', 'mdt':'Montana DOT'}.get(name,name)


def caution(name, props):
    if name=='closed':
        return 'The Forest Service lists this road in its closed-road inventory. Check current orders.'
    if name=='dnrc':
        if any('CONVERTED' in (p['Status'] or '') for p in props) and any((p['Jurisdict'] or '').startswith('P - ') for p in props):
            return 'Montana DNRC lists a converted section and private jurisdiction nearby. Confirm current use and permission.'
        if any((p['Jurisdict'] or '').startswith('P - ') for p in props):
            return 'Montana DNRC lists private jurisdiction on a section here. Check permission and any public right of way.'
        if any(p['Status']=='Closed to Motorized Use' for p in props):
            return 'Montana DNRC lists a motorized closure on part of this route.'
    if name=='idpr':
        if any(p['SYMBOL']==6 for p in props):
            return 'Idaho marks seasonal high-clearance travel. Verify dates and vehicle limits.'
        if any(p['SYMBOL']==5 for p in props):
            return 'Idaho marks high-clearance travel. Check vehicle limits.'
    if name=='blm':
        if any(p['PLAN_OHV_ROUTE_DSGNTN']=='CLOSED' for p in props):
            return 'The BLM inventory flags an off-highway vehicle closure. Verify the managing agency.'
        if any(p['PLAN_ROUTE_DSGNTN_AUTH']=='NON-BLM' for p in props):
            return 'The BLM inventory lists sections outside BLM designation authority.'
    if name=='edges' and any(p['MTFCC']=='S1740' for p in props):
        return 'A Census section carries a private service road code. Verify locally.'


def end_pair(group,line):
    """One mapped section per end, approaching from outside, with no other road within 10 m."""
    records = []
    for pt in map(sh.Point,line.coords):
        close = [(g,p) for g,p in group if pt.distance(g)<=10]
        if len(close)!=1:
            return
        g,p = close[0]
        if g.is_closed or g.length<20 or pt.distance(g.boundary)>5:
            return
        previous = g.interpolate(15 if pt.distance(sh.Point(g.coords[0]))<=5 else -15)
        if previous.distance(line)<10:
            return
        records.append(p)
    if records[0]!=records[1]:
        return records


def end_review(groups,line):
    # Different sources can reuse the same centerlines. Never count them as independent votes.
    for name,title in [('edges','2025 Census'),('local','USGS local roads'),('idown','Idaho Transportation Department'),
                       ('idpr','Idaho recreation map'),('blm','Idaho BLM'),('dnrc','Montana DNRC'),
                       ('mdt','Montana DOT'),('flathead','Flathead County'),('mvum','Forest Service vehicle map'),
                       ('usfs','Forest Service inventory')]:
        records = end_pair([(g,p) for g,p in groups.get(name,[]) if is_road(name,p)],line)
        if not records:
            continue
        labels = []
        for r in records:
            labels.append(next((str(r[k]).strip() for k in ('FULLNAME','FullRdName','RouteID','ROUTE_PLAN_ID',
                               'ROUTE_NAME','RoadName','NAME','name','id') if r.get(k) and str(r[k]).strip()),''))
        if all(labels) and labels[0]!=labels[1]:
            title += ' · '+' / '.join(labels)
        return {'endPair':title,'checkRefs':'|'.join(reference(name,r) for r in records)}
    return {}


def road_review(groups, line):
    candidates = []
    interior = substring(line,.25,.75,normalized=True)
    middle = False
    for name in ROAD_LAYERS:
        group = [(geom,p) for geom,p in groups.get(name,[]) if is_road(name,p)]
        if any(g.distance(interior)<=10 for g,p in group):
            middle = True
        for info,records,sub in routes(group,line):
            candidates.append((name,info,records,sub))
    if not candidates:
        result = {'roadReview':'partial' if middle else 'break', **end_review(groups,line)}
        # A road meeting a UTV trail does not establish a connection for cars.
        for info,props,_ in routes(groups.get('idpr',[]),line):
            if info[0]!='nearby bend' and {p['SYMBOL'] for p in props}=={5,18}:
                result['checkCaution'] = 'Idaho maps a high-clearance section adjoining a UTV trail. Check the vehicle rules and width limits on each section.'
                refs = [reference('idpr',p) for p in props]
                result['checkRefs'] = '|'.join(dict.fromkeys(([result['checkRefs']] if result.get('checkRefs') else [])+refs))
                break
        return result, []
    candidates.sort(key=lambda c:(c[1][0]=='nearby bend',ROAD_LAYERS.index(c[0]),c[1][1],c[1][2]))
    name,info,records,sub = candidates[0]
    exact = info[0]!='nearby bend'
    result = dict(roadReview='match' if exact else 'possible',checkSource=source_note(name,records),
                  checkPieces=len(records),checkLength=info[2],checkError=info[1])
    if exact:
        result['checkShape'] = info[0]
    if exact and name=='idown' and continuous_owner(records):
        result['checkOwner'] = 'Idaho lists the U.S. Forest Service as owner on all matching sections of '+records[0]['RouteID']+'.'
    if any(layer=='dnrc' and any((p['Jurisdict'] or '').startswith('P - ') for p in props)
           for layer,_,props,_ in candidates):
        result['checkPrivate'] = True
    alerts = list(dict.fromkeys(note for layer,_,props,_ in candidates if (note:=caution(layer,props))))
    if alerts:
        result['checkCaution'] = ' '.join(alerts)
    refs = [reference(layer,p) for layer,_,props,_ in candidates for p in props]
    result['checkRefs'] = '|'.join(dict.fromkeys(refs))
    return result,candidates


def crossings(groups,line):
    # The comparison axis can cross a stream or railway even if the traveled route does not.
    interior = substring(line,.10,.90,normalized=True)
    notes,refs = [],[]
    for name in ('river','water','stream','rail','edges'):
        for geom,p in groups.get(name,[]):
            if not geom.intersects(interior):
                continue
            if name=='edges':
                if p['MTFCC'] not in ('H3010','H3020','R1011'):
                    continue
                kind = {'H3010':'Stream','H3020':'Canal or ditch','R1011':'Rail line'}[p['MTFCC']]
                label = p['FULLNAME']
            elif name=='rail':
                kind,label = 'Rail line',None
            else:
                kind = {460:'Stream',336:'Canal or ditch',390:'Lake or pond',436:'Reservoir'}.get(p['FTYPE'])
                if not kind:
                    continue
                label = p.get('GNIS_NAME')
            notes.append(kind+(' · '+label if label else ''))
            refs.append(reference(name,p))
    if not notes:
        return {}
    unique = sorted(set(notes))
    return dict(checkCrossing=' / '.join(t for t in unique if not any(u.startswith(t+' · ') for u in unique)),
                crossingRefs='|'.join(dict.fromkeys(refs)))


FIELDS = ('reviewKey','roadReview','streamMissing','endPair','landSamples','allPrivateSamples','incompleteSamples','checkShape','checkSource',
          'checkLength','checkPieces','checkError','checkCaution','checkOwner','checkPrivate','checkRefs','checkCrossing','crossingRefs')


def build():
    data = layers()
    unavailable = set(json.loads((CACHE/'missing.json').read_bytes()))
    changes = {}
    audit = []
    for key,row,line,f in gaps():
        state = row['state']
        groups = dict(nearby(data,state,line))
        result,candidates = road_review(groups,line)
        samples = json.loads((LAND/(key+'.json')).read_bytes())
        result.update(management(samples,state))
        result['reviewKey'] = key
        result.update(crossings(groups,line))
        if key in unavailable:
            result['streamMissing'] = True
        coords = f['geometry']['coordinates']
        assert metric([sh.Point(coords)])[0].distance(line.centroid)<.2
        changes[tuple(coords)] = result
        audit.append([state,row['county'],*coords,row['lon1'],row['lat1'],row['lon2'],row['lat2'],
                      *(result.get(k,'') for k in FIELDS),json.dumps(samples),
                      json.dumps([[name,info,[reference(name,p) for p in props]]
                                  for name,info,props,sub in candidates])])
    for state in ('id','mt'):
        path = Path('public/road-facilities')/(state+'-gaps.geojson')
        collection = json.loads(path.read_bytes())
        counts = Counter()
        for marker in collection['features']:
            p = marker['properties']
            for k in FIELDS:
                p.pop(k,None)
            update = changes.pop(tuple(marker['geometry']['coordinates']),None)
            if update:
                p.update(update)
                counts.update([p['roadReview']])
                counts.update(k for k in ('checkOwner','checkCaution','checkCrossing','allPrivateSamples') if p.get(k))
        print(state,counts)
        path.write_text(json.dumps(collection,separators=(',',':'))+'\n',encoding='utf8',newline='\n')
    assert not changes
    with open('docs/id-mt-gap-context.csv','w',encoding='utf8',newline='') as dest:
        writer = csv.writer(dest,lineterminator='\n')
        writer.writerow(['state','county','longitude','latitude','lon1','lat1','lon2','lat2',*FIELDS,
                         'land_records','route_checks'])
        writer.writerows(audit)


if __name__=='__main__':
    build()
