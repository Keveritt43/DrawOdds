"""Merge county/state supplements after matching against published road tiles."""
import gzip
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path
from fetch_state_road_sources import CACHE, SUPPLEMENTS
import numpy as np
import shapely as sh
from shapely.geometry import shape, mapping, Polygon
from pyproj import Transformer

ROOT = Path("public/access-road-tiles")
PROJECT = Transformer.from_crs(4326, 5070, always_xy=True)


def metric(lines):
    return sh.transform(np.asarray(lines, dtype=object), PROJECT.transform, interleaved=False)


def records(state):
    seen = set()
    folder = ROOT / state.lower()
    for key in json.loads((folder / "index.json").read_bytes())["tiles"]:
        for r in json.loads(gzip.decompress((folder / (key + ".json.gz")).read_bytes())):
            p = r["properties"]
            identity = p["kind"], p["source_id"]
            if identity not in seen:
                seen.add(identity)
                yield r["geometry"], p


def index_lines(lines):
    # Short segments prevent state-spanning highway bounding boxes from
    # forcing a distance calculation against an entire highway at each sample.
    parts = sh.get_parts(lines)
    xy, idx = sh.get_coordinates(parts, return_index=True)
    valid = idx[:-1] == idx[1:]
    return sh.STRtree(sh.linestrings(np.stack([xy[:-1][valid],xy[1:][valid]], axis=1)))


def nearby(tree, points, radius):
    hits = np.zeros(len(points), dtype=bool)
    if len(tree):
        hits[tree.query(points, predicate="dwithin", distance=radius)[0]] = True
    return hits


def supported(lines, tree):
    # Check both ends and intermediate bends, at most 30 m between samples.
    parts, parent = sh.get_parts(lines, return_index=True)
    valid = sh.length(parts) > 0
    xy, part = sh.get_coordinates(sh.segmentize(parts[valid], 30), return_index=True)
    idx = parent[valid][part]
    hits = nearby(tree, sh.points(xy), 10)
    return (np.bincount(idx[~hits], minlength=len(lines)) == 0) & (sh.length(lines) >= 25)


def supplement(state):
    folder = ROOT / state.lower()
    manifest = json.loads((folder / "index.json").read_bytes())
    scale = manifest["tileScale"]
    extra = {k: u for k, u, *_ in SUPPLEMENTS[state]}
    layers = defaultdict(list)
    for geo, p in records(state):
        k = p["kind"]
        if k in extra or k.startswith("usgs_"):
            continue
        if p["accessClass"] in (0, 2) or k in ("dnrc_closure","dnr_closure"):
            layers[0 if p["accessClass"] == 0 else 2].append(shape(geo))
    public, private = (index_lines(metric(layers[c])) for c in (0, 2))
    if state == "WA":
        sheets = sh.STRtree([Polygon(s["coordinates"]) for s in
            json.loads(Path("data/wa-green-dot-sheets.json").read_bytes()).values()])
    if state == "MT":
        from mt_local_match import ownership
        owned, restricted = ownership(index_lines)
    changes = defaultdict(list)
    counts = Counter()
    for k in extra:
        base = CACHE / state / k
        assert (base / "ready").exists()
        for path in sorted(base.glob("[0-9]*.json")):
            batch = json.loads(path.read_bytes())
            if not batch:
                continue
            lines = [shape(f["geometry"]) for f in batch]
            projected = metric(lines)
            pub, priv = supported(projected, public), supported(projected, private)
            if state == "MT":
                local = supported(projected, owned)
                limited = supported(projected, restricted)
            for i, (line, feature) in enumerate(zip(lines,batch)):
                p = feature["properties"]
                if k in ("ada_private","bannock_private") or p.get("RdPubPvt") == "Private":
                    cls = 1 if pub[i] else 2
                elif k == "bannock_public":
                    cls = 0 if p.get("PublicAccess") == "Yes" and not priv[i] else 1
                elif k == "ada_local":
                    cls = 0 if pub[i] and not priv[i] else 1
                elif k == "wa_dnr_public":
                    # A sheet footprint is only a veto, never proof of a closure.
                    cls = 1 if priv[i] or len(sheets.query(line,predicate="intersects")) else 0
                elif k == "skamania":
                    cls = 0 if p["RdPubPvt"] == "Public" and not priv[i] else 1
                elif k == "mt_local":
                    cls = 0 if local[i] and not (priv[i] or limited[i]) else 1
                else:
                    raise ValueError(k)
                raw = sh.set_precision(line.simplify(.000015), .000001)
                if raw.is_empty:
                    continue
                p["accessClass"] = cls
                counts[k, cls] += 1
                feature = dict(type="Feature", geometry=mapping(raw), properties=p)
                a,b,c,d = (math.floor(x*scale) for x in raw.bounds)
                for x in range(a,c+1):
                    for y in range(b,d+1):
                        changes[f"{x}_{y}"].append(feature)
    for key in set(manifest["tiles"]) | changes.keys():
        tile = folder / (key+".json.gz")
        old = json.loads(gzip.decompress(tile.read_bytes())) if tile.exists() else []
        rows = [r for r in old if r["properties"]["kind"] not in extra] + changes[key]
        if rows != old:
            payload = json.dumps(rows,separators=(",",":"),ensure_ascii=False,allow_nan=False).encode()
            tile.write_bytes(gzip.compress(payload,compresslevel=6,mtime=0))
    manifest["tiles"] = sorted(set(manifest["tiles"]) | changes.keys())
    manifest["sources"].update(extra)
    for k in extra:
        manifest["counts"][k] = sum(counts[k,i] for i in range(3))
    (folder/"index.json").write_text(json.dumps(manifest,separators=(",",":"))+"\n")
    print(state,counts,flush=True)


if __name__ == "__main__":
    for state in sys.argv[1:]:
        supplement(state)
