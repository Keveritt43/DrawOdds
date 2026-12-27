"""Remove three reviewed ITD overlaps where Bannock explicitly reports no public access."""
import gzip
import json
import sys
from shapely.ops import substring
from road_evidence import ROOT, shape, mapping, metric, sh
from reconcile_county_roads import read_tile

# ITD route, name, Bannock ID and name, expected length of disputed suffix in meters.
CASES = {
    "03936AOH000": ("E Lower Rock Creek Rd", "7261", "Lower Rock Creek Road", 600),
    "03863AOH000": ("S Toler Rd", "3995", "Toler Road", 409),
    "03918AOH000": ("E Virginia Rd", "11929", "Yago Creek Trail", 120),
}


def trim(road, county, expected):
    line, private = metric([road, county])
    start = sh.Point(private.coords[0])
    offset = line.project(start)
    if offset < 5:
        offset = 0
    tail = substring(line, offset, line.length)
    if (abs(tail.length - expected) > 25 or start.distance(line) > 10
            or tail.difference(private.buffer(10)).length > 0.05 * tail.length
            or not private.buffer(15).covers(tail)):
        raise ValueError("Road endpoints changed, review county alignment")
    if offset == 0:
        return None
    # Retain the original coordinates except at the shared endpoint.
    return mapping(substring(road, 0, road.project(sh.Point(county.coords[0]))))


def run(write):
    folder = ROOT / "id"
    meta = json.loads((folder / "index.json").read_bytes())
    candidates = {}
    found = set()
    removed = set()
    for key in meta["tiles"]:
        rows = read_tile(folder, key)
        private = {p["source_id"]: row for row in rows
                   if (p := row["properties"])["kind"] == "bannock_private"}
        result = []
        changed = False
        for row in rows:
            p = row["properties"]
            rid = p.get("RouteID")
            if p["kind"] == "itd_road" and rid in CASES:
                name, sid, county_name, expected = CASES[rid]
                if sid not in private:
                    result.append(row)
                    continue
                record = private[sid]
                q = record["properties"]
                if (p["itdName"], p["accessClass"], q["FullName"], q["PublicAccess"],
                    q["Ownership"], q["LifeCycleStatus"], q["accessClass"]) != (
                        name, 0, county_name, "No", "Private", "Active", 2):
                    raise ValueError("Review changed agency record")
                g = shape(row["geometry"])
                if g.distance(shape(record["geometry"])) > .0003:
                    result.append(row)
                    continue
                clipped = trim(g, shape(record["geometry"]), expected)
                print(key, rid, name, round(metric([g])[0].length,1),
                      round(metric([shape(clipped)])[0].length,1) if clipped else 0)
                changed = True
                found.add(rid)
                if not clipped:
                    removed.add(p["source_id"])
                    continue
                row["geometry"] = clipped
            result.append(row)
        if changed:
            candidates[key] = result
    if found != set(CASES) or len(removed) != 1:
        raise ValueError("Review ITD coverage")
    if write:
        for key, result in candidates.items():
            data = json.dumps(result, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
            (folder / (key + ".json.gz")).write_bytes(gzip.compress(data, compresslevel=6, mtime=0))
        meta["counts"]["itd_road"] -= len(removed)
        (folder / "index.json").write_text(json.dumps(meta, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    run(sys.argv[1:] == ["--write"])
