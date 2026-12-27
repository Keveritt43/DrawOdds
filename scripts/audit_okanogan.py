"""Audit Okanogan dispatch geography separately. Dispatch codes do not establish access."""
import zipfile
import shapefile
from pyproj import Transformer
from merge_local_roads import keys
from reconcile_county_roads import corridor, read_tile
from road_evidence import ROOT, metric, index_lines, sh, shape, np


def review():
    source='out/okro.zip'
    with zipfile.ZipFile(source) as archive:
        project=Transformer.from_crs(archive.read('roads.prj').decode(),4326,always_xy=True)
    with shapefile.Reader(source) as streets:
        rows=[(shape(r.shape.__geo_interface__),r.record.rd_type) for r in streets.iterShapeRecords()
              if r.record.county=='OKANOGAN' and r.shape.points]
    roads=sh.transform([g for g,k in rows],project.transform,interleaved=False)
    agency=[]
    seen=set()
    for key in {t for g in roads for t in keys(g,4)}:
        if not (ROOT/'wa'/(key+'.json.gz')).exists():
            continue
        for f in read_tile(ROOT/'wa',key):
            p=f['properties']
            ident=p['kind'],p['source_id']
            if p['accessClass']==0 and not p['kind'].startswith('usgs_') and ident not in seen:
                seen.add(ident)
                agency.append(shape(f['geometry']))
    lines=metric(roads)
    length=sh.length(lines)
    covered=corridor(lines,index_lines(metric(agency)))
    for code in sorted({k for _,k in rows}):
        sel=np.asarray([k==code for _,k in rows])
        print(code or 'blank',int(sel.sum()),int((sel & (length>=25) & (covered>=.95*length)).sum()))


if __name__=='__main__':
    review()
