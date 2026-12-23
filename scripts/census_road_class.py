"""Classify USGS National Transportation Dataset roads by the evidence they carry.

The national road file is mostly Census TIGER/Line. Its route numbers and feature
codes were previously discarded, which left almost every road "unknown":

  usgs_highway  accessClass 0  signed Interstate, U.S. or state route
  usgs_county   accessClass 3  numbered county road (likely public, not agency-verified)
  usgs_private  accessClass 2  Census code S1740, private road for service vehicles
  usgs_road     accessClass 1  everything else: access unknown

S1740 is a Census mapping code, not a legal finding. A segment keeps it only when
nothing contradicts it: no route number, no county number, not mostly on
public-managed land and not on top of an agency-verified public road. See
docs/road-access-confidence.md for the backtest.
"""
import json
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path("out/geodeps").resolve()))
import numpy as np
from PIL import Image
from pyproj import Transformer
import shapefile
import shapely

# USGS archive folder and terrain-mask folder for each state.
STATES = {
    "ID": ("Idaho", "idaho"), "MT": ("Montana", "montana"), "WA": ("Washington", "washington"),
    "CO": ("Colorado", "colorado"), "WY": ("Wyoming", "wyoming"), "UT": ("Utah", "utah"),
    "NM": ("New_Mexico", "newmexico"), "OR": ("Oregon", "oregon"), "NV": ("Nevada", "nevada"),
    "AZ": ("Arizona", "arizona"),
}
ARCHIVES = Path("out/state-road-archives")
COUNTY_ROAD = re.compile(
    r"^(?:(?:[nsew] )?co(?:unty)?|cr|[a-z ]+ county)\.?[ -]*(?:rd|road|hwy|highway|route|rte)?\.?[ -]*\d", re.I)
ROUTE_FIELDS = ("interstate", "us_route", "state_rout")
MATCH_METERS = 12
QUARTERS = (0.25, 0.5, 0.75)
MERCATOR = Transformer.from_crs(4326, 3857, always_xy=True)
EQUAL_AREA = Transformer.from_crs(4326, 5070, always_xy=True)


def classify(record):
    """Return (kind, accessClass) from the attributes alone."""
    if any((record.get(field) or "").strip() for field in ROUTE_FIELDS):
        return "usgs_highway", 0
    if COUNTY_ROAD.match((record.get("name") or "").strip()) or (record.get("county_rou") or "").strip():
        return "usgs_county", 3
    if record.get("mtfcc_code") == "S1740":
        return "usgs_private", 2
    return "usgs_road", 1


def segment_paths(state, layer):
    paths = sorted((ARCHIVES / STATES[state][0] / "Shape").glob(f"Trans_{layer}Segment*.shp"))
    if not paths:
        raise ValueError(f"Missing national transportation snapshot for {state}")
    return paths


def road_records(path):
    """Yield (row, shape, attributes). The road files are Latin-1."""
    fields = [*ROUTE_FIELDS, "county_rou", "mtfcc_code", "name"]
    with shapefile.Reader(str(path.with_suffix(".dbf")), encoding="latin-1") as table, \
            shapefile.Reader(shp=str(path), shx=str(path.with_suffix(".shx"))) as shapes:
        if len(table) != len(shapes):
            raise ValueError(f"Attribute and geometry counts differ in {path}")
        for row, (record, road) in enumerate(zip(table.iterRecords(fields=fields), shapes.iterShapes())):
            yield row, road, record.as_dict()


class PublicLand:
    """Look up the published unit terrain masks (red channel, bit 1 = public-managed)."""

    def __init__(self, state):
        folder = Path(f"public/{STATES[state][1]}-fire")
        self.masks = []
        for unit, grid in json.loads(Path(f"data/{state.lower()}-fire-grid.json").read_bytes()).items():
            (west, north), _, (east, south), _ = grid["corners"]
            left, top = MERCATOR.transform(west, north)
            right, bottom = MERCATOR.transform(east, south)
            with Image.open(folder / f"{unit}.png") as image:
                mask = (np.asarray(image.convert("RGB"))[:, :, 0] & 1).astype(bool)
            self.masks.append((left, bottom, right, top, mask))

    def contains(self, lon, lat):
        x, y = MERCATOR.transform(lon, lat)
        result = np.zeros(len(x), dtype=bool)
        for left, bottom, right, top, mask in self.masks:
            inside = np.flatnonzero((x > left) & (x < right) & (y > bottom) & (y < top))
            if len(inside):
                height, width = mask.shape
                cols = ((x[inside] - left) / (right - left) * width).astype(int)
                rows = ((top - y[inside]) / (top - bottom) * height).astype(int)
                result[inside] |= mask[rows, cols]
        return result


def project(geometries):
    return shapely.transform(np.asarray(geometries, dtype=object),
                             lambda xy: np.column_stack(EQUAL_AREA.transform(xy[:, 0], xy[:, 1])))


def contradicted(lines, public_land, verified):
    """Flag private-coded lines that other evidence contradicts."""
    if not len(lines):
        return np.zeros(0, dtype=bool)
    lines = np.asarray(lines, dtype=object)
    on_public = np.zeros(len(lines), dtype=int)
    on_verified = np.zeros(len(lines), dtype=int)
    projected = project(lines)
    tree = shapely.STRtree(project(verified)) if len(verified) else None
    for quarter in QUARTERS:
        points = shapely.line_interpolate_point(lines, quarter, normalized=True)
        on_public += public_land.contains(shapely.get_x(points), shapely.get_y(points))
        if tree is not None:
            matches, _ = tree.query(shapely.line_interpolate_point(projected, quarter, normalized=True),
                                    predicate="dwithin", distance=MATCH_METERS)
            on_verified[np.unique(matches)] += 1
    return (on_public >= 2) | (on_verified == len(QUARTERS))
