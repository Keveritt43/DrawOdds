"""Manual A620 road review. Preview by default. --apply requires the identical reviewed plan."""
from collections import Counter, defaultdict
import csv
import gzip
import hashlib
import json
from pathlib import Path
import sys

from audit_road_miles import MILE
from audit_road_connectivity import INVERSE
from merge_local_roads import keys
from road_evidence import metric, index_lines, nearby, sh, shape, mapping, ROOT

CACHE = Path('out/mt40')
TILES = ROOT/'mt'
MDT = 'https://gis.mtmdt.us/server/rest/services/MDTGIS/'
HPMS = 'https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/HPMS_National_2024_FullJoin_FHWA/FeatureServer/0'
FWS = 'https://services.arcgis.com/QVENGdaPbd4LUkLV/arcgis/rest/services/FWS_HQ_Roads_Public/FeatureServer/59'
SOURCES = {'mt_county_hpms': HPMS, 'mt_blm_hpms': HPMS, 'mt_bor_hpms': HPMS, 'mt_refuge': FWS}
OWNERS = {2:'mt_county_hpms', 4:'mt_county_hpms', 68:'mt_blm_hpms', 69:'mt_bor_hpms'}
LINKS = dict(roads=HPMS, fws=FWS, state=MDT+'MT_Statewide_Routes/MapServer/0',
             travel=MDT+'Fuel_Tax/MapServer/3', rejects=MDT+'Fuel_Tax/MapServer/0', veto=MDT+'Fuel_Tax/MapServer/2')


def district():
    units = json.loads(Path('data/mt/units.json').read_bytes())['units']
    row, = [u for u in units if u.get('species')=='antelope' and u['name']=='620']
    return shape(row['geometry'])


def source(name):
    data = json.loads(gzip.decompress((CACHE/(name+'.geojson.gz')).read_bytes()))
    ids = json.loads((CACHE/(name+'ids.json')).read_bytes())['objectIds']
    if data['url']!=LINKS[name] or sorted(f['properties']['OBJECTID'] for f in data['features'])!=sorted(ids):
        raise ValueError('Incomplete source '+name)
    for f in data['features']:
        if f['geometry']:
            yield shape(f['geometry']), f['properties']


def mdt_road(p):
    return (p.get('ROUTE_ID') and p['SYSTEM'] in ('Off System','Urban') and p['ROUTE_CATG']=='Road'
            and p['THRU_LANES'] and p['THRU_LANES']>0 and not p.get('SEASONAL'))


def supports(line, group):
    refs = [(g,i) for g,i in group if g.distance(line)<=10]
    # MDT attribute splits can differ by millimeters. Require a continuous route
    # to within 5 cm at the endpoints and retain the original HPMS geometry.
    while refs:
        group = [refs.pop()]
        for part,_ in group:
            ends = sh.boundary(part)
            for other in refs[:]:
                if ends.distance(sh.boundary(other[0])) <= .05:
                    refs.remove(other)
                    group.append(other)
        if sh.union_all([g.buffer(10) for g,_ in group]).covers(line):
            return ','.join(str(i) for _,i in sorted(group,key=lambda pair:pair[1]))
    return ''


def eligible(p):
    return (p['DATA_YEAR']==2024 and p['STATE_ID']==30 and p['OWNERSHIP'] in OWNERS
            and p['F_SYSTEM'] in (6,7) and p['FACILITY_TYPE']==2 and p['IS_RESTRICTED'] is None
            and p['THROUGH_LANES'] is None and bool(p['ROUTE_ID']))


def guide_match(g, trees):
    # One point on this overview map spans about 71 m. Never use the guide to draw a road.
    pts = sh.points(sh.get_coordinates(sh.segmentize(g,25)))
    hits = {k:nearby(t,pts,60) for k,t in trees.items()}
    for k in ('seasonal','private'):
        if hits[k].mean()>=.05 or hits[k].sum()>=25:
            return k
    return 'mapped' if hits['road'].mean()>=.98 else 'uncertain'


def refuge(g,p,trees):
    if (p['USER_ACCESS']!='Public' or p['TYPEROUTE']!='Road' or p['ROUTE_STATUS']!='Existing'
            or p['STATE1']!='MT' or p['PUBLICDISPLAY']!='Yes' or p['SEASONAL'] not in ('Unknown','No')):
        return 'not eligible'
    if p['ORGNAME']=='Bowdoin National Wildlife Refuge':
        return 'verified' if p['NAT_RTE_ID']=='FWS-61580-011AZ' else 'off tour'
    if p['ORGNAME'] not in ('Charles M. Russell National Wildlife Refuge','UL Bend National Wildlife Refuge'):
        return 'outside guide'
    if p['ROUTE_NAME'].startswith('Route 101 '):
        return 'bridge'
    if p.get('REMARKS') and 'impassable' in p['REMARKS']:
        return 'impassable'
    match = guide_match(g,trees)
    return 'verified' if match=='mapped' else match


def existing(area):
    seen=set()
    for tile in sorted(keys(area,4)):
        for f in json.loads(gzip.decompress((TILES/(tile+'.json.gz')).read_bytes())):
            p=f['properties']
            key=p['kind'],p['source_id']
            if key in seen or key[0] in SOURCES:
                continue
            seen.add(key)
            yield shape(f['geometry']),p


def blockers(area):
    lines = [g for g,p in source('veto')]
    areas = []
    for g,p in existing(area):
        k=p['kind']
        if k=='bma_closed' or (k=='bma_restricted' and p.get('CLASS') not in
                               ('No Shooting Area','Weapon Restriction Area')):
            areas.append(g)
        elif (p['accessClass']==2 or p.get('ownershipConflict') or k in ('blm_limited_road','fs_admin')
              or (k=='bma_route' and p.get('CLASS') in ('Closed Road','Game Retrieval Road'))):
            lines.append(g)
    pts=[g for g,p in source('rejects') if p['STATUS']=='Reject']
    return sh.STRtree(metric(pts)), sh.STRtree(metric(areas)), sh.STRtree(metric(lines))


def conflict(g,checks):
    pts,areas,lines=checks
    if len(pts.query(g,predicate='dwithin',distance=25)):
        return 'MDT rejection'
    for i in lines.query(g,predicate='dwithin',distance=10):
        if g.intersection(lines.geometries[i].buffer(10)).length>=min(30,g.length*.5):
            return 'conflicting line'
    return ''


def review():
    area=district()
    checks=blockers(area)
    refs=defaultdict(list)
    for name in ('state','travel'):
        for g,p in source(name):
            if mdt_road(p):
                refs[name,p['ROUTE_ID']].append((metric([g])[0],p['OBJECTID']))
    guide=json.loads((CACHE/'guide.json').read_bytes())
    trees={k:index_lines([shape(g) for typ,g in guide if typ==k or (k=='road' and typ in ('tour','gravel','dirt'))])
           for k in ('road','seasonal','private')}
    if any(not len(t) for t in trees.values()):
        raise ValueError('Incomplete guide')
    for name in ('roads','fws'):
        for raw,p in source(name):
            if not raw.intersects(area):
                continue
            pieces=[x for x in sh.get_parts(raw.intersection(area)) if x.geom_type=='LineString' and x.length>0]
            if not pieces:
                continue
            line=sh.set_precision(sh.multilinestrings(pieces),.000001)
            g=metric([line])[0]
            if g.length<1:
                continue
            props=dict(source_id=str(p['OBJECTID']))
            if name=='roads':
                if not eligible(p):
                    continue
                route=p['ROUTE_ID']
                props.update(kind=OWNERS[p['OWNERSHIP']],agency=p['OWNERSHIP'],name=p['RouteName'] or route,
                             ROUTE_ID=route,facility=p['FACILITY_TYPE'])
                props['mdtIds']=supports(g,refs['state',route])
                props['travelIds']=supports(g,refs['travel',route])
                reason='verified' if props['mdtIds'] and props['travelIds'] else 'incomplete MDT match'
                if reason=='verified' and guide_match(g,trees) in ('seasonal','private'):
                    reason='refuge caution'
            else:
                props.update(kind='mt_refuge',ROUTE_ID=p['NAT_RTE_ID'],name=p['ROUTE_NAME'],
                             refuge=p['ORGNAME'],surface=p['SURF_TYPE'])
                if p.get('REMARKS'):
                    props['survey']=p['REMARKS']
                reason=refuge(g,p,trees)
            if reason=='verified':
                reason=conflict(g,checks) or reason
            miles=g.length/MILE
            if reason=='verified':
                # Retain the supported parts on either side of a no-entry polygon.
                areas=checks[1]
                ids=areas.query(g,predicate='dwithin',distance=10)
                if len(ids):
                    outside=g.difference(sh.union_all([areas.geometries[i].buffer(10) for i in ids]))
                    parts=[v for v in sh.get_parts(outside) if v.length>=25]
                    if parts:
                        g=sh.multilinestrings(parts)
                        line=sh.set_precision(sh.transform(g,INVERSE.transform,interleaved=False),.000001)
                        props['clipped']=True
                    else:
                        reason='FWP restriction'
            props['accessClass']=0 if reason=='verified' else 1
            yield line,props,reason,miles,g.length/MILE if reason=='verified' else 0


def publish(apply):
    results=list(review())
    audit=CACHE/'sections.csv'
    added=defaultdict(list)
    count=Counter()
    miles=Counter()
    with audit.open('w',encoding='utf8',newline='') as f:
        out=csv.writer(f,lineterminator='\n')
        out.writerow('source id route name owner mdtIds travelIds districtMiles verifiedMiles decision'.split())
        for line,p,why,length,retained in results:
            miles[p['kind'],why]+=retained if why=='verified' else length
            if why=='verified':miles['FWP withheld','portion']+=length-retained
            out.writerow([p.get(k) for k in ('kind','source_id','ROUTE_ID','name','agency','mdtIds','travelIds')]+[round(length,4),round(retained,4),why])
            if why!='verified':
                if p['kind']!='mt_refuge' or why not in ('seasonal','bridge','impassable'):
                    continue
                p['caution']=why
            count[p['kind']]+=1
            for key in keys(line,4):
                added[key].append(dict(type='Feature',properties=p,geometry=mapping(line)))
    plan=CACHE/'plan.json'
    print({str(k):round(v,2) for k,v in miles.items()})
    digest=dict(counts=count,sha256=hashlib.sha256(audit.read_bytes()+json.dumps(added,sort_keys=True).encode()).hexdigest())
    print(digest)
    if not apply:
        plan.write_text(json.dumps(digest))
        return
    if json.loads(plan.read_bytes())!=digest:
        raise ValueError('Repeat the dry run and check the changed decisions')
    manifest=TILES/'index.json'
    meta=json.loads(manifest.read_bytes())
    assert set(added)<=set(meta['tiles']) and meta['tileScale']==4
    for key in keys(district(),4):
        tile=TILES/(key+'.json.gz')
        current=json.loads(gzip.decompress(tile.read_bytes()))
        after=[r for r in current if r['properties']['kind'] not in SOURCES]+added[key]
        if current!=after:
            tile.write_bytes(gzip.compress(json.dumps(after,separators=(',',':')).encode(),compresslevel=6,mtime=0))
    # A phone can fit the full district below the regional tile zoom threshold.
    overview={(r['properties']['kind'],r['properties']['source_id']):r for rows in added.values() for r in rows}
    assert len(overview)==sum(count.values())
    packed=json.dumps(list(overview.values()),separators=(',',':')).encode()
    Path('public/montana-access/a620-review.json.gz').write_bytes(gzip.compress(packed,mtime=0))
    meta['sources'].update(SOURCES)
    meta['counts'].update(count)
    manifest.write_text(json.dumps(meta,separators=(',',':'))+'\n')
    Path('docs/mt-a620-road-review.csv').write_bytes(audit.read_bytes())


if __name__=='__main__':
    publish('--apply' in sys.argv)
