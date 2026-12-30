"""Compare gap locations with actual centerlines. No inferred lines or travel permissions."""
from collections import defaultdict, Counter
import gzip
import json
import zipfile
from pathlib import Path
import shapefile
from shapely.ops import substring
from pyproj import Transformer
from road_evidence import metric, shape, sh, ROOT
from gap_land import locations
from fetch_hpms_west import CACHE, URL
from merge_hpms_west import candidate
from merge_local_roads import keys
from reconcile_county_roads import read_tile

OWNER={1:'state highway agency',2:'county highway agency',3:'town highway agency',
       4:'city highway agency',25:'local agency',26:'private',64:'U.S. Forest Service'}


def covers(part,span):
    if part.length<.8*span.length or not part.buffer(10).covers(span):
        return False
    a,b=[part.project(sh.Point(pt)) for pt in span.coords]
    if abs(a-b)<.8*span.length or abs(a-b)>1.25*span.length:
        return False
    return span.buffer(10).covers(substring(part,a,b))


def add_matches(hits,spans,geom,record):
    for part in sh.get_parts(geom):
        if part.geom_type!='LineString' or part.is_empty:
            continue
        for i in spans.query(part,predicate='dwithin',distance=10):
            if covers(part,spans.geometries[i]):
                hits[i].add(record)


def id_records(hits,spans):
    for index,field in [(12,'Ownership'),(5,'FacilityType'),(25,'ThroughLanes'),(21,'SurfaceType')]:
        data=json.loads(Path(f'out/gap-itd-{index}.json').read_bytes())
        for f in data:
            p=f['properties']
            if not f.get('geometry') or p['ToDate'] is not None or p['LocError']!='NO ERROR':
                continue
            add_matches(hits,spans,metric([shape(f['geometry'])])[0],
                        (field,str(p['OBJECTID']),p['RouteID'],str(p[field])))


def mt_records(hits,spans):
    with zipfile.ZipFile('out/mt-roads.zip') as z:
        crs=z.read('RoadCenterLine.prj').decode()
        for ext in ('shp','shx','dbf'):
            z.extract('RoadCenterLine.'+ext,'out/mt-ref')
    forward=Transformer.from_crs(crs,5070,always_xy=True)
    inverse=Transformer.from_crs(5070,crs,always_xy=True)
    mask=sh.STRtree(sh.transform(sh.buffer(spans.geometries,15),inverse.transform,interleaved=False))
    with shapefile.Reader('out/mt-ref/RoadCenterLine.shp',encoding='latin1') as roads:
        for g in roads.iterShapes():
            if not g.points or not len(mask.query(sh.box(*g.bbox))):
                continue
            p=roads.record(g.oid)
            if p.Expire:
                continue
            name=' '.join(filter(None,[p.St_Name,p.St_PosTyp]))
            projected=sh.transform(shape(g.__geo_interface__),forward.transform,interleaved=False)
            add_matches(hits,spans,projected,('MSDI',p.GlobalID,name,p.Ownership,p.RoadClass,p.Access))


def inventory(hits,spans,items,st):
    wgs=sh.STRtree([sh.LineString([(float(r['lon'+n]),float(r['lat'+n])) for n in '12']) for _,r,_ in items])
    archive=CACHE/st
    assert (archive/'ready').exists() and json.loads((archive/'index.json').read_bytes())['url']==URL
    for file in sorted(archive.glob('*.json.gz')):
        for f in json.loads(gzip.decompress(file.read_bytes())):
            p=f['properties']
            if not f.get('geometry') or not candidate(p,st):
                continue
            g=shape(f['geometry'])
            if len(wgs.query(g,predicate='dwithin',distance=.00022)):
                add_matches(hits,spans,metric([g])[0],('FHWA',str(p['OBJECTID']),p['ROUTE_ID'] or '',str(p['OWNERSHIP'])))
    folder=ROOT/st.lower()
    tiles={t for _,r,_ in items for t in keys(sh.LineString([(float(r['lon'+n]),float(r['lat'+n])) for n in '12']).buffer(.0003),4)}
    seen=set()
    for key in sorted(tiles):
        if not (folder/(key+'.json.gz')).exists():
            continue
        for f in read_tile(folder,key):
            p=f['properties']
            k=p['kind']
            if k not in ('mt_local','usgs_road','usgs_county','usgs_private','itd_road','ada_local','flathead','missoula','dnrc_closure','fs_road'):
                continue
            ref=(k,str(p['source_id']))
            if ref in seen:
                continue
            seen.add(ref)
            g=shape(f['geometry'])
            if not len(wgs.query(g,predicate='dwithin',distance=.00022)):
                continue
            add_matches(hits,spans,metric([g])[0],(*ref,p.get('ROUTE_ID') or p.get('RouteID') or p.get('id') or '',str(p['accessClass'])))


if __name__=='__main__':
    for st in ('MT','ID'):
        items=[v for v in locations() if v[1]['state']==st]
        spans=sh.STRtree([line for _,_,line in items])
        hits=defaultdict(set)
        (id_records if st=='ID' else mt_records)(hits,spans)
        print(st,Counter((v[0],v[3]) for matches in hits.values() for v in matches),flush=True)
        inventory(hits,spans,items,st)
        print(st,Counter(v[0] for matches in hits.values() for v in matches),flush=True)
        Path(f'out/gap-matches-{st}.json').write_text(json.dumps({key:sorted(hits[i]) for i,(key,r,span) in enumerate(items)}))
