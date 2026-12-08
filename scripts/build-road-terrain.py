"""Build one-mile road proximity shading from the same records as the map legend."""

import hashlib
import json
import math
from pathlib import Path
import sys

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
from shapely.ops import transform

PILOTS = {
    "id": ("idaho", ["36","48","49","50","54"]),
    "wa": ("washington", ["328","329","334","340"]),
    "mt": ("montana", ["a620"]),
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

def save_hatch(mask, file, period):
    y, x = np.ogrid[:mask.shape[0], :mask.shape[1]]
    stripes = ((x+y) % period) < max(1,period//3)
    pixels = np.full((*mask.shape,4), (255,170,52,0), dtype=np.uint8)
    pixels[:,:,3] = np.where(mask & stripes, 230, 0)
    Image.fromarray(pixels).save(file, optimize=True)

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

def add_green_dot(roads, local, local_transform):
    sheets = read("data/wa-green-dot-sheets.json")
    for name, sheet in sheets.items():
        image = Path(f"public/washington-access/maps/{name}-green-2026.png")
        with Image.open(image) as rgba:
            alpha = np.asarray(rgba.getchannel("A")) > 127
            height,width = alpha.shape
        gcps = [GroundControlPoint(row=row,col=col,x=x,y=y)
                for (row,col), (x,y) in zip([(0,0),(0,width),(height,width),(height,0)],sheet["coordinates"])]
        roads |= warp_mask(alpha,from_gcps(gcps),"EPSG:4326",roads,local_transform,local)

def build_unit(code, folder, units, target, grid):
    corners = grid["corners"]
    (west,north), _, (east,south), _ = corners
    longitude = (west+east)/2
    local = f"EPSG:{32601+int((longitude+180)/6)}"
    projection = Transformer.from_crs(4326,local,always_xy=True)
    left,bottom,right,top = projection.transform_bounds(west,south,east,north,densify_pts=21)
    width = math.ceil((right-left+2*METERS_PER_MILE)/SAMPLE_SPACING)
    height = math.ceil((top-bottom+2*METERS_PER_MILE)/SAMPLE_SPACING)
    left -= METERS_PER_MILE
    bottom -= METERS_PER_MILE
    local_transform = from_bounds(left,bottom,left+width*SAMPLE_SPACING,bottom+height*SAMPLE_SPACING,width,height)
    nearby = box(west-0.04,south-0.025,east+0.04,north+0.025)
    roads = rasterize(((transform(projection.transform,g),1) for g in road_geometries(code,units,target)
                       if not g.is_empty and g.intersects(nearby)),
                      out_shape=(height,width), transform=local_transform,all_touched=True,dtype="uint8")
    if code == "wa":
        add_green_dot(roads,local,local_transform)
    if not roads.any():
        raise ValueError(f"No roads rasterized for {code} {target}")
    within = distance_transform_edt(roads == 0, sampling=SAMPLE_SPACING) <= METERS_PER_MILE
    filename = target.upper() if code=="mt" else target
    terrain = np.asarray(Image.open(f"public/{folder}-fire/{filename}.png").convert("RGB"))
    if terrain.shape[:2] != (grid["height"],grid["width"]):
        raise ValueError(f"Terrain dimensions changed for {code} {target}")
    raster_transform = extent(corners,grid["width"],grid["height"])
    on_grid = warp_mask(within,local_transform,local,terrain[:,:,0],raster_transform,"EPSG:3857")
    public = (terrain[:,:,0]&1)!=0
    mask = public & (on_grid!=0)
    remote = public & ((terrain[:,:,0]&2)!=0)
    if not mask.any():
        raise ValueError(f"No public road-proximity cells for {code} {target}")
    return mask, raster_transform, int(remote.sum()), int((remote&mask).sum())

if __name__ == "__main__":
    statewide_corners = read("public/state-terrain/corners.json")
    metadata = {}
    for code,(folder,units) in PILOTS.items():
        grids = read(f"data/{code}-fire-grid.json")
        path=OUTPUT/code
        path.mkdir(parents=True,exist_ok=True)
        with Image.open(f"public/state-terrain/{code}/terrain.png") as base:
            overview = np.zeros((base.height,base.width),dtype=np.uint8)
            overview_transform=extent(statewide_corners[code.upper()],base.width,base.height)
        metadata[code.upper()]={}
        for unit in units:
            mask,geo,remote,shared = build_unit(code,folder,units,unit,grids[unit.upper() if code=="mt" else unit])
            target = unit.upper() if code=="mt" else unit
            filename=path/f"{target}.png"
            save_hatch(mask,filename,8)
            overview |= warp_mask(mask,geo,"EPSG:3857",overview,overview_transform,"EPSG:3857")
            metadata[code.upper()][target]={"nearRoadCells":int(mask.sum()),"remoteCells":remote,
                "remoteAndNearRoadCells":shared,"sha256":hashlib.sha256(filename.read_bytes()).hexdigest()}
            print(code,unit,metadata[code.upper()][target],flush=True)
        save_hatch(overview!=0,path/"state.png",4)
    Path("data/road-terrain-coverage.json").write_text(json.dumps(metadata,indent=2)+"\n",encoding="utf-8")
