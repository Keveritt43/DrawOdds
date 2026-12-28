"""Build additional remote shading from the map’s verified public road records."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import sys
import gzip

sys.path.insert(0, str(Path("out/geodeps").resolve()))
import numpy as np
from PIL import Image
from pyproj import Transformer
from rasterio.control import GroundControlPoint
from rasterio.features import rasterize
from rasterio.transform import from_bounds, from_gcps
from rasterio.warp import reproject, Resampling
from scipy.ndimage import distance_transform_edt
from shapely.geometry import box, shape
import shapely
from shapely.strtree import STRtree

PILOTS = {
    "id": ("idaho", ["36","48","49","50","54"]),
    "wa": ("washington", ["328","329","334","340"]),
    "mt": ("montana", ["a620"]),
    # No unit pilots: these use the statewide verified roads only.
    "co": ("colorado", []), "wy": ("wyoming", []), "ut": ("utah", []), "nm": ("newmexico", []),
    "or": ("oregon", []), "nv": ("nevada", []), "az": ("arizona", []),
}
INPUT = Path("out/road-terrain")
OUTPUT = Path("public/road-terrain")
METERS_PER_MILE = 1609.344
SAMPLE_SPACING = 50
MERCATOR = Transformer.from_crs(4326, 3857, always_xy=True)

def read(path):
    return json.loads(Path(path).read_bytes())

def extent(corners, width, height):
    (west,north), _, (east,south), _ = corners
    left, bottom = MERCATOR.transform(west,south)
    right, top = MERCATOR.transform(east,north)
    return from_bounds(left,bottom,right,top,width,height)

def save_shade(mask, file):
    pixels = np.full((*mask.shape,4), (255,170,52,0), dtype=np.uint8)
    pixels[:,:,3] = np.where(mask, 160, 0)
    Image.fromarray(pixels).save(file, optimize=True)

def tile_roads(state):
    """Deduplicate buffered tile copies. Preserve legacy county handling until each state is rebuilt."""
    roads = {}
    for tile in sorted(Path(f"public/access-road-tiles/{state}").glob("*.json.gz")):
        for road in json.loads(gzip.decompress(tile.read_bytes())):
            props = road["properties"]
            if props["accessClass"] == 0 or (state in ("or","nv","az","nm") and props["accessClass"] == 3):
                roads[props["kind"], props["source_id"]] = shape(road["geometry"])
    return list(roads.values())

def road_geometries(code, units, target):
    # Idaho and Montana inventories stop at their pilot boundaries. Where Idaho
    # has neighboring pilot units, include their lines in distance calculations.
    ids = units if code == "id" else [target]
    return (shape(record) for unit in ids for record in read(INPUT/f"{code}-{unit}.json"))

def warp_mask(mask, source_transform, source_crs, target, target_transform, target_crs):
    output = np.zeros_like(target, dtype=np.uint8)
    reproject(np.asarray(mask,dtype=np.uint8),output,
              src_transform=source_transform,src_crs=source_crs,
              dst_transform=target_transform,dst_crs=target_crs,
              resampling=Resampling.nearest)
    return output

def green_dot_sources():
    for name, sheet in read("data/wa-green-dot-sheets.json").items():
        image = Path(f"public/washington-access/maps/{name}-green-2026.png")
        with Image.open(image) as rgba:
            alpha = np.asarray(rgba.getchannel("A")) > 127
            height,width = alpha.shape
        gcps = [GroundControlPoint(row=row,col=col,x=x,y=y)
                for (row,col), (x,y) in zip([(0,0),(0,width),(height,width),(height,0)],sheet["coordinates"])]
        xs, ys = zip(*sheet["coordinates"])
        yield box(min(xs),min(ys),max(xs),max(ys)), alpha, from_gcps(gcps)

def distance_bands(roads, fine_limit, coarse_limit, size=1024):
    """Bound EDT memory. The halo includes every road that could affect either cutoff."""
    height,width = roads.shape
    halo = math.ceil(coarse_limit/SAMPLE_SPACING)
    bands = np.zeros_like(roads,dtype=np.uint8)
    for y in range(0,height,size):
        for x in range(0,width,size):
            top,left = max(0,y-halo),max(0,x-halo)
            block = roads[top:y+size+halo,left:x+size+halo]
            if not block.any():
                continue
            distances = distance_transform_edt(block==0, sampling=SAMPLE_SPACING)
            interior = distances[y-top:y-top+size,x-left:x-left+size]
            bands[y:y+size,x:x+size] = (interior<=coarse_limit).astype(np.uint8)+(interior<=fine_limit)
            del interior,distances
    return bands

def build_unit(code, folder, target, grid, overview_transform, road_index, green_dot):
    corners = grid["corners"]
    (west,north), _, (east,south), _ = corners
    longitude = (west+east)/2
    local = f"EPSG:{32601+int((longitude+180)/6)}"
    projection = Transformer.from_crs(4326,local,always_xy=True)
    left,bottom,right,top = projection.transform_bounds(west,south,east,north,densify_pts=21)
    display_transform = extent(corners,grid["width"],grid["height"])
    # Keep the entire displayed cell outside the one-mile exclusion area.
    # Mercator pixel sizes overstate ground distances in the pilot states.
    sampling_margin = math.hypot(SAMPLE_SPACING,SAMPLE_SPACING) + (100 if code=="wa" else 10)
    fine_limit = METERS_PER_MILE + sampling_margin + math.hypot(display_transform.a,display_transform.e)/2
    coarse_limit = fine_limit + math.hypot(overview_transform.a,overview_transform.e)/2
    width = math.ceil((right-left+2*coarse_limit)/SAMPLE_SPACING)
    height = math.ceil((top-bottom+2*coarse_limit)/SAMPLE_SPACING)
    left -= coarse_limit
    bottom -= coarse_limit
    local_transform = from_bounds(left,bottom,left+width*SAMPLE_SPACING,bottom+height*SAMPLE_SPACING,width,height)
    nearby = box(west-0.07,south-0.05,east+0.07,north+0.05)
    segments = [road_index.geometries[index] for index in road_index.query(nearby, predicate="intersects")]
    local_roads = shapely.transform(np.array(segments,dtype=object),
        lambda xy: np.column_stack(projection.transform(xy[:,0],xy[:,1]))) if segments else []
    roads = rasterize(((g,1) for g in local_roads),
                      out_shape=(height,width), transform=local_transform,all_touched=True,dtype="uint8") \
        if segments else np.zeros((height,width),dtype=np.uint8)
    for bounds, alpha, source_transform in green_dot:
        if bounds.intersects(nearby):
            roads |= warp_mask(alpha,source_transform,"EPSG:4326",roads,local_transform,local)
    bands = distance_bands(roads,fine_limit,coarse_limit)
    del roads
    filename = target.upper() if code=="mt" else target
    terrain = np.asarray(Image.open(f"public/{folder}-fire/{filename}.png").convert("RGB"))
    if terrain.shape[:2] != (grid["height"],grid["width"]):
        raise ValueError(f"Terrain dimensions changed for {code} {target}")
    projected = warp_mask(bands,local_transform,local,terrain[:,:,0],display_transform,"EPSG:3857")
    near = projected == 2
    near_at_overview = projected > 0
    public = (terrain[:,:,0]&1)!=0
    remote = public & ((terrain[:,:,0]&2)!=0)
    # Blue keeps all of its original cells. Orange fills only the additional
    # ground that becomes potentially remote when using verified roads alone.
    candidates = public & ~remote
    return (candidates & ~near, candidates & ~near_at_overview, display_transform,
            int(remote.sum()), int((public&near).sum()))

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("states", nargs="*", choices=list(PILOTS), default=list(PILOTS))
    parser.add_argument("--manifest", type=Path, default=Path("data/road-terrain-coverage.json"))
    args = parser.parse_args()
    statewide_corners = read("public/state-terrain/corners.json")
    metadata_path = args.manifest
    metadata = read(metadata_path) if metadata_path.exists() else {}
    for code in args.states:
        folder, pilots = PILOTS[code]
        grids = read(f"data/{code}-fire-grid.json")
        statewide_roads = tile_roads(code)
        for unit in pilots:
            statewide_roads.extend(road_geometries(code, [unit], unit))
        road_index = STRtree([g for g in statewide_roads if not g.is_empty])
        green_dot = list(green_dot_sources()) if code == "wa" else []
        path=OUTPUT/code
        path.mkdir(parents=True,exist_ok=True)
        with Image.open(f"public/state-terrain/{code}/terrain.png") as base:
            overview = np.zeros((base.height,base.width),dtype=np.uint8)
            overview_transform=extent(statewide_corners[code.upper()],base.width,base.height)
        metadata[code.upper()]={}
        for unit, grid in grids.items():
            mask,coarse,geo,remote,protected = build_unit(
                code,folder,unit,grid,overview_transform,road_index,green_dot)
            target = unit
            filename=path/f"{target}.png"
            save_shade(mask,filename)
            overview |= warp_mask(coarse,geo,"EPSG:3857",overview,overview_transform,"EPSG:3857")
            metadata[code.upper()][target]={"additionalRemoteCells":int(mask.sum()),"originalRemoteCells":remote,
                "protectedRoadCells":protected,"sha256":hashlib.sha256(filename.read_bytes()).hexdigest()}
            print(code,unit,int(mask.sum()),protected,flush=True)
        save_shade(overview!=0,path/"state.png")
    metadata_path.write_text(json.dumps(metadata,indent=2)+"\n",encoding="utf-8")
    # The map only needs unit names; the counts and hashes stay out of the page bundle.
    metadata_path.with_name("road-terrain-units.json").write_text(
        json.dumps({state:list(units) for state,units in metadata.items()},separators=(",",":"))+"\n",encoding="utf-8")
