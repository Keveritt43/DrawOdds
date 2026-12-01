"""Index official USGS transportation road-segment archives for offline spatial queries.

Inputs are extracted Trans_RoadSegment shapefiles from the dated state Shape.zip.
The index contains only envelopes and source record numbers; no roads are inferred.
"""
import json, pathlib, sqlite3, tempfile
import shapefile
from shapely.geometry import LineString, mapping
from pyproj import Transformer

class RoadArchive:
    def __init__(self, root):
        self.root=pathlib.Path(root)
        self.paths=sorted(self.root.glob('Shape/Trans_RoadSegment*.shp'))
        if not self.paths: raise ValueError(('road shapefiles missing',str(root)))
        self.index=self.root/'roads-index.sqlite'
        if not self.index.exists():self._build()
        self.to_projected=Transformer.from_crs(4326,5070,always_xy=True)
    def _build(self):
        tmp=self.index.with_suffix('.building')
        if tmp.exists():tmp.unlink()
        with sqlite3.connect(tmp) as db:
            db.execute('CREATE VIRTUAL TABLE road_bbox USING rtree(id,minx,maxx,miny,maxy)')
            db.execute('CREATE TABLE metadata (name TEXT PRIMARY KEY, records INTEGER NOT NULL)')
            for part,path in enumerate(self.paths):
                rd=shapefile.Reader(shp=str(path),shx=str(path.with_suffix('.shx')))
                rows=[];count=0
                for i,sh in enumerate(rd.iterShapes()):
                    if not sh or not getattr(sh,'bbox',None):continue
                    x0,y0,x1,y1=sh.bbox;rows.append((part*10000000+i,x0,x1,y0,y1));count+=1
                    if len(rows)>=10000:db.executemany('INSERT INTO road_bbox VALUES (?,?,?,?,?)',rows);rows=[]
                if rows:db.executemany('INSERT INTO road_bbox VALUES (?,?,?,?,?)',rows)
                db.execute('INSERT INTO metadata VALUES (?,?)',(path.name,count));db.commit()
        db.close()
        tmp.replace(self.index)
    def query(self,bounds):
        x0,y0,x1,y1=bounds
        with sqlite3.connect(self.index) as db:
            ids=[r[0] for r in db.execute('SELECT id FROM road_bbox WHERE minx<=? AND maxx>=? AND miny<=? AND maxy>=?',(x1,x0,y1,y0))]
        readers=[shapefile.Reader(shp=str(p),shx=str(p.with_suffix('.shx'))) for p in self.paths]
        features=[]
        for ident in ids:
            part,index=divmod(ident,10000000);sh=readers[part].shape(index);pts=sh.points
            for a,b in zip(sh.parts,list(sh.parts[1:])+[len(pts)]):
                if b-a<2:continue
                xs,ys=self.to_projected.transform(*zip(*pts[a:b]))
                features.append({'type':'Feature','properties':{'roadId':ident},'geometry':mapping(LineString(zip(xs,ys)))})
        return features


def buffered_road_mask(lines,dimensions,transform,chunk_size=4000):
    """Rasterize the union in chunks to avoid materializing hundreds of thousands of buffers."""
    import numpy as np
    from rasterio.features import rasterize
    result=np.zeros(dimensions,dtype=bool)
    for start in range(0,len(lines),chunk_size):
        batch=lines[start:start+chunk_size]
        result |= rasterize(((mapping(line.buffer(1609.344)),1) for line in batch),out_shape=dimensions,transform=transform,dtype='uint8').astype(bool)
    return result
