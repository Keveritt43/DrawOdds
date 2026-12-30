"""Publish point evidence without changing vehicle permissions or joining endpoints."""
from collections import Counter
import csv
import json
from pathlib import Path
from gap_land import CACHE, locations
from gap_records import OWNER, metric, shape

KEYS='landCodes landIds landSource roadOwner roadEvidence roadSourceIds msdiId privateLand roadWarning crossing classification bridge bridgeRoad'.split()


def road_details(matches):
    notes=[]
    owners=[]
    refs=[]
    msdi=[]
    sources={m[0] for m in matches}
    for kind,oid,route,value,*extra in matches:
        if kind=='Ownership':
            assert int(value) in OWNER
            owners.append('Idaho Transportation Department · '+OWNER[int(value)]+' ('+route+')')
            refs.append('itdOwner/'+oid)
        if kind=='FHWA':
            owners.append('2024 federal highway inventory · '+OWNER[int(value)]+' ('+route+')')
            refs.append('fhwa/'+oid)
        if kind=='MSDI':
            msdi.append(oid)
            roadclass,access=extra
            if value:
                owners.append('Montana State Library · '+value.lower()+(' ('+route+')' if route else ''))
            elif 'FHWA' not in sources:
                notes.append('Montana lists a road'+(' ('+route+')' if route else '')+' without a recorded owner.')
            if access:
                notes.append('Montana vehicle note · '+access.rstrip('.')+'.')
        if kind=='FacilityType' and value=='2':
            lanes={m[3] for m in matches if m[0]=='ThroughLanes' and m[2]==route}
            if len(lanes)==1 and int(next(iter(lanes)))>0:
                notes.append('Idaho maps a two-way road here ('+route+').')
                refs.append('itdType/'+oid)
        if kind=='mt_local':
            refs.append('mdt/'+oid)
        if kind=='fs_road' and route and value=='1':
            notes.append('Forest Service route '+route+' has no confirmed vehicle permission here.')
            refs.append('mvum/'+oid)
    if not owners and not notes:
        if 'mt_local' in sources:
            notes.append('Montana DOT maps a road here.')
        elif 'itd_road' in sources:
            notes.append('Idaho lists a local road here.')
        elif sources.intersection({'usgs_road','usgs_county'}):
            notes.append('The USGS map shows a road here.')
    return {'roadOwner':' • '.join(dict.fromkeys(owners)),
            'roadSourceIds':'|'.join(sorted(set(refs))), 'msdiId':'|'.join(sorted(msdi)),
            'roadEvidence':' '.join(dict.fromkeys(notes))}


def build():
    results=[]
    changes={}
    items=list(locations())
    for state in ('ID','MT'):
        roads=json.loads(Path('out/gap-matches-'+state+'.json').read_bytes())
        structures=json.loads(Path('out/gap-structures-'+state+'.json').read_bytes())
        stats=Counter()
        assert set(roads)=={k for k,r,g in items if r['state']==state}
        for other in (False,True):
            suffix='other-gaps' if other else 'gaps'
            file=Path(f'public/road-facilities/{state.lower()}-{suffix}.geojson')
            data=json.loads(file.read_bytes())
            selected=[(k,r,g) for k,r,g in items if r['state']==state and
                      (int(r['near_public'] if r.get('partial') else r['public_samples'])==0)==other]
            for f,(key,r,span) in zip(data['features'],selected,strict=True):
                p=f['properties']
                assert metric([shape(f['geometry'])])[0].distance(span.centroid)<.2
                assert bool(p.get('partial'))==bool(r.get('partial'))
                for field in KEYS:
                    p.pop(field,None)
                land=json.loads((CACHE/(key+'.json')).read_bytes())
                source=state
                if state=='ID' and not land:
                    land=json.loads((CACHE/('fallback-'+key+'.json')).read_bytes())
                    source='BLM'
                codes=sorted({code or 'UNKNOWN' for oid,code in land})
                more=road_details(roads[key])
                more.update(structures.get(key,{}))
                more.update(landCodes='|'.join(codes) or 'NO_MATCH',landSource=source,
                            landIds=','.join(str(oid) for oid,code in land),
                            privateLand=('PRIVATE' if state=='ID' else 'PVT') in codes,
                            roadWarning=more.get('classification')=='Private' or any(m[0]=='MSDI' and m[5] for m in roads[key]) or any(p.get(field) for field in
                                ('restrictions','gates','blmClosed','forestAdmin','forestClosedList','motorClosure','smallTrail','observation')))
                p.update({k:v for k,v in more.items() if v})
                stats['markers']+=1
                stats['owner']+=bool(p.get('roadOwner'))
                stats['near_owner']+=bool(p.get('roadOwner')) and not other
                stats['mapped']+=bool(p.get('roadOwner') or p.get('roadEvidence'))
                stats['surface']+=bool(codes)
                stats['privateLand']+=bool(p.get('privateLand'))
                stats['roadWarning']+=bool(p.get('roadWarning'))
                stats['privateRoad']+=bool(p.get('private'))
                results.append([state,p['county'],*f['geometry']['coordinates'],int(not other),p['meters'],
                    p.get('route',''),source,p['landCodes'],p.get('landIds',''),p.get('roadOwner',''),p.get('roadEvidence',''),
                    int(bool(p.get('private'))),int(bool(p.get('roadWarning'))),p.get('crossing',''),p.get('classification',''),p.get('bridge',''),p.get('bridgeRoad',''),json.dumps(roads[key],separators=(',',':'))])
            changes[file]=json.dumps(data,separators=(',',':'))+'\n'
        print(state,stats)
    with open('docs/id-mt-gap-records.csv','w',encoding='utf8',newline='') as out:
        w=csv.writer(out,lineterminator='\n')
        w.writerow('state county longitude latitude near_public gap_m route land_source nearby_land land_ids matched_road_owner mapped_road nearby_private_road caution crossing_id crossing_type bridge_id bridge_road centerline_records'.split())
        w.writerows(results)
    for file,value in changes.items():
        file.write_text(value,encoding='utf8',newline='\n')


if __name__=='__main__':
    build()
