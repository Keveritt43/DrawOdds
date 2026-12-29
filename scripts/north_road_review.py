"""Final ID and MT review. Use after the county, ownership and restriction corrections."""
import csv
import gzip
import hashlib
import json
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

import shapefile
from pyproj import Transformer
from merge_access_inventory import rows
from audit_road_miles import boundaries
from fetch_hpms_west import URL, CACHE, BATCH
from local_road_sources import fetch
from merge_hpms_west import candidate, KINDS
from merge_local_roads import keys
from reconcile_county_roads import read_tile, corridor
from road_evidence import ROOT, metric, index_lines, sh, shape, mapping, np, records

BOUNDARY = 'https://server.boundarycountyid.org/arcgis/rest/services/Pub_Roads_Addressing/FeatureServer/4'
LIBRARY = 'https://msl.mt.gov/geoinfo/msdi/transportation/'
PRIVATE = {'ID':'boundary_private','MT':'msdi_private'}
HELD = {'fs_admin','fs_road','fs_trail','dnrc_closure','id_timber_road','blm_public_road','blm_limited_road'}
RIGHTS = {'easement_line','easement_area','fs_access','id_legacy','id_timber_area','mt_trust'}


def framework():
    # The online layer omits private road classes. Use the full published shapefile.
    with zipfile.ZipFile('out/mt-roads.zip') as z:
        projection=Transformer.from_crs(z.read('RoadCenterLine.prj').decode(),4326,always_xy=True)
        for ext in ('shp','shx','dbf'):
            z.extract('RoadCenterLine.'+ext,'out/mt-ref')
    with shapefile.Reader('out/mt-ref/RoadCenterLine.shp',encoding='latin1') as reader:
        for r in reader.iterRecords(fields=['Ownership','Access','RoadClass','St_Name','St_PosTyp','Expire','GlobalID']):
            if r.Expire or not (r.Access or r.Ownership=='Private' or r.RoadClass=='Private'):
                continue
            g=reader.shape(r.oid)
            if not g.points:
                continue
            line=sh.transform(shape(g.__geo_interface__),projection.transform,interleaved=False)
            yield line,r


def private_candidates(st,veto,stats):
    if st=='ID':
        county=next(g for level,n,g in boundaries(st) if level=='county' and n=='Boundary')
        for f in rows('boundary_4'):
            p=f['properties']
            assert p['status']=='PRIVATE'
            if not f.get('geometry') or not county.covers(shape(f['geometry'])):
                stats['outside']+=1
                continue
            yield shape(f['geometry']),p['source_id'],p['rd_combo'],''
    else:
        for line,r in framework():
            veto.append(line)
            if r.RoadClass!='Private':
                continue
            if r.Ownership not in ('','Private'):
                stats['different_owner']+=1
                continue
            yield line,r.GlobalID,' '.join(filter(None,[r.St_Name,r.St_PosTyp])),r.Access


def significant(lines,index):
    length=sh.length(lines)
    return corridor(lines,index)>=np.minimum(20,length*.5)


def route_matches(line,refs):
    # Require coverage of the whole actual centerline, rather than nearby endpoints.
    return any(ref.buffer(10).covers(line) for ref in refs)


def continuous_match(line,refs):
    # MDT splits its route at attribute changes. Merge only exact, unbranched
    # endpoint joins within a single route ID, with no snapping or new geometry.
    parts=sh.get_parts(refs)
    if len(parts)<2:
        return False
    merged=sh.get_parts(sh.line_merge(sh.multilinestrings(parts)))
    return route_matches(line,merged)


def itd_match(line,p,layers):
    if not layers or p['FACILITY_TYPE']!=2 or p['F_SYSTEM'] not in (3,4,5):
        return False
    # Code 25 means other local agency. Require two independent active ITD
    # attributes for the same route in addition to its federal inventory entry.
    for layer,allowed in zip(layers,[(p['OWNERSHIP'],25),(p['F_SYSTEM'],),(2,)],strict=True):
        refs=[shape(g) for code,oid,g in layer.get(p['ROUTE_ID'],[]) if code in allowed]
        if not refs or not route_matches(line,metric(refs)):
            return False
    return True


def review(st):
    own=PRIVATE[st]
    stats=Counter()
    public,existing_private,limited,rights=[],[],[],[]
    county_codes=[]
    unmatched=[]
    supporting=defaultdict(list)
    for geo,p in records(st):
        k=p['kind']
        if k in (*KINDS,own,'itd_extra','achd_pave'):
            continue
        if k=='usgs_county':
            county_codes.append(shape(geo))
        if k=='usgs_private':
            limited.append(shape(geo))
            continue
        if k in RIGHTS or k in ('id_timber_road','bma_restricted','bma_closed'):
            rights.append(shape(geo))
        if p['accessClass']==0:
            public.append(shape(geo))
        elif p['accessClass']==2:
            existing_private.append(shape(geo))
        if k in HELD or p.get('ownershipConflict') or k in ('ada_private','bannock_private'):
            limited.append(shape(geo))
        if k in ('mt_local','mdt_0','mdt_1','mdt_2'):
            route=p.get('ROUTE_ID')
            if route and (k=='mt_local' or p['accessClass']==0):
                supporting[route].append(shape(geo))
    private=list(private_candidates(st,limited,stats))
    raw=metric([g for g,*_ in private])
    assert len(set(key for _,key,_,_ in private))==len(private)
    blue=index_lines(metric(public))
    red=index_lines(metric(existing_private))
    duplicate=significant(raw,red)
    conflict=significant(raw,blue) | significant(raw,index_lines(metric(county_codes)))
    access=sh.STRtree(metric(rights))
    new=[]
    for i,(g,key,name,restriction) in enumerate(private):
        if raw[i].length<1 or conflict[i] or duplicate[i]:
            stats['short_public_or_duplicate']+=1
            continue
        if len(access.query(raw[i],predicate='dwithin',distance=10)):
            stats['near_agreement']+=1
            continue
        props=dict(kind=own,source_id=key,name=name,accessClass=2)
        if restriction:
            props['Access']=restriction
        new.append((g,props))
    stats[own]=len(new)
    limited.extend(g for g,*_ in private)
    limit=index_lines(metric(limited+existing_private))
    src=CACHE/st
    assert (src/'ready').exists()
    idx=json.loads((src/'index.json').read_bytes())
    assert idx['url']==URL
    ids=idx['ids']
    if st=='MT':
        observations=sh.STRtree(metric([shape(f['geometry']) for f in rows('mt_observation')
            if f.get('geometry') and f['properties']['STATUS']=='Reject']))
    current=Path('out/north-itd.json')
    layers=json.loads(current.read_bytes()) if st=='ID' and current.exists() else None
    if st=='ID' and '--apply' in sys.argv and not layers:
        raise ValueError('Check the current ITD inventory with north_itd.py first')
    excluded={r['route'] for r in csv.DictReader(open('docs/id-unbuilt.csv'))} | {'03936AOH000','03918AOH000','03863AOH000'}
    for start in range(0,len(ids),BATCH):
        batch=json.loads(gzip.decompress((src/f'{start:07}.json.gz').read_bytes()))
        assert sorted(f['properties']['OBJECTID'] for f in batch)==ids[start:start+BATCH]
        for f in batch:
            assert candidate(f['properties'],st)
        selected=[(shape(f['geometry']),f['properties']) for f in batch if f.get('geometry')]
        if not selected:
            continue
        lines=metric([g for g,p in selected])
        size=sh.length(lines)
        already=corridor(lines,blue)
        blocked=significant(lines,limit)
        for i,(g,p) in enumerate(selected):
            route=p['ROUTE_ID']
            if size[i]<10 or size[i]-already[i]<10:
                stats['already_or_short']+=1
                continue
            if blocked[i] or (st=='ID' and route in excluded) or len(access.query(lines[i],predicate='dwithin',distance=10)):
                stats['conflict_or_rights']+=1
                continue
            match=itd_match(lines[i],p,layers) if st=='ID' else (
                route and route in supporting and route_matches(lines[i],metric(supporting[route])))
            if st=='MT' and not match and route and route in supporting:
                if (not len(observations.query(lines[i],predicate='dwithin',distance=25))
                        and continuous_match(lines[i],metric(supporting[route]))):
                    stats['continuous']+=1
                    match=True
            if not match:
                unmatched.append(p)
                stats['no_current_match']+=1
                continue
            k='hpms_state' if p['OWNERSHIP']==1 else 'hpms_local'
            props=dict(kind=k,source_id=str(p['OBJECTID']),name=p['RouteName'],ROUTE_ID=route,
                       agency=p['OWNERSHIP'],county=p['COUNTY_ID'],facility=p['FACILITY_TYPE'],accessClass=0)
            new.append((g,props))
            stats[k]+=1
    if st=='ID' and not layers:
        Path('out/north-missing-ID.json').write_text(json.dumps(unmatched))
    print(st,len(ids),stats,flush=True)
    Path('out/north-preview-'+st+'.json.gz').write_bytes(gzip.compress(json.dumps([(mapping(g),p) for g,p in new]).encode()))
    return new,stats


def publish(st,apply):
    additions,counts=review(st)
    folder=ROOT/st.lower()
    index=folder/'index.json'
    meta=json.loads(index.read_bytes())
    touched=defaultdict(list)
    fingerprint=hashlib.sha256()
    for g,p in additions:
        line=sh.set_precision(g,.000001)
        assert not line.is_empty and line.geom_type in ('LineString','MultiLineString')
        f=dict(type='Feature',properties=p,geometry=mapping(line))
        fingerprint.update(json.dumps(f,sort_keys=True).encode())
        for key in keys(line,meta['tileScale']):
            touched[key].append(f)
    plan=Path('out')/('north-'+st+'.json')
    digest=dict(counts=counts,sha256=fingerprint.hexdigest())
    if not apply:
        plan.write_text(json.dumps(digest))
        return
    if json.loads(plan.read_bytes())!=digest:
        raise ValueError('Changed output. Review the new snapshot before applying.')
    sources={PRIVATE[st]:BOUNDARY if st=='ID' else LIBRARY, **{k:URL for k in KINDS}}
    for tile in sorted(set(meta['tiles'])|set(touched)):
        file=folder/(tile+'.json.gz')
        before=read_tile(folder,tile) if file.exists() else []
        if tile not in touched and not any(f['properties']['kind'] in sources for f in before):
            continue
        old=[f for f in before if f['properties']['kind'] not in sources]
        after=old+touched[tile]
        if json.dumps(before)!=json.dumps(after):
            file.write_bytes(gzip.compress(json.dumps(after,separators=(',',':')).encode(),compresslevel=6,mtime=0))
    meta['tiles']=sorted(set(meta['tiles'])|set(touched))
    for k,url in sources.items():
        meta['sources'][k]=url
        meta['counts'][k]=counts[k]
    index.write_text(json.dumps(meta,separators=(',',':'))+'\n')


if __name__=='__main__':
    if '--fetch-boundary' in sys.argv:
        fetch('boundary_4',(BOUNDARY,"status='PRIVATE'",'rd_combo,st_name,status,str_name_1,road_class'))
    for st in sys.argv[1:]:
        if st in PRIVATE:
            publish(st,'--apply' in sys.argv)
