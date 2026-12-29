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
    # A new crossing can remove a pair from the detached-end screen without
    # spanning the opening. Keep those earlier warnings until reviewed.
    current=len(rows)
    if state in ('ID','MT') and Path('docs/id-mt-gap-changes.csv').exists():
        with open('docs/id-mt-gap-changes.csv',encoding='utf8') as f:
            for r in csv.DictReader(f):
                if r['state']==state and r['change']=='partial or crossing':
                    rows.append(dict(r,gap_m=r['meters'],source1='',source2='',label1='',label2=''))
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
    restricted=RESTRICTED
    if state in ('ID','MT'):
        restricted=restricted|{'fs_admin','id_timber_road'}
    if state=='MT':
        observations=json.loads(Path('public/road-facilities/mt-observations.geojson').read_bytes())['features']
        notes=sh.STRtree(metric([shape(f['geometry']) for f in observations]))
    for geo,p in records(state):
        k=p['kind']
        if k in RIGHTS or p['accessClass']==2 or (k in restricted and p['accessClass']!=0):
            features.append((shape(geo),p))
    if state not in ('ID','MT','WA'):
        for f in json.loads(Path(f'public/road-facilities/{state.lower()}-rights.geojson').read_bytes())['features']:
            features.append((shape(f['geometry']),f['properties']))
    for suffix in (['gates','barriers'] if state=='WA' else ['gates']):
        for f in json.loads(Path(f'public/road-facilities/{state.lower()}-{suffix}.geojson').read_bytes())['features']:
            features.append((shape(f['geometry']),dict(f['properties'],gate=True)))
    index=sh.STRtree(metric([g for g,p in features]))
    markers=[]
    other=[]
    summary=Counter()
    for i,r in enumerate(rows):
        county=tree.query(centers[i],predicate='intersects')
        if not len(county):
            continue
        names=set()
        symbol=closed=trail=False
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
            if k=='dnrc_closure' and p.get('Status')=='Closed to Motorized Use':
                closed=True
            if k=='fs_road' and 'Roads open to highway legal vehicles' in str(p.get('mvum_symbol_name')):
                symbol=True
            if k=='fs_trail' and (p.get('atv')=='open' or p.get('motorcycle')=='open') and p.get('accessClass')!=0:
                trail=True
            matches[group].add(k+'/'+str(p['source_id']))
        r.update(county=county_names[county[0]],public_samples=int(land[i]),**{k:'|'.join(sorted(v)) for k,v in matches.items()})
        summary.update(['in_state']+[k for k,v in matches.items() if v])
        if land[i]:
            summary['near_public']+=1
        if land[i] or state in ('ID','MT'):
            bucket=markers if land[i] else other
            pt=sh.transform(centers[i],INVERSE.transform,interleaved=False)
            bucket.append(dict(type='Feature',geometry=sh.geometry.mapping(pt),properties=dict(
                kind='gap',records=r['rights'],county=r['county'],meters=r['gap_m'],**{k:bool(v) for k,v in matches.items()})))
            props=bucket[-1]['properties']
            if i>=current:
                props['partial']=True
                summary['partial']+=1
            if not land[i]:
                props['otherGap']=True
            if state in ('ID','MT'):
                ends=list(dict.fromkeys(r['label'+n] for n in '12' if r['label'+n]))
                if ends:
                    props['route']=' / '.join(ends)
                elif r['source1']==r['source2']=='blm_public_road':
                    props['route']='BLM vehicle routes'
                elif r['source1']==r['source2']=='id_timber_road':
                    props['route']='Idaho timber agreement roads'
                if closed:
                    props['motorClosure']=True
                if closed and symbol:
                    props['travelConflict']=True
                if trail:
                    props['smallTrail']=True
            if state=='MT':
                nearby=notes.query(lines[i],predicate='dwithin',distance=25)
                if len(nearby):
                    details=[observations[j]['properties'] for j in nearby]
                    props['observation']=' / '.join(sorted({x['year']+' '+x['reason'] for x in details},reverse=True))
            if matches['private'] and state in ('ID','MT'):
                props['censusOnly']=all(s.startswith('usgs_private/') for s in matches['private'])
                if names:
                    props['privateNames']=', '.join(sorted(names))
        if i<current:
            yield r
    if state in ('ID','MT'):
        assert len(other)+len(markers)==summary['in_state']
        Path(f'public/road-facilities/{state.lower()}-other-gaps.geojson').write_text(
            json.dumps(dict(type='FeatureCollection',features=other),separators=(',',':'))+'\n')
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
