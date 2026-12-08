"""Build mobile road tiles and a verified-road index from the validated snapshots."""
from collections import Counter, defaultdict
import gzip
import json
import math
from pathlib import Path
import sys

sys.path.insert(0, str(Path("out/geodeps").resolve()))
import shapefile
from shapely import make_valid, set_precision
from shapely.geometry import LineString, mapping, shape
from fetch_state_road_sources import BOUNDS, CACHE, COMMON, SOURCES

FOLDERS = {"ID": "Idaho", "MT": "Montana", "WA": "Washington"}
TILE_SCALE = 2
OUTPUT = Path("public/access-road-tiles")


def tile_keys(bounds):
    west, south, east, north = [math.floor(coord * TILE_SCALE) for coord in bounds]
    return [(x, y) for x in range(west, east + 1) for y in range(south, north + 1)]


def archive_roads(state, bounds, layer):
    folder = Path("out/state-road-archives") / FOLDERS[state] / "Shape"
    paths = sorted(folder.glob(f"Trans_{layer}Segment*.shp"))
    if not paths:
        raise ValueError(f"Missing national transportation snapshot for {state}")
    for index, path in enumerate(paths):
        with shapefile.Reader(shp=str(path), shx=str(path.with_suffix(".shx"))) as reader:
            for row, road in enumerate(reader.iterShapes()):
                if not road.points:
                    continue
                west, south, east, north = road.bbox
                if east < bounds[0] or north < bounds[1] or west > bounds[2] or south > bounds[3]:
                    continue
                breaks = list(road.parts) + [len(road.points)]
                for part, (start, end) in enumerate(zip(breaks, breaks[1:])):
                    if end - start > 1:
                        yield LineString(road.points[start:end]), {
                            "kind": "usgs_"+layer.lower(), "source_id": f"{index}-{row}-{part}", "accessClass": 1,
                        }


def official_roads(state):
    for kind, url, *_ in [*COMMON, *SOURCES[state]]:
        folder = CACHE / state / kind
        if not (folder / "ready").exists():
            raise ValueError(f"Missing complete source {state} {kind}")
        for batch in sorted(folder.glob("[0-9]*.json")):
            for record in json.loads(batch.read_bytes()):
                props = {key: value for key, value in record["properties"].items() if value is not None}
                if "accessClass" not in props:
                    raise ValueError(f"Missing access classification for {state} {kind}")
                yield shape(record["geometry"]), props


def build(state):
    path = OUTPUT / state.lower()
    path.mkdir(parents=True, exist_ok=True)
    bounds = list(map(float, BOUNDS[state].split(",")))
    output = defaultdict(list)
    verified = []
    counts = Counter()

    def add(geometry, props):
        if geometry.geom_type in ("Polygon", "MultiPolygon"):
            geometry = make_valid(geometry)
        raw = set_precision(geometry.simplify(0.000015), 0.000001)
        if raw.is_empty:
            return
        counts[props["kind"]] += 1
        if props["accessClass"] == 0:
            verified.append(mapping(geometry))
        # Each feature stays intact across tile seams. Its stable ID deduplicates
        # it when the map joins adjacent tiles.
        line = {"type": "Feature", "geometry": mapping(raw), "properties": props}
        for key in tile_keys(raw.bounds):
            output[key].append(line)

    official = list(official_roads(state))
    # Link points and restrictions by agency region and BMA number. A property
    # name can occur in multiple regions.
    bma_pdfs = {(p.get("REGION"),p.get("BMANUM")):p["PDFMAP"] for _, p in official
                if p["kind"]=="bma_area" and p.get("PDFMAP")}
    for geometry, props in official:
        if props["kind"].startswith("bma_") and not props.get("PDFMAP"):
            pdf = bma_pdfs.get((props.get("REGION"),props.get("BMANUM")))
            if pdf:
                props["PDFMAP"] = pdf
        if props["kind"].startswith("access_"):
            props = {key:value for key,value in props.items() if key in
                     ("NAME","Name","ID","AccessBegin","AccessEnd","BigGame","Description","kind","source_id","accessClass")}
        add(geometry, props)
    for layer in ["Road","Trail"]:
        for geometry, props in archive_roads(state, bounds, layer):
            add(geometry, props)

    tiles = []
    for (x, y), features in sorted(output.items()):
        key = f"{x}_{y}"
        tiles.append(key)
        data = json.dumps(features, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
        (path / f"{key}.json.gz").write_bytes(gzip.compress(data, compresslevel=6, mtime=0))
    sources = {kind: url for kind, url, *_ in [*COMMON, *SOURCES[state]]}
    sources["usgs_road"] = "https://www.usgs.gov/the-national-map-data-delivery/transportation"
    sources["usgs_trail"] = sources["usgs_road"]
    manifest = {"tiles": tiles, "sources": sources, "counts": counts, "tileScale": TILE_SCALE}
    (path / "index.json").write_text(json.dumps(manifest, separators=(",", ":")) + "\n", encoding="utf-8")
    (CACHE / f"{state}-verified.json").write_text(json.dumps(verified, separators=(",", ":")), encoding="utf-8")
    print(state, len(tiles), len(verified), dict(counts), flush=True)


if __name__ == "__main__":
    for state in sys.argv[1:]:
        build(state)
