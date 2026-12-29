"""Manual Idaho and Montana supplements. See docs/road-access-confidence.md."""
import csv
import gzip
import hashlib
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

from fetch_state_road_sources import ITD
from local_road_sources import fetch
from merge_access_inventory import rows
from merge_local_roads import keys
from north_road_review import HELD, RIGHTS, significant
from reconcile_bannock import CASES
from reconcile_county_roads import corridor, read_tile
from road_evidence import ROOT, index_lines, mapping, metric, records, shape, sh

ACHD='https://gis.achdidaho.org/server/rest/services/ArcGIS_Hub/'
ACTIVE="ToDate IS NULL AND LocError='NO ERROR' AND "
SPECS={
    'itd_extra':(ITD+'/HPMS/MapServer/12',ACTIVE+'Ownership in (25,26)','Ownership,RouteID,LocError,RouteSystemCode'),
    'itd_fc':(ITD+'/Planning/MapServer/0',ACTIVE+'FunctionalClass IN (3,4,5,6)','FunctionalClass,RouteID,LocError'),
    'itd_facility':(ITD+'/HPMS/MapServer/5',ACTIVE+'FacilityType=2','RouteID,FacilityType,LocError'),
    'achd_open':(ACHD+'Official_ROW/MapServer/1',"ROW_TYPE='ACHD' AND OPEN_HWY='YES'",'ROW_TYPE,OPEN_HWY,AcceptforMaint'),
    'achd_pave':(ACHD+'Pavement_Management/MapServer/1','1=1','PM_ID,MaintenanceArea,NPDES_PermitArea,Curb_Presence'),
    'mt_observation':('https://gis.mtmdt.us/server/rest/services/MDTGIS/Fuel_Tax/MapServer/0','1=1',
                      'COUNTY,STATUS,REJ_REASON,REJ_REASON_2,REJ_DIRECTION,REJ_YEAR')
}
SOURCES={'itd_extra':SPECS['itd_extra'][0],'achd_pave':SPECS['achd_pave'][0]}


def inventory(key):
    for f in rows(key):
        p=f['properties']
        if not f.get('geometry'):
            continue
        assert p['kind']==key
        if key.startswith('itd_'):
            assert p['LocError']=='NO ERROR'
        yield shape(f['geometry']),p


def by_route(key,names):
    groups=defaultdict(list)
    for g,p in inventory(key):
        if p['RouteID'] in names:
            groups[p['RouteID']].append((metric([g])[0],p))
    return groups


def covering(line,group):
    return next((p for ref,p in group if ref.buffer(3).covers(line)),None)


def highway_sections(candidates):
    names={p['RouteID'] for g,p in candidates}
    classes=by_route('itd_fc',names)
    facilities=by_route('itd_facility',names.intersection(classes))
    for g,p in candidates:
        route=p['RouteID']
        if route not in facilities:
            continue
        line=metric([g])[0]
        fc=covering(line,classes[route])
        facility=covering(line,facilities[route])
        if fc and facility and fc['FunctionalClass'] in (3,4,5,6) and facility['FacilityType']==2:
            yield g,dict(p,FunctionalClass=fc['FunctionalClass'],FacilityType=2,
                         classId=fc['source_id'],facilityId=facility['source_id'],accessClass=0)


def district_sections(platted):
    # Polygon boundaries alone do not establish a road. Require the maintained
    # centerline inside open highway right of way and an independent county line.
    areas=[]
    for g,p in inventory('achd_open'):
        assert p['ROW_TYPE']=='ACHD' and p['OPEN_HWY']=='YES'
        areas.append(g)
    tree=sh.STRtree(sh.make_valid(metric(areas)))
    county=sh.STRtree(metric([g for g,p in platted]))
    for g,p in inventory('achd_pave'):
        if not p.get('PM_ID') or not p.get('MaintenanceArea'):
            continue
        line=metric([g])[0]
        near=county.query(line,predicate='dwithin',distance=5)
        if not len(near):
            continue
        streets=county.geometries[near]
        if not sh.union_all(sh.buffer(streets,5)).covers(line):
            continue
        ids=tree.query(line,predicate='intersects')
        if not len(ids) or not sh.union_all(tree.geometries[ids]).covers(line):
            continue
        index=near[sh.length(sh.intersection(streets,line.buffer(5))).argmax()]
        yield g,dict(kind='achd_pave',source_id=p['source_id'],name=platted[index][1].get('StrtConcat'),
                     districtId=p['PM_ID'],accessClass=0)


def review():
    public,blocked,rights,platted=[],[],[],[]
    used=set()
    for geo,p in records('ID'):
        k=p['kind']
        if k in SOURCES:
            continue
        if k=='itd_hpms':
            used.add(p['source_id'])
        if k=='ada_local' and p.get('Private')=='N' and p.get('Unplatted')=='N':
            platted.append((shape(geo),p))
        if p['accessClass']==0:
            public.append(shape(geo))
        if p['accessClass']==2 or k in HELD or p.get('ownershipConflict') or k in ('ada_private','bannock_private'):
            blocked.append(shape(geo))
        if k in RIGHTS or k=='id_timber_road':
            rights.append(shape(geo))
    with open('docs/id-unbuilt.csv') as f:
        excluded=set(CASES)|{r['route'] for r in csv.DictReader(f)}
    candidates=[]
    for g,p in inventory('itd_extra'):
        if p['Ownership']==26:
            blocked.append(g)
        elif (p['Ownership']==25 and p['RouteID'] not in excluded and
              p['source_id'] not in used and p['RouteSystemCode']=='OH'):
            candidates.append((g,p))
    print('Review',len(candidates),len(platted),flush=True)
    veto=index_lines(metric(blocked))
    access=sh.STRtree(metric(rights))
    additions=[]
    for group in (highway_sections(candidates),district_sections(platted)):
        items=list(group)
        if not items:
            continue
        lines=metric([g for g,p in items])
        extra=sh.length(lines)-corridor(lines,index_lines(metric(public)))
        overlap=significant(lines,veto)
        for i,(g,p) in enumerate(items):
            if extra[i]<10 or overlap[i] or len(access.query(lines[i],predicate='dwithin',distance=10)):
                continue
            raw=sh.set_precision(g,.000001)
            assert not raw.is_empty and raw.geom_type in ('LineString','MultiLineString')
            additions.append(dict(type='Feature',properties=p,geometry=mapping(raw)))
            public.append(raw)
        print('Checked',len(items),'kept so far',len(additions),flush=True)
    return additions


def publish(apply):
    folder=ROOT/'id'
    index=folder/'index.json'
    meta=json.loads(index.read_bytes())
    plan=Path('out/connect-id-plan.json')
    if not apply:
        additions=review()
        Path('out/connect-id-preview.json.gz').write_bytes(gzip.compress(json.dumps(additions).encode()))
    else:
        additions=json.loads(gzip.decompress(Path('out/connect-id-preview.json.gz').read_bytes()))
    counts=Counter(f['properties']['kind'] for f in additions)
    assert set(counts)==set(SOURCES)
    digest=hashlib.sha256(json.dumps(additions,sort_keys=True).encode()).hexdigest()
    original=hashlib.sha256(index.read_bytes())
    tiles=defaultdict(list)
    for f in additions:
        for key in keys(shape(f['geometry']),meta['tileScale']):
            tiles[key].append(f)
    for key in sorted(meta['tiles']):
        original.update((folder/(key+'.json.gz')).read_bytes())
    report=dict(original=original.hexdigest(),counts=counts,sha256=digest)
    print(report,flush=True)
    if not apply:
        plan.write_text(json.dumps(report))
        return
    if report!=json.loads(plan.read_bytes()):
        raise ValueError('Changed tiles or preview. Rerun the review.')
    for key in sorted(set(tiles)|set(meta['tiles'])):
        path=folder/(key+'.json.gz')
        before=read_tile(folder,key) if path.exists() else []
        after=[f for f in before if f['properties']['kind'] not in SOURCES]+tiles[key]
        if before!=after:
            path.write_bytes(gzip.compress(json.dumps(after,separators=(',',':')).encode(),mtime=0))
    meta['tiles']=sorted(set(meta['tiles'])|set(tiles))
    meta['counts'].update(counts)
    meta['sources'].update(SOURCES)
    index.write_text(json.dumps(meta,separators=(',',':'))+'\n')


if __name__=='__main__':
    if '--fetch' in sys.argv:
        for k,spec in SPECS.items():
            fetch(k,spec)
    if 'ID' in sys.argv:
        publish('--apply' in sys.argv)
