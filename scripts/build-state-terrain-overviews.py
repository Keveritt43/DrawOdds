"""Build downsampled statewide terrain and weather layers from published unit snapshots."""

import json
import math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys

sys.path.insert(0, str(Path("out/geodeps").resolve()))
from PIL import Image, ImageChops
from shapely import make_valid, set_precision
from shapely.geometry import mapping, shape
from shapely.ops import unary_union

STATES = {"id": "idaho", "co": "colorado", "wy": "wyoming", "mt": "montana",
          "ut": "utah", "wa": "washington", "nm": "newmexico", "or": "oregon",
          "nv": "nevada", "az": "arizona"}
OUTPUT = Path("public/state-terrain")
SIZE = 1280

def mercator(latitude):
    return math.asinh(math.tan(math.radians(latitude)))

def stretch(image, width, height):
    return image.resize((width, height), Image.Resampling.NEAREST)

def build(entry):
    code, folder = entry
    grids = json.loads(Path(f"data/{code}-fire-grid.json").read_bytes())
    unit_weather = Path(f"public/{folder}-visual")
    stations = {}
    drought = {}
    id_station = json.loads(Path("data/id-conditions.json").read_bytes())["units"] if code == "id" else {}
    west = min(grid["corners"][0][0] for grid in grids.values())
    north = max(grid["corners"][0][1] for grid in grids.values())
    east = max(grid["corners"][2][0] for grid in grids.values())
    south = min(grid["corners"][2][1] for grid in grids.values())
    top = mercator(north)
    scale = SIZE / max(east-west, math.degrees(top-mercator(south)))
    width = math.ceil((east-west)*scale)
    height = math.ceil(math.degrees(top-mercator(south))*scale)
    terrain = Image.new("RGB", (width,height))
    wildfire = Image.new("RGBA", (width,height))
    # Prefer smaller areas where the original agency units overlap.
    for unit, grid in sorted(grids.items(), key=lambda row: row[1]["width"]*row[1]["height"], reverse=True):
        (left, upper), _, (right, lower), _ = grid["corners"]
        x = round((left-west)*scale)
        y = round(math.degrees(top-mercator(upper))*scale)
        w = round((right-west)*scale)-x
        h = round(math.degrees(top-mercator(lower))*scale)-y
        if not w or not h:
            continue
        with Image.open(Path(f"public/{folder}-fire/{unit}.png")) as source:
            thumb = stretch(source.convert("RGB"),w,h)
            r,g,b = thumb.split()
            marked = ImageChops.lighter(ImageChops.lighter(r,g),b).point(lambda v:255 if v else 0)
            terrain.paste(thumb,(x,y),marked)
        with Image.open(unit_weather/f"{unit}.png") as source:
            thumb = stretch(source.convert("RGBA"),w,h)
            wildfire.paste(thumb,(x,y),thumb.getchannel("A").point(lambda v:255 if v else 0))
        weather = json.loads((unit_weather/f"{unit}.json").read_bytes())
        for feature in weather["drought"]["features"]:
            geom = make_valid(shape(feature["geometry"])).simplify(0.002, preserve_topology=True)
            geom = set_precision(geom,0.0001)
            if not geom.is_empty and geom.area:
                drought.setdefault(feature["properties"]["level"], []).append(geom)
        location = weather.get("station")
        snow = id_station.get(unit,{}).get("snow") if code == "id" else weather.get("snow")
        if not snow or not location:
            continue
        point = [location["longitude"],location["latitude"]]
        current = snow.get("current")
        percent = current.get("percent") if current else None
        stations[tuple(point)] = dict(type="Feature",geometry=dict(type="Point",coordinates=point),
            properties=dict(name=snow["station"],date=current.get("date") if current else None,
                            percent=percent if percent is not None else -1))
    path=OUTPUT/code
    path.mkdir(parents=True,exist_ok=True)
    terrain.save(path/"terrain.png",optimize=True)
    wildfire.save(path/"wildfire.png",optimize=True)
    feature_collection = lambda features: dict(type="FeatureCollection",features=features)
    weather = dict(drought=feature_collection([
        dict(type="Feature",properties=dict(level=level),geometry=mapping(unary_union(polygons)))
        for level,polygons in sorted(drought.items())
    ]), stations=feature_collection(list(stations.values())))
    (path/"weather.json").write_text(json.dumps(weather,separators=(",",":")),encoding="utf-8")
    # Account for the last partial pixel along the eastern and southern edges.
    east = west + width/scale
    south = math.degrees(math.atan(math.sinh(top-math.radians(height/scale))))
    dates = json.loads(Path('data/id-visual-meta.json' if code == 'id' else f'data/{code}-terrain-meta.json').read_bytes())
    (path/'snapshot.json').write_text(json.dumps({key:dates[key] for key in ('snapshot','fireCoverage','droughtDate')},
                                                separators=(',',':')),encoding='utf-8')
    print(code,len(grids),width,height,len(stations),flush=True)
    return code.upper(), [[west,north],[east,north],[east,south],[west,south]]

if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=4) as pool:
        corners = dict(pool.map(build, STATES.items()))
    (OUTPUT/"corners.json").write_text(json.dumps(corners,separators=(",",":")),encoding="utf-8")
