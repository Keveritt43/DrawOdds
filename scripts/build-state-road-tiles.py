"""Build mobile road tiles and a verified-road index from the validated snapshots."""
import argparse
from collections import Counter, defaultdict
import gzip
import json
import math
from pathlib import Path
import sys

sys.path.insert(0, str(Path("out/geodeps").resolve()))
from shapely import make_valid, set_precision
from shapely.geometry import LineString, mapping, shape
import shapefile
from census_road_class import PublicLand, classify, contradicted, road_records, segment_paths
from fetch_state_road_sources import BOUNDS, CACHE, COMMON, SOURCES

# Quarter-degree tiles keep dense metro areas small enough for phones.
TILE_SCALE = 4
OUTPUT = Path("public/access-road-tiles")


def tile_keys(bounds):
    west, south, east, north = [math.floor(coord * TILE_SCALE) for coord in bounds]
    return [(x, y) for x in range(west, east + 1) for y in range(south, north + 1)]


def outside(box, bounds):
    return box[2] < bounds[0] or box[3] < bounds[1] or box[0] > bounds[2] or box[1] > bounds[3]


def parts(road):
    breaks = [*road.parts, len(road.points)]
    for part, (start, end) in enumerate(zip(breaks, breaks[1:])):
        if end - start > 1:
            yield part, LineString(road.points[start:end])


def archive_roads(state, bounds, verified):
    private = []
    for index, path in enumerate(segment_paths(state, "Road")):
        for row, road, record in road_records(path):
            if not road.points or outside(road.bbox, bounds):
                continue
            kind, access = classify(record)
            for part, line in parts(road):
                props = {"kind": kind, "source_id": f"{index}-{row}-{part}", "accessClass": access}
                if access != 1 and record["name"]:
                    props["name"] = record["name"]
                if kind == "usgs_private":
                    private.append((line, props))
                else:
                    yield line, props
    flags = contradicted([line for line, _ in private], PublicLand(state), verified)
    for (line, props), conflict in zip(private, flags):
        if conflict:
            props.update(kind="usgs_road", accessClass=1)
        yield line, props


def archive_trails(state, bounds):
    for index, path in enumerate(segment_paths(state, "Trail")):
        with shapefile.Reader(shp=str(path), shx=str(path.with_suffix(".shx"))) as reader:
            for row, road in enumerate(reader.iterShapes()):
                if road.points and not outside(road.bbox, bounds):
                    for part, line in parts(road):
                        yield line, {"kind": "usgs_trail", "source_id": f"{index}-{row}-{part}", "accessClass": 1}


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


def published_roads(state):
    """Reuse the agency records in the published tiles, without refetching them."""
    seen = set()
    for tile in sorted((OUTPUT / state.lower()).glob("*.json.gz")):
        for record in json.loads(gzip.decompress(tile.read_bytes())):
            props = record["properties"]
            key = props["kind"], props["source_id"]
            if not props["kind"].startswith("usgs_") and key not in seen:
                seen.add(key)
                yield shape(record["geometry"]), props


def build(state, reuse_agency=False):
    path = OUTPUT / state.lower()
    path.mkdir(parents=True, exist_ok=True)
    bounds = list(map(float, BOUNDS[state].split(",")))
    output = defaultdict(list)
    verified = []
    counts = Counter()

    def add(geometry, props, tolerance=0.000015, grid=0.000001):
        if geometry.geom_type in ("Polygon", "MultiPolygon"):
            geometry = make_valid(geometry)
        raw = set_precision(geometry.simplify(tolerance), grid)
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

    official = list(published_roads(state) if reuse_agency else official_roads(state))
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
    # Census positions are good to several meters, so a 4 m tolerance loses nothing
    # visible and roughly halves the download.
    agency_roads = [shape(geometry) for geometry in verified]
    for geometry, props in archive_roads(state, bounds, agency_roads):
        add(geometry, props, 0.00004, 0.00001)
    for geometry, props in archive_trails(state, bounds):
        add(geometry, props, 0.00004, 0.00001)

    for stale in path.glob("*.json.gz"):
        stale.unlink()
    tiles = []
    for (x, y), features in sorted(output.items()):
        key = f"{x}_{y}"
        tiles.append(key)
        data = json.dumps(features, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
        (path / f"{key}.json.gz").write_bytes(gzip.compress(data, compresslevel=6, mtime=0))
    sources = {kind: url for kind, url, *_ in [*COMMON, *SOURCES[state]]}
    sources["usgs_road"] = "https://www.usgs.gov/the-national-map-data-delivery/transportation"
    for kind in ("usgs_highway", "usgs_county", "usgs_private", "usgs_trail"):
        sources[kind] = sources["usgs_road"]
    manifest = {"tiles": tiles, "sources": sources, "counts": counts, "tileScale": TILE_SCALE}
    (path / "index.json").write_text(json.dumps(manifest, separators=(",", ":")) + "\n", encoding="utf-8")
    (CACHE / f"{state}-verified.json").write_text(json.dumps(verified, separators=(",", ":")), encoding="utf-8")
    print(state, len(tiles), len(verified), dict(counts), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("states", nargs="+", choices=SOURCES)
    parser.add_argument("--reuse-agency", action="store_true",
                        help="keep the agency records already in the published tiles")
    args = parser.parse_args()
    for state in args.states:
        build(state, args.reuse_agency)
