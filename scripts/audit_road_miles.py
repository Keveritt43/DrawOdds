"""Audit national road mileage against independent agency evidence, without summing overlapping agency layers."""
import csv
import json
import sys
from pathlib import Path
from road_evidence import records, metric, index_lines, nearby, sh, np, shape
import shapefile

LABELS = ["public_match", "private_match", "conflict", "signed_only", "private_code_only", "county_number_only", "unknown"]
MILE = 1609.344


def boundaries(state):
    for row in shapefile.Reader("out/road-county.zip").iterShapeRecords():
        if row.record.STUSPS == state:
            yield "county", row.record.NAME, shape(row.shape.__geo_interface__)
    if state == "CO":
        for row in json.loads(Path("out/road-co.json").read_bytes())["features"]:
            yield "unit", str(row["properties"]["GMUID"]), shape(row["geometry"])
    elif state == "ID":
        for row in json.loads(Path("out/road-id.json").read_bytes())["features"]:
            yield "unit", row["id"], shape(row["geometry"])
    else:
        for row in json.loads(Path(f"data/{state.lower()}/units.json").read_bytes())["units"]:
            yield "unit", ("A" if state == "MT" and row.get("species") == "antelope" else "") + row["name"], shape(row["geometry"])


def audit(state):
    labels, names, outlines = zip(*boundaries(state))
    assert set(n for label,n in zip(labels,names) if label=="unit") == set(json.loads(Path(f"data/{state.lower()}-fire-grid.json").read_bytes()))
    outlines = sh.make_valid(metric(outlines))
    sh.prepare(outlines)
    sums = np.zeros((len(outlines),len(LABELS)))
    sources = {0:[],2:[]}
    roads, classes = [], []
    for geo,p in records(state):
        if p["kind"] in ("usgs_road","usgs_county","usgs_private","usgs_highway"):
            roads.append(shape(geo))
            classes.append(p["accessClass"])
        elif p["accessClass"] in sources:
            sources[p["accessClass"]].append(shape(geo))
    print(state,len(roads),len(sources[0]),len(sources[2]),flush=True)
    pub,priv = [index_lines(metric(group)) for group in sources.values()]
    del sources
    for start in range(0,len(roads),25000):
        lines = sh.segmentize(metric(roads[start:start+25000]),60)
        parts, parent = sh.get_parts(lines, return_index=True)
        xy, ids = sh.get_coordinates(parts,return_index=True)
        use = ids[:-1] == ids[1:]
        a,b = xy[:-1][use],xy[1:][use]
        length = np.linalg.norm(a-b,axis=1)
        center = (a+b)/2
        points = sh.points(center)
        tree = sh.STRtree(points)
        default = np.array([3,6,4,5])[np.asarray(classes[start:start+25000])[parent[ids[:-1][use]]]]
        def matches(index):
            return (nearby(index,points,10) & nearby(index,sh.points(.9*a+.1*b),10)
                    & nearby(index,sh.points(.1*a+.9*b),10))
        public,private = matches(pub),matches(priv)
        category = np.select([(public & private) | (private & (default==3)) | (public & (default==4)),
                              public,private],[2,0,1],default)
        for i,outline in enumerate(outlines):
            idx = tree.query(outline,predicate="contains")
            sums[i] += np.bincount(category[idx],weights=length[idx],minlength=len(LABELS))
        print(state,start,flush=True)
    with open(f"docs/roads-{state.lower()}.csv","w",newline="") as f:
        w = csv.writer(f,lineterminator="\n")
        w.writerow(["state","area","name","sampled_miles",*LABELS])
        for label,name,result in sorted(zip(labels,names,sums),key=lambda r:r[:2]):
            w.writerow([state,label,name,*np.round(np.r_[result.sum(),result]/MILE,2)])


if __name__=="__main__":
    for state in sys.argv[1:]:
        audit(state)
