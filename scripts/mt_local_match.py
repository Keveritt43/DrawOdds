"""Montana State Library transportation framework, downloaded as out/mt-roads.zip."""
import zipfile
import shapefile
import shapely as sh
from shapely.geometry import shape
from pyproj import Transformer


def ownership(index_lines):
    with zipfile.ZipFile("out/mt-roads.zip") as z:
        projection = Transformer.from_crs(z.read("RoadCenterLine.prj").decode(),5070,always_xy=True)
        for ext in ["shp","shx","dbf"]:
            z.extract("RoadCenterLine."+ext,"out/mt-ref")
    groups = [[],[]]
    with shapefile.Reader("out/mt-ref/RoadCenterLine.shp",encoding="latin1") as roads:
        for row in roads.iterRecords(fields=["Ownership","Access"]):
            veto = row.Ownership == "Private" or bool(row.Access)
            if veto or row.Ownership in ("County","City","Public"):
                geo = roads.shape(row.oid)
                if geo.points:
                    groups[int(veto)].append(shape(geo.__geo_interface__))
    return [index_lines(sh.transform(group,projection.transform,interleaved=False)) for group in groups]
