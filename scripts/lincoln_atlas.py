"""Index the reviewed Lincoln County 2025 atlas. Map sheets convey location only."""
from pathlib import Path
import csv,collections,re,hashlib,sys,json
import pymupdf
from merge_forest_roads import extract
from shapely.geometry import Polygon
from shapely.ops import unary_union

def extent(page):
    vp=page.parent.xref_get_key(page.xref,'VP')[1]
    candidates=[]
    for item in vp.split('/Type/Viewport')[1:]:
        def numbers(field):
            return list(map(float,re.search('/'+field+r'\[([^\]]+)\]',item)[1].split()))
        a,b,c,d=numbers('BBox')
        latlon=numbers('GPTS')
        candidates.append(((c-a)*(d-b),Polygon(zip(latlon[1::2],latlon[::2]))))
    return max(candidates,key=lambda pair:pair[0])[1]

areas={}
roads={str(p['source_id']):g for g,p in extract('MT','lincoln_old')}
atlas=Path(sys.argv[1])
if hashlib.sha256(atlas.read_bytes()).hexdigest()!='36f78046aab90caf0065e9c9faae5bc8445f5e40bc705c3b9251d3798c058552':
    raise ValueError('Review the atlas sheet layout before continuing')
sheets=collections.defaultdict(dict)
with pymupdf.open(atlas) as doc:
    for sheet in range(1,186):
        areas[sheet]=extent(doc[sheet+3])
        for line in doc[sheet+3].get_text().splitlines():
            match=re.fullmatch(r'(.+) - ([A-D][1-4].*)',line.strip())
            if match:
                sheets[match[1]][sheet]=match[2]
base='https://lincolncountymt.us/wp-content/uploads/2025/07/Lincoln-County-Road-Atlas-2025.pdf'
with open('docs/lincoln-petitions.csv') as f:
    records=list(csv.DictReader(f))
with open('docs/lincoln-atlas.csv','w',newline='') as f:
    writer=csv.writer(f,lineterminator='\n')
    writer.writerow(['road','historical_record','atlas_sheet','grid','atlas_pdf','match_basis'])
    for record in records:
        road=record['road']
        ref=record['historical_record']
        hits=[]
        for sheet,cells in sorted(sheets[road].items()):
            if not areas[sheet].intersects(roads[ref]):
                continue
            hits.append(areas[sheet])
            writer.writerow([road,ref,sheet,cells,base+'#page='+str(sheet+4),'Name and sheet extent'])
        remainder=roads[ref].difference(unary_union(hits))
        for sheet,frame in areas.items():
            if sheet not in sheets[road] and frame.intersection(remainder).length>0:
                hits.append(frame)
                writer.writerow([road,ref,sheet,'',base+'#page='+str(sheet+4),'Extent only, no exact index entry'])
        if not hits:
            writer.writerow([road,ref,'','',base,'No matching sheet extent'])

assert len(areas)==185 and all(poly.is_valid and poly.area>0 for poly in areas.values())
bounds={str(sheet):list(poly.exterior.coords)[:-1] for sheet,poly in areas.items()}
print(len(bounds),min(p.area for p in areas.values()),max(p.area for p in areas.values()))
Path('data/mt/lincoln-atlas.json').write_text(json.dumps(bounds,separators=(',',':'))+'\n')
