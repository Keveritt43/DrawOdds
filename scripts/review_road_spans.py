"""Back up gap warnings with full-length agency alignments. Never generate a connector."""
import csv
import json
from collections import Counter,defaultdict
from pathlib import Path
from fetch_span_records import sources,cache
from gap_land import locations
from gap_records import covers,metric,shape,sh
from review_private_spans import eligible


def match(items):
    lines=sh.STRtree([line for k,r,line in items])
    matches=defaultdict(list)
    for name,(url,state) in sources.items():
        if name=="idown":
            continue  # Joined ITD ownership is checked separately in idaho_gap_ends.py.
        for f in json.loads((cache/(name+'.json')).read_bytes()):
            p=f['properties']
            if not f.get('geometry') or (name=='inventory' and (p['ToDate'] or p['LocError']!='NO ERROR')):
                continue
            geom=metric([shape(f['geometry'])])[0]
            for i in lines.query(geom,predicate='dwithin',distance=10):
                key,r,line=items[i]
                if state not in ('ALL',r['state']):
                    continue
                if any(part.geom_type=='LineString' and covers(part,line) for part in sh.get_parts(geom)):
                    matches[key].append((name,p))
    return matches


def private_gaps(items):
    # Keep the same 10 m nearby warning even where a section only touches an endpoint.
    lines=sh.STRtree([line for k,r,line in items])
    found=defaultdict(list)
    with open('docs/mt-private-road-review.csv',encoding='utf8') as f:
        allowed={r['source_id'] for r in csv.DictReader(f) if r['review']=='include'}
    for f in json.loads((cache/'mt-private.json').read_bytes()):
        p=f['properties']
        if p['GlobalID'] not in allowed:
            continue
        assert eligible(p)
        geom=metric([sh.set_precision(shape(f['geometry']),.000001)])[0]
        for i in lines.query(geom,predicate='dwithin',distance=10):
            key,r,line=items[i]
            if r['state']=='MT':
                found[key].append(p)
    return found


def details(records,prior,outcomes):
    # Alignments are independent evidence. A road authority, surface or lane count
    # does not establish a right of way or authorize passenger vehicles.
    notes=[]
    refs=[]
    limited=private=False
    for source,p in records:
        guid=p.get('GlobalID') or p.get('globalid')
        if source=='dnrc':
            if eligible(p):
                notes.append('Montana DNRC lists a private road under private jurisdiction along this gap. Confirm permission or a public right of way.')
                result=outcomes[p['GlobalID']]
                if result=='public or conflicting':
                    notes.append('A public or conflicting route overlaps part of this record. The full line is withheld from the private layer.')
                if result=='access review':
                    notes.append('An access or trust land record is nearby. Verify its limits. The full line is withheld from the private layer.')
                private=True
            elif p['Status']=='Closed to Motorized Use':
                notes.append('Montana DNRC lists a motorized closure on a matching section.')
                limited=True
            elif p['Status'] in ('DE - DECOMMISSIONED','CV - CONVERTED'):
                notes.append('Montana DNRC lists the matching road as '+('decommissioned' if p['Status'].startswith('DE') else 'converted')+'. Check its current status.')
                limited=True
            else:
                continue
        elif source=='closed':
            limited=True
            if p['openforuseto']=='ADMIN':
                text='administrative use only'
            elif str(p['oper_maint_level']).startswith('1 -'):
                text='maintenance level 1, closed'
            else:
                text='listed in the closed-road inventory'
            notes.append('Forest Service route '+p['id']+' · '+text+'. Verify current orders.')
        elif source=='usfs':
            notes.append('The Forest Service road inventory maps route '+p['id']+'. Check the motor vehicle map before driving.')
        elif source=='blm':
            if str(p['PLAN_OHV_ROUTE_DSGNTN']).upper()=='CLOSED':
                assert p['PLAN_ROUTE_DSGNTN_AUTH']!='BLM'
                notes.append('Idaho BLM shows an off-highway vehicle closure along this gap. Authority is outside BLM or unknown. Verify locally.')
                limited=True
            elif p['PLAN_ALLOW_MODE_TRNSPRT']=='MTC_ATV_UTV_SHARED':
                notes.append('BLM lists motorcycle, ATV and UTV use. Full-size vehicle use is unconfirmed.')
                limited=True
            else:
                notes.append('An Idaho BLM inventory line follows the gap. It does not confirm public vehicle access.')
        elif source=='mdt':
            rid=p['ROUTE_ID']
            if rid and any(s=='valid' and a['ROUTE_ID']==rid and a['ROUTE_CATG']=='Road' for s,a in records):
                notes.append('Montana DOT also counts this road for mileage. That does not settle access.')
            else:
                notes.append('Montana DOT maps a route along this gap. Check its vehicle rules.')
        elif source=='reject':
            notes.append('Montana DOT lists this section as ineligible for mileage. Check the road status locally.')
            continue
        elif source=='trail':
            notes.append('A Forest Service trail follows this gap. Confirm vehicle type and width limits.')
            limited=True
        else:
            continue
        if guid:
            refs.append(source+'/'+guid)
    if not records and not prior:
        return {}
    result={'spanMatch':True,'spanRefs':'|'.join(sorted(set(refs))),
            'spanDetails':' '.join(dict.fromkeys(notes))}
    if private:
        result['privateSpan']=True
    if limited:
        result['limitedSpan']=True
    if private or limited:
        result['roadWarning']=True
    return result


def build():
    items=list(locations())
    matches=match(items)
    nearby=private_gaps(items)
    with open('docs/mt-private-road-review.csv',encoding='utf8') as f:
        outcomes={r['source_id']:r['review'] for r in csv.DictReader(f)}
    results=[]
    for st in ['ID','MT']:
        earlier=json.loads(Path('out/gap-matches-'+st+'.json').read_bytes())
        for near in [True,False]:
            path=Path('public/road-facilities/'+st.lower()+('-gaps.geojson' if near else '-other-gaps.geojson'))
            data=json.loads(path.read_bytes())
            subset=[(key,r,line) for key,r,line in items if r['state']==st and bool(int(r['near_public'] if r.get('partial') else r['public_samples']))==near]
            stats=Counter()
            for f,(key,r,line) in zip(data['features'],subset,strict=True):
                assert metric([shape(f['geometry'])])[0].distance(line.centroid)<.2
                p=f['properties']
                for field in ('spanMatch','spanRefs','spanDetails','privateSpan','limitedSpan'):
                    p.pop(field,None)
                if nearby[key]:
                    p['private']=True
                    p.pop('censusOnly',None)
                    names=set(p.get('privateNames','').split(', '))-{''}
                    for a in nearby[key]:
                        name=(a['RoadName'] or '').strip()
                        if name.upper() not in ('','NO NAME','UNKNOWN','UNNAMED','N/A','NULL'):
                            names.add(name)
                    if names:
                        p['privateNames']=', '.join(sorted(names))
                new=details(matches[key],earlier[key],outcomes)
                p.update({k:v for k,v in new.items() if v})
                stats.update(k for k in ('spanMatch','privateSpan','limitedSpan','private','roadWarning') if p.get(k))
                results.append([st,p['county'],*f['geometry']['coordinates'],int(near),p['meters'],
                                int(bool(new)),int(bool(p.get('privateSpan'))),int(bool(p.get('limitedSpan'))),
                                '|'.join(sorted({m[0] for m in earlier[key]})),
                                '|'.join(sorted(name+'/'+str(a.get('GlobalID') or a.get('globalid') or a.get('OBJECTID') or a.get('objectid')) for name,a in matches[key])),
                                '|'.join(sorted(a['GlobalID'] for a in nearby[key]))])
            print(st,near,len(subset),stats)
            path.write_text(json.dumps(data,separators=(',',':'))+'\n',newline='\n')
    with open('docs/id-mt-road-spans.csv','w',encoding='utf8',newline='') as f:
        w=csv.writer(f,lineterminator='\n')
        w.writerow('state county longitude latitude near_public meters full_length_match private_dnrc_match restriction_match earlier_sources new_records nearby_private_dnrc'.split())
        w.writerows(results)


if __name__=='__main__':
    build()
