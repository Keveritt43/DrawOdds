"""Cross-reference flagged gaps with the county of the gap and agency recording identifiers."""
import csv
import json
from pathlib import Path
import shapefile
import shapely as sh
from shapely.geometry import shape


def read_csv(path):
    with open(path,encoding='utf8') as f:
        return list(csv.DictReader(f))


def key(r):
    return tuple(r[k] for k in ('state','source1','id1','source2','id2','gap_m'))


def load_records():
    found={}
    for row in read_csv('docs/forest-link-review.csv'):
        if 'recorded rights' not in row['decision']:
            continue
        for record in row['midpoint_evidence'].split('|'):
            kind,oid=record.split()[:2]
            if not kind.startswith('inventory_'):
                found[row['state'],kind,oid]=None
    for state,kind in sorted({(st,k) for st,k,_ in found}):
        folder=Path('out/state-road-sources')/state/kind
        for path in folder.glob('[0-9]*.json'):
            for feature in json.loads(path.read_bytes()):
                props=feature['properties']
                identity=state,kind,str(props['source_id'])
                if identity in found:
                    found[identity]=props
    assert all(found.values())
    return {' '.join(k):v for k,v in found.items()}


def review():
    data=load_records()
    counties=[(s.record.STUSPS,s.record.NAME,shape(s.shape.__geo_interface__)) for s in
              shapefile.Reader('out/road-county.zip').iterShapeRecords() if s.record.STUSPS in ('ID','MT','WA','OR','WY','UT','NV','ND','SD')]
    tree=sh.STRtree([g for _,_,g in counties])
    coords={key(r):r for st in ['ID','MT'] for r in read_csv('out/connectivity-'+st+'.csv')}
    for row in read_csv('docs/forest-link-review.csv'):
        if 'recorded rights' not in row['decision']:
            continue
        r=coords[key(row)]
        line=sh.LineString([(float(r['lon'+i]),float(r['lat'+i])) for i in '12'])
        where=sorted(counties[i][0]+' '+counties[i][1] for i in tree.query(line,predicate='intersects'))
        refs=[]
        reasons=set()
        for record in row['midpoint_evidence'].split('|'):
            kind,oid=record.split()[:2]
            if kind.startswith('inventory_'):
                continue
            p=data[' '.join([row['state'],kind,oid])]
            if kind=='id_timber_area':
                assert p['Access']=='Motorized restrictions'
                reasons.add('motorized restrictions')
            elif kind=='fs_access':
                assert 'restrictions may apply' in p['restrictions']
                reasons.add('verify easement terms')
            elif kind=='mt_trust':
                assert p['Access_Type']=='Public Access - Eased Road'
                reasons.add('tract only - verify route and mode')
            elif kind=='id_legacy':
                reasons.add('conservation parcel only')
            elif kind=='easement_line':
                assert 'full' not in record
                reasons.add('partial BLM line - verify grant')
            else:
                raise ValueError(kind)
            number=p.get('recording_number') or p.get('RECORDING_NUMBER') or p.get('DocNo')
            if number and len(str(number))<36 and any(c.isdigit() for c in str(number)):
                refs.append(str(number))
        yield [*key(row),'|'.join(where),row['midpoint_evidence'],'|'.join(sorted(set(refs))), 'hold - '+' / '.join(sorted(reasons))]


if __name__=='__main__':
    with open('out/rights-counties.csv','w',newline='') as f:
        w=csv.writer(f,lineterminator='\n')
        w.writerow('state source1 id1 source2 id2 gap_m counties records references disposition'.split())
        w.writerows(review())
