"""Independent raster eligibility checks and sampled distances to blue tile roads."""
from pathlib import Path
import json
import sys
from road_evidence import records, metric, index_lines, nearby, sh, np, shape
from pyproj import Transformer
from PIL import Image

def check(state):
    code = state.lower()
    name = {"ID":"idaho","WA":"washington","MT":"montana","CO":"colorado","WY":"wyoming",
            "UT":"utah","OR":"oregon","NV":"nevada","AZ":"arizona","NM":"newmexico"}[state]
    grids = json.loads(Path(f"data/{code}-fire-grid.json").read_bytes())
    roads = [shape(geo) for geo,p in records(state) if p["accessClass"] == 0]
    for file in Path("out/road-terrain").glob(code+"-*.json"):
        roads.extend(shape(g) for g in json.loads(file.read_bytes()))
    index = index_lines(metric(roads))
    rng = np.random.default_rng(49)
    merc = Transformer.from_crs(4326,3857,always_xy=True)
    project = Transformer.from_crs(3857,5070,always_xy=True)
    checked = pixels = 0
    for unit,grid in grids.items():
        (west,north), _, (east,south), _ = grid["corners"]
        left,top = merc.transform(west,north)
        right,bottom = merc.transform(east,south)
        alpha = np.asarray(Image.open(f"public/road-terrain/{code}/{unit}.png").getchannel("A"))>0
        terrain = np.asarray(Image.open(f"public/{name}-fire/{unit}.png").convert("RGB"))[:,:,0]
        assert not np.any(alpha & ((terrain & 3)!=1)), (state,unit)
        y,x = np.nonzero(alpha)
        pixels += len(x)
        sample = rng.choice(len(x),min(len(x),500),replace=False)
        xx = left+(x[sample]+.5)*(right-left)/alpha.shape[1]
        yy = top+(y[sample]+.5)*(bottom-top)/alpha.shape[0]
        hits = nearby(index,sh.points(*project.transform(xx,yy)),1609.344)
        assert not hits.any(), (state,unit,hits.sum())
        checked += len(sample)
    print(state,len(grids),pixels,checked,flush=True)

for state in sys.argv[1:]:
    check(state)
