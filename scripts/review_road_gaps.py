"""Review gaps as points. Never generate a connecting route or grant permission."""
from collections import Counter
import csv
import json
from pathlib import Path

from audit_road_connectivity import INVERSE
from audit_road_miles import boundaries
from census_road_class import PublicLand, STATES
from road_evidence import records, metric, sh, np, shape

RIGHTS = {'easement_line','easement_area','fs_access','mt_trust','id_legacy','id_timber_area'}
RESTRICTED = {'fs_basic','fs_trail','fs_road','blm_limited_road','dnrc_closure','dnr_closure'}


def review(state):
    with open(f'out/connectivity-{state}.csv',encoding='utf8') as f:
        rows=list(csv.DictReader(f))
    lines=metric([sh.LineString([(float(r['lon'+i]),float(r['lat'+i])) for i in '12']) for r in rows])
    centers=sh.centroid(lines)
    # Sample around each midpoint. A negative sample is not a finding of private ownership.
    xy=sh.get_coordinates(centers)
    offset=np.array([(x,y) for x in range(-500,501,100) for y in range(-500,501,100) if x*x+y*y<=500**2])
    around=(xy[:,None,:]+offset).reshape(-1,2)
    land=PublicLand(state).contains(*INVERSE.transform(*around.T)).reshape(len(rows),-1).sum(axis=1)
    counties={name:sh.make_valid(g) for level,name,g in boundaries(state) if level=='county'}
    county_names=list(counties)
    tree=sh.STRtree(metric(list(counties.values())))
    features=[]
    for geo,p in records(state):
        k=p['kind']
        if k in RIGHTS or p['accessClass']==2 or (k in RESTRICTED and p['accessClass']!=0):
            features.append((shape(geo),p))
    if state not in ('ID','MT','WA'):
        for f in json.loads(Path(f'public/road-facilities/{state.lower()}-rights.geojson').read_bytes())['features']:
            features.append((shape(f['geometry']),f['properties']))
    for suffix in (['gates','barriers'] if state=='WA' else ['gates']):
        for f in json.loads(Path(f'public/road-facilities/{state.lower()}-{suffix}.geojson').read_bytes())['features']:
            features.append((shape(f['geometry']),dict(f['properties'],gate=True)))
    index=sh.STRtree(metric([g for g,p in features]))
    markers=[]
    summary=Counter()
    for i,r in enumerate(rows):
        county=tree.query(centers[i],predicate='intersects')
        if not len(county):
            continue
        names=set()
        matches={'rights':set(),'private':set(),'restrictions':set(),'gates':set()}
        for j in index.query(lines[i],predicate='dwithin',distance=25):
            p=features[j][1]
            k=p['kind']
            if not p.get('gate') and index.geometries[j].distance(lines[i])>10:
                continue
            group='gates' if p.get('gate') else 'rights' if k in RIGHTS else 'private' if p['accessClass']==2 else 'restrictions'
            if group=='private' and state in ('ID','MT'):
                name=next((str(p[key]).strip() for key in ('name','full_stname','St_Name','FULLNAME') if p.get(key)),None)
                if name and name.lower() not in ('unknown','unnamed','no name'):
                    names.add(name)
            matches[group].add(k+'/'+str(p['source_id']))
        r.update(county=county_names[county[0]],public_samples=int(land[i]),**{k:'|'.join(sorted(v)) for k,v in matches.items()})
        summary.update(['in_state']+[k for k,v in matches.items() if v])
        if land[i]:
            summary['near_public']+=1
            pt=sh.transform(centers[i],INVERSE.transform,interleaved=False)
            markers.append(dict(type='Feature',geometry=sh.geometry.mapping(pt),properties=dict(
                kind='gap',records=r['rights'],county=r['county'],meters=r['gap_m'],**{k:bool(v) for k,v in matches.items()})))
            if matches['private'] and state in ('ID','MT'):
                props=markers[-1]['properties']
                props['censusOnly']=all(s.startswith('usgs_private/') for s in matches['private'])
                if names:
                    props['privateNames']=', '.join(sorted(names))
        yield r
    print(state,summary,flush=True)
    Path(f'public/road-facilities/{state.lower()}-gaps.geojson').write_text(
        json.dumps(dict(type='FeatureCollection',features=markers),separators=(',',':'))+'\n')


if __name__=='__main__':
    with open('docs/road-gap-review.csv','w',encoding='utf8',newline='') as f:
        writer=None
        for state in sorted(STATES):
            for r in review(state):
                if writer is None:
                    writer=csv.DictWriter(f,fieldnames=list(r),lineterminator='\n')
                    writer.writeheader()
                writer.writerow(r)
