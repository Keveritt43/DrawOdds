"""Extract tappable route geometry from the checked L.T. Murray agency map."""
import hashlib
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path("out/geodeps").resolve()))
import pymupdf
from shapely.geometry import LineString, box

sheet = json.loads(Path("data/wa-green-dot-sheets.json").read_bytes())["murray"]
source = Path("out/wa-green-dot/murray-current.pdf")
if hashlib.sha256(source.read_bytes()).hexdigest() != sheet["sha256"]:
    raise ValueError("Review the new PDF edition and update its georeference first")
left, top, width, height = [value * 72 / 120 for value in sheet["crop"]]
viewport = box(left, top, left + width, top + height)


def position(x, y):
    u, v = (x-left)/width, (y-top)/height
    weights = [(1-u)*(1-v), u*(1-v), u*v, (1-u)*v]
    return [round(sum(w * p[i] for w, p in zip(weights, sheet["coordinates"])), 6) for i in (0, 1)]


def lines(drawing):
    path = []
    for verb, *args in drawing["items"]:
        if verb != "l":
            raise ValueError(f"Unexpected road command {verb}")
        a, b = (tuple(point) for point in args)
        if path and path[-1] != a:
            if len(set(path)) > 1:
                yield LineString(path)
            path = []
        if not path:
            path.append(a)
        path.append(b)
    if len(set(path)) > 1:
        yield LineString(path)


features = []
with pymupdf.open(source) as pdf:
    for drawing in pdf[0].get_drawings(extended=True):
        if drawing["type"] != "s":
            continue
        color = tuple(round(value, 2) for value in (drawing.get("color") or []))
        layer = drawing.get("layer")
        if layer == "DNR Green Jeep Trail":
            kind = "murray_jeep"
        elif layer == "DNR Green Dot Roads" and color == (0, 0.61, 0):
            kind = "murray_green"
        elif layer == "DNR Green Dot Roads" and color == (0.7, 0.7, 0.7):
            kind = "murray_public"
        else:
            continue
        for line in lines(drawing):
            clipped = line.intersection(viewport)
            for part in getattr(clipped, "geoms", [clipped]):
                if part.geom_type == "LineString" and part.length > 0:
                    coords = [position(*point) for point in part.coords]
                    if len(set(map(tuple, coords))) > 1:
                        features.append({"type": "Feature", "properties": {"kind": kind},
                                         "geometry": {"type": "LineString", "coordinates": coords}})
expected = {"murray_green", "murray_public", "murray_jeep"}
if {f["properties"]["kind"] for f in features} != expected:
    raise ValueError("Missing designation from reviewed PDF")
Path("public/washington-access/maps/murray-road-status.geojson").write_text(
    json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":")) + "\n",
    encoding="utf-8",
)
print(f"Extracted {len(features)} official road segments")
