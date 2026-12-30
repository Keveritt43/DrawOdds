"""Point evidence only. A crossing type cannot classify an approach road."""
import json
import sys
from collections import Counter
from pathlib import Path
import requests
from audit_road_miles import boundaries
from road_evidence import sh, shape, metric
from gap_land import locations

FORM='https://data.transportation.gov/resource/m2f8-22s6.json'
FIELDS='crossingid,reportstatus,crossingclosed,crossingpurpose,crossingposition,crossingtype,statecode,countyname,latitude,longitude'


def fetch_form():
    r=requests.get(FORM,params={'$select':FIELDS,'$where':"statecode in ('16','30')",
                                '$limit':40000,'$order':'crossingid'},timeout=100)
    r.raise_for_status()
    assert 0<len(r.json())<40000
    Path('out/fra-form.json').write_bytes(r.content)


def check(state,points):
    counties={name.upper():sh.make_valid(g) for level,name,g in boundaries(state) if level=='county'}
    rail={r['crossingid']:r for r in json.loads(Path('out/fra-form.json').read_bytes())
          if r['statecode']==('16' if state=='ID' else '30')}
    source=json.loads(Path(f'out/gap-rail-{state}.json').read_bytes())
    kept=[]
    counts=Counter()
    for f in sorted(source,key=lambda f:f['properties']['CrossingID']):
        p=f['properties']
        if p['CrossingPosition']!='At Grade' or p['CrossingPurpose']!='Highway':
            continue
        code=p['CrossingID']
        row=rail.get(code)
        if not row or row.get('reportstatus')!='Published' or row.get('crossingclosed')!='No' or any(
                row.get(k.lower())!=p[k] for k in ('CrossingType','CrossingPosition','CrossingPurpose')):
            counts['status']+=1
            continue
        point=shape(f['geometry'])
        area=counties.get(row['countyname'])
        if area is None or not area.covers(point) or row['countyname']!=p['COUNTYNAME']:
            counts['county']+=1
            continue
        if not row.get('longitude') or not row.get('latitude') or point.distance(
                sh.Point(float(row['longitude']),float(row['latitude'])))>.00001:
            counts['location']+=1
            continue
        assert p['CrossingType'] in ('Private','Public')
        counts[p['CrossingType']]+=1
        props=dict(kind='fra',crossing=code,county=row['countyname'].title(),classification=p['CrossingType'])
        kept.append(dict(type='Feature',properties=props,geometry=sh.geometry.mapping(sh.set_precision(point,.000001))))
    assert len(set(f['properties']['crossing'] for f in kept))==len(kept)
    target=Path(f'public/road-facilities/{state.lower()}-crossings.geojson')
    target.write_text(json.dumps(dict(type='FeatureCollection',features=kept),separators=(',',':'))+'\n',newline='\n')
    print(state,counts)
    bridges=json.loads(Path('out/'+state+'26.geojson').read_bytes())['features']
    bridges=[f for f in bridges if f.get('geometry') and f['geometry'].get('coordinates')]
    tree=sh.STRtree(metric([shape(f['geometry']) for f in bridges]))
    crossings=sh.STRtree(metric([shape(f['geometry']) for f in kept]))
    result={}
    for key,r,line in points:
        if r['state']!=state:
            continue
        note={}
        for i in tree.query(line,predicate='dwithin',distance=25):
            p=bridges[i]['properties']
            # Require a carried road with an exact Idaho endpoint route number.
            for road in p['Features']:
                route=road.get('LRSRouteID_BH06')
                if not route or road['FeatureLocation_BF02']!='C' or route not in (r.get('label1'),r.get('label2')):
                    continue
                note.update(bridge=p['BridgeNo_BID01'],bridgeRoad=road['FeatureName_BF03'])
        close=crossings.query(line,predicate='dwithin',distance=20)
        if len(close)==1:
            p=kept[close[0]]['properties']
            note.update(crossing=p['crossing'],classification=p['classification'])
        if note:
            result[key]=note
    print(state,len(result),'locations')
    Path('out/gap-structures-'+state+'.json').write_text(json.dumps(result))


if __name__=='__main__':
    if '--fetch' in sys.argv:
        fetch_form()
    points=list(locations())
    for state in ('ID','MT'):
        check(state,points)
