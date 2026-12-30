"""Match actual ITD endpoint records. Never assign an endpoint owner to the intervening road."""
import csv
import json
import sys
from collections import Counter,defaultdict
from pathlib import Path
import fetch_itd_names
from fetch_span_records import cache
from gap_land import locations
from gap_records import OWNER,metric,shape,sh,covers

NAMES=Path('out/new-idaho-names')


def joined_owner(records,line):
    # Require an unbranched line, the same ITD route and owner, and touching agency measures.
    groups=defaultdict(list)
    for g,p in records:
        if g.distance(line)<=10:
            groups[p['RouteID'],p['Ownership']].append((g,p))
    result=[]
    for (route,owner),group in groups.items():
        if len(group)<2:
            continue
        group.sort(key=lambda row:row[1]['FromMeasure'])
        if any(abs(a[1]['ToMeasure']-b[1]['FromMeasure'])>1e-7 for a,b in zip(group,group[1:])):
            continue
        merged=sh.line_merge(sh.multilinestrings([g for g,p in group]))
        if merged.geom_type!='LineString' or not merged.is_simple or not covers(merged,line):
            continue
        if merged.distance(sh.Point(line.coords[0]))>3 or merged.distance(sh.Point(line.coords[-1]))>3:
            continue
        result.append((route,owner,[str(p['OBJECTID']) for g,p in group]))
    if len(result)==1:
        return result[0]


def endpoint(r,n,point,owners,names):
    if r.get('source'+n)!='itd_hpms':
        return
    route=r['label'+n]
    oid=r['id'+n]
    road=owners.get(oid)
    if road is None:
        return
    g,p=road
    if p['RouteID']!=route or g.distance(point)>3 or p['Ownership'] not in OWNER:
        return
    matches=[(name,ref) for segment,name,ref in names.get(route,[]) if segment.distance(point)<=3]
    name,ref=matches[0] if len({name.casefold() for name,ref in matches})==1 else ('','')
    return (route,oid,p['Ownership'],name,ref)


def build(fetch=False):
    items=[t for t in locations() if t[1]['state']=='ID']
    routes=sorted({r['label'+i] for key,r,g in items for i in '12' if r.get('source'+i)=='itd_hpms'})
    if fetch:
        assert all(k.isalnum() for k in routes)
        fetch_itd_names.FOLDER=NAMES
        fetch_itd_names.fetch(routes)
    names=defaultdict(list)
    for start in range(0,len(routes),80):
        data=json.loads((NAMES/f'{start:06}.json').read_bytes())
        assert data['ids']==routes[start:start+80]
        for f in data['features']:
            p=f['properties']
            name=(p['FullRoadName'] or '').strip()
            if f.get('geometry') and name and name.casefold() not in ('n/a','unknown','unnamed','no name'):
                names[p['RouteID']].append((metric([shape(f['geometry'])])[0],name,p['OBJECTID']))
    owners={}
    for f in json.loads((cache/'idown.json').read_bytes()):
        p=f['properties']
        if f.get('geometry') and not p['ToDate'] and p['LocError']=='NO ERROR':
            owners[str(p['OBJECTID'])]=(metric([shape(f['geometry'])])[0],p)
    index=sh.STRtree([g for g,p in owners.values()])
    records=list(owners.values())
    audit=[]
    for near in [True,False]:
        stats=Counter()
        path=Path('public/road-facilities/id-'+('gaps' if near else 'other-gaps')+'.geojson')
        data=json.loads(path.read_bytes())
        subset=[t for t in items if bool(int(t[1].get('public_samples',t[1].get('near_public'))))==near]
        for f,(key,r,line) in zip(data['features'],subset,strict=True):
            assert metric([shape(f['geometry'])])[0].distance(line.centroid)<.2
            p=f['properties']
            ends=[endpoint(r,n,sh.Point(xy),owners,names) for n,xy in zip('12',line.coords)]
            verified=[e for e in ends if e]
            if p.get('joinedOwner'):
                p.pop('roadOwner',None)
            for field in ('endOwners','endOwnerIds','endNameIds','endNames','joinedOwner'):
                p.pop(field,None)
            if verified:
                stats['ends']+=len(verified)
                stats['points']+=1
                labels=[]
                text=[]
                for n,e in zip('12',ends):
                    if not e:
                        labels.append(r.get('label'+n,''))
                        continue
                    route,oid,owner,name,ref=e
                    labels.append(name or route)
                    text.append((name+' ('+route+')' if name else route)+' · '+OWNER[owner])
                if any(e[3] for e in verified):
                    p['endNames']=' / '.join(dict.fromkeys(filter(None,labels)))
                    stats['named']+=1
                p['endOwners']='\n'.join(dict.fromkeys(text))
                p['endOwnerIds']=','.join(dict.fromkeys(e[1] for e in verified))
                if p.get('endNames'):
                    p['endNameIds']=','.join(dict.fromkeys(str(e[4]) for e in verified if e[4]))
            combined=None
            if not p.get('roadOwner'):
                combined=joined_owner([records[i] for i in index.query(line,predicate='dwithin',distance=10)],line)
                if combined:
                    route,owner,ids=combined
                    assert p.get('spanMatch')
                    p['roadOwner']='Idaho Transportation Department · '+OWNER[owner]+' ('+route+' · adjoining ownership records)'
                    p['joinedOwner']=','.join(ids)
                    stats['combined']+=1
            if verified or combined:
                audit.append([p['county'],*f['geometry']['coordinates'],int(near),
                              *(ends[0] or ['']*5),*(ends[1] or ['']*5),p.get('joinedOwner','')])
        path.write_text(json.dumps(data,separators=(',',':'))+'\n',newline='\n')
        print(near,stats)
    with open('docs/idaho-road-ends.csv','w',encoding='utf8',newline='') as file:
        w=csv.writer(file,lineterminator='\n')
        w.writerow('county longitude latitude near_public route1 record1 owner_code1 name1 name_record1 route2 record2 owner_code2 name2 name_record2 adjoining_owner_records'.split())
        w.writerows(audit)


if __name__=='__main__':
    build('--fetch' in sys.argv)
