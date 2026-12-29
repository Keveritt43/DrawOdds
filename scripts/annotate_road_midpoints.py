"""Attach midpoint evidence to existing warning points. Never construct a road."""
import csv
import json
from collections import Counter
from pathlib import Path
from connection_midpoints import LAYERS
from road_evidence import sh, shape, metric


def evidence(key,p,full):
    if key=='blm':
        if str(p.get('PLAN_OHV_ROUTE_DSGNTN')).upper()=='CLOSED':
            return 'blmClosed'
        if full and p.get('PLAN_ALLOW_MODE_TRNSPRT')=='MTC_ATV_UTV_SHARED':
            return 'smallTrail'
        return ''
    if key=='closed':
        if p.get('openforuseto')=='ADMIN':
            return 'forestAdmin'
        return 'forestClosedList'
    # An inventory entry alone cannot override an MVUM omission or closure.
    return 'forestReview' if full else ''


def run():
    layers={}
    for key in LAYERS:
        features=json.loads(Path('out/connection-'+key+'.json').read_bytes())
        layers[key]=sh.STRtree(metric([shape(f['geometry']) for f in features])),[f['properties'] for f in features]
    with open('docs/road-gap-review.csv',encoding='utf8') as f:
        rows=list(csv.DictReader(f))
    counts=Counter()
    with open('docs/id-mt-midpoints.csv','w',encoding='utf8',newline='') as out:
        w=csv.writer(out,lineterminator='\n')
        w.writerow('state county lon1 lat1 lon2 lat2 near_public layer record full_span designation authority vehicle_mode'.split())
        for state in ('ID','MT'):
            for other in (False,True):
                suffix='other-gaps' if other else 'gaps'
                file=Path(f'public/road-facilities/{state.lower()}-{suffix}.geojson')
                data=json.loads(file.read_bytes())
                original=[r for r in rows if r['state']==state and (int(r['public_samples'])==0)==other]
                points=[f for f in data['features'] if not f['properties'].get('partial')]
                for f,r in zip(points,original,strict=True):
                    props=f['properties']
                    gap=metric([sh.LineString([(float(r['lon'+i]),float(r['lat'+i])) for i in '12'])])[0]
                    assert metric([shape(f['geometry'])])[0].distance(gap.centroid)<.2
                    references=set()
                    for key,(tree,fields) in layers.items():
                        if key=='blm' and state!='ID':
                            continue
                        if key!='blm' and other and not any(r['source'+i].startswith('fs_') for i in '12'):
                            continue
                        for j in sorted(tree.query(gap.centroid,predicate='dwithin',distance=10)):
                            p=fields[j]
                            oid=p.get('OBJECTID',p.get('objectid'))
                            assert oid is not None
                            full=tree.geometries[j].buffer(10).covers(gap)
                            w.writerow([state,r['county'],r['lon1'],r['lat1'],r['lon2'],r['lat2'],int(not other),key,
                                oid,int(full),p.get('PLAN_OHV_ROUTE_DSGNTN',p.get('openforuseto')),
                                p.get('PLAN_ROUTE_DSGNTN_AUTH',p.get('jurisdiction')),p.get('PLAN_ALLOW_MODE_TRNSPRT')])
                            flag=evidence(key,p,full)
                            if flag:
                                if not props.get(flag):
                                    counts[state,flag,not other]+=1
                                props[flag]=True
                                references.add(key+'/'+str(oid))
                    if references:
                        props['agencyRecords']='|'.join(sorted(references))
                file.write_text(json.dumps(data,separators=(',',':'))+'\n')
    print(counts)


if __name__=='__main__':
    run()
