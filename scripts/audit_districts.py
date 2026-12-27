"""Audit all ITD local road jurisdictions against their agency-coded routes."""
import csv,json
from collections import defaultdict
from pathlib import Path
from district_sources import LOCAL
from fetch_state_road_sources import requests,CACHE
from merge_forest_roads import extract
from road_evidence import metric,sh
from shapely.geometry import shape


def audit():
    data=requests.get(LOCAL+'/1',params={'f':'json'},timeout=30).json()
    codes=next(f['domain']['codedValues'] for f in data['fields'] if f['name']=='LRI_Jurisdiction_Primary')
    lookup={v['code']:v['name'].replace(' Hd',' HD').replace(' Rd ',' Road ') for v in codes}
    counties=defaultdict(set)
    for g,p in extract('ID','id_district'):
        if p['LHDistrictID']:
            counties[p['LHDistrictID']].add(p['County'].title())
    groups=defaultdict(list)
    for file in sorted((CACHE/'ID'/'itd_road').glob('[0-9]*.json')):
        for row in json.loads(file.read_bytes()):
            p=row['properties']
            k=p['LRI_Jurisdiction_Primary']
            if k is not None:
                assert k in lookup,k
            eligible=p['IsLRI']==1 and bool(k)
            groups[k,eligible].append(shape(row['geometry']))
    with open('docs/idaho-road-districts.csv','w',newline='',encoding='utf8') as out:
        w=csv.writer(out,lineterminator='\n')
        w.writerow(['jurisdiction_id','jurisdiction','district_county','inventory_records','inventory_line_miles','other_records','other_line_miles'])
        for k in sorted({k for k,b in groups},key=lambda x:x or 0):
            row=[k,lookup.get(k,'Unknown'),', '.join(sorted(counties[k]))]
            for included in [True,False]:
                lines=groups[k,included]
                row.extend([len(lines),round(float(sh.length(metric(lines)).sum())/1609.344,2) if lines else 0])
            w.writerow(row)
    Path('data/id-road-jurisdictions.json').write_text(json.dumps(lookup,indent=2,sort_keys=True)+'\n')


if __name__=='__main__':
    audit()
