"""Snapshot statewide official road inventories in resumable batches outside the repo."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path("out/geodeps").resolve()))
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

CACHE = Path("out/state-road-sources")
BOUNDS = {
    "ID": "-117.50,41.82,-110.85,49.19",
    "MT": "-116.30,44.21,-103.79,49.19",
    "WA": "-125.02,45.39,-116.69,49.20",
    # Terrain-map extents plus about five miles, for approach roads.
    "CO": "-109.30,36.80,-101.90,41.20",
    "WY": "-111.33,40.75,-103.75,45.30",
    "UT": "-115.42,36.25,-108.27,42.68",
    "NM": "-109.39,31.14,-102.72,37.19",
    "OR": "-124.92,41.62,-116.22,46.54",
    "NV": "-120.44,34.86,-113.70,42.26",
    "AZ": "-115.06,31.13,-108.79,37.25",
}
FS = "https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer"
BLM = "https://gis.blm.gov/arcgis/rest/services/transportation/BLM_Natl_GTLF_Public_Display/MapServer"
ITD = "https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse"
WSDOT = "https://data.wsdot.wa.gov/arcgis/rest/services/Shared"
MDT = "https://gis.mtmdt.us/server/rest/services/MDTGIS/State_Maintained_Routes/MapServer"
MAPLAND = "https://gis.blm.gov/natlprograms/rest/services/recreation/BLM_Natl_MapLand/MapServer"
BLAINE = "https://maps.blainecountyid.gov/server/rest/services/Road_Information_Map_V2/MapServer/10"
KITTITAS = "https://gis.co.kittitas.wa.us/kcgis/rest/services/COMPAS/TaxMap/MapServer"
COMMON = [
    ("fs_road", f"{FS}/4", "1=1", "id,name,seasonal,mvum_symbol_name,passengervehicle,passengervehicle_datesopen,highclearancevehicle,highclearancevehicle_datesopen"),
    ("fs_trail", f"{FS}/2", "1=1", "id,name,seasonal,mvum_symbol_name,passengervehicle,passengervehicle_datesopen,highclearancevehicle,highclearancevehicle_datesopen,atv,atv_datesopen,motorcycle,motorcycle_datesopen"),
    ("blm_public_road", f"{BLM}/0", "1=1", "ROUTE_PRMRY_NM,PLAN_OHV_ROUTE_DSGNTN,PLAN_ACCESS_RSTRCT,PLAN_SEASON_RSTRCT_CODE,PLAN_ALLOW_MODE_TRNSPRT"),
    ("blm_limited_road", f"{BLM}/1", "1=1", "ROUTE_PRMRY_NM,PLAN_OHV_ROUTE_DSGNTN,PLAN_ACCESS_RSTRCT,PLAN_SEASON_RSTRCT_CODE,PLAN_ALLOW_MODE_TRNSPRT"),
    ("easement_line", f"{MAPLAND}/0", "1=1", "FEATURE_NAME,RESTRICTIONS,RECORDING_NUMBER"),
    ("easement_area", f"{MAPLAND}/1", "1=1", "FEATURE_NAME,RESTRICTIONS,RECORDING_NUMBER"),
]
IDFG_ACCESS = "https://gisportal-idfg.idaho.gov/hosting/rest/services/Access/Access/MapServer"
FWP_ACCESS = "https://fwp-gis.mt.gov/arcgis/rest/services/wild/hpNewBMA_MIL/MapServer"
DNRC_ROADS = "https://gis.dnrc.mt.gov/arcgis/rest/services/DNRALL/Statewide_Roads/FeatureServer/2"
SOURCES = {
    "ID": [
        ("bannock_public", "https://maps.bannockcounty.us/server/rest/services/Roads/FeatureServer/3",
         "PublicAccess='Yes' AND LifeCycleStatus='Active' AND Vacated IS NULL", "FullName,PublicAccess,PublicAccessNotes,LifeCycleStatus"),
        ("bannock_private", "https://maps.bannockcounty.us/server/rest/services/Roads/FeatureServer/2",
         "PublicAccess='No' AND Ownership='Private' AND LifeCycleStatus='Active' AND Vacated IS NULL", "FullName,PublicAccess,Ownership,LifeCycleStatus"),
        ("ada_private", "https://services2.arcgis.com/dgGjZc6xAH5m5JyP/arcgis/rest/services/Road_Centerline/FeatureServer/19",
         "Private='Y' AND Unplatted='N'", "StrtConcat,Private,Unplatted"),
        ("ada_local", "https://services2.arcgis.com/dgGjZc6xAH5m5JyP/arcgis/rest/services/Road_Centerline/FeatureServer/19",
         "Private='N' AND Unplatted='N'", "StrtConcat,Private,Unplatted"),
        ("itd_highway", f"{ITD}/RoadNetwork_Primary/MapServer/6", "ToDate IS NULL", "RouteId,SHSNumber,Travelway,RoadType"),
        ("itd_road", f"{ITD}/LocalRoadInventory/MapServer/1", "1=1", "RouteID,RoadStatus,SurfaceType,IsLRI,LRI_Jurisdiction_Primary,LRI_Jurisdiction_Secondary"),
        ("county_private", BLAINE, "local_roadclass IN ('Private Road','Private Driveway')", "local_roadclass,maintby"),
        ("county_road", BLAINE, "maintby IN (1,2,3,4,5,6,7,8) AND local_roadclass NOT IN ('Private Road','Private Driveway') OR local_roadclass = 'Private Road with Public Access'", "local_roadclass,maintby"),
        ("access_yes", f"{IDFG_ACCESS}/1", "1=1", "NAME,ID,AccessBegin,AccessEnd,BigGame,Description"),
        ("access_agreement", f"{IDFG_ACCESS}/5", "1=1", "Name"),
    ],
    "MT": [
        ("mt_local", "https://gis.mtmdt.us/server/rest/services/MDTGIS/MT_Statewide_Routes/MapServer/0",
         "SYSTEM IN ('Off System','Urban') AND ROUTE_CATG='Road' AND SEASONAL IS NULL", "ROUTE_ID,ROUTE_NAME,SYSTEM,CITY,COUNTY"),
        *[(f"mdt_{i}", f"{MDT}/{i}", "1=1", "ROUTE_ID,ROUTE_NAME,SIGN_ROUTE,SYSTEM") for i in range(3)],
        ("mt_private", "https://gisservice.mt.gov/ArcGIS/rest/services/msdi_transportation_map_v1/MapServer/0",
         "UPPER(Ownership) = 'PRIVATE'", "St_Name,St_PosTyp,RoadClass,Ownership,Access,SurfaceType"),
        ("dnrc_closure", DNRC_ROADS, "Status = 'Closed to Motorized Use'", "RoadName,Status,Surface,Jurisdict,Source"),
        ("bma_point", f"{FWP_ACCESS}/1", "STATUS = 'Active'", "BMANUM,BMANAME,CLASS,PTYPE,REGION,STATUS,ENDDATE"),
        ("bma_route", f"{FWP_ACCESS}/2", "STATUS = 'Active'", "BMANUM,BMANAME,CLASS,PTYPE,REGION,STATUS,ENDDATE,PDFMAP"),
        ("bma_restricted", f"{FWP_ACCESS}/3", "1=1", "BMANUM,BMANAME,CLASS,PTYPE,REGION,STATUS,ENDDATE"),
        ("bma_closed", f"{FWP_ACCESS}/4", "1=1", "BMANUM,BMANAME,PTYPE,REGION,STATUS,PDFMAP"),
        ("bma_area", f"{FWP_ACCESS}/5", "1=1", "BMANUM,BMANAME,PTYPE,REGION,PDFMAP"),
    ],
    "WA": [
        ("skamania", "https://services3.arcgis.com/uKh72TYBlxpm42Cm/arcgis/rest/services/Skamania_County_Road_Centerlines_General_Purpose/FeatureServer/0",
         "RdPubPvt IN ('Public','Private')", "RdPubPvt,RdOwner,RdCntyNumb"),
        ("wa_dnr_public", "https://gis.dnr.wa.gov/site3/rest/services/Transportation/Public_Forest_Roads/FeatureServer/8",
         "ROAD_PUBLIC_ACCESS_LBL = 'Year-Round' AND ROAD_STATUS_LBL = 'Active'", "ROAD_NM,ROAD_NO,ROAD_PUBLIC_ACCESS_LBL,ROAD_STATUS_LBL"),
        *[(f"wsdot_state_{i}", f"{WSDOT}/WSDOTPublicRoads/MapServer/{i}", "1=1", "RouteID,StateRouteNumber,DISPLAY") for i in (1, 2, 3, 4)],
        ("wa_county_public", f"{WSDOT}/CRABRoutes/MapServer/0", "1=1", "RoadNumber,RouteIdentifier,LRSDate"),
        ("wsdot", f"{WSDOT}/WSDOTPublicRoads/MapServer/6", "1=1", "RoadName,Jurisdiction,CityName"),
        ("dnr_closure", "https://gis.dnr.wa.gov/site3/rest/services/Transportation/Public_Forest_Roads/FeatureServer/8",
         "ROAD_STATUS_LBL = 'Closed'", "ROAD_NM,ROAD_NO,ROAD_RESPONSIBILITY_LBL,ROAD_STATUS_LBL,ROAD_PUBLIC_ACCESS_LBL"),
        ("county_private", f"{KITTITAS}/18", "1=1", "FULLNAME,ROADCLASS,OWNEDBY,MAINTBY,ROADSURFACE"),
    ],
    # Federal designations only. Numbered routes and private-road codes come from
    # the national transportation archive (see census_road_class.py).
    **{state: [] for state in ("CO", "WY", "UT", "NM", "OR", "NV", "AZ")},
}


# Keep supplemental records separate so raw batches never bypass cross-checks.
EXTRA = {"ID": ["ada_private","ada_local","bannock_public","bannock_private"], "WA": ["skamania","wa_dnr_public"],
         "MT": ["mt_local"]}
SUPPLEMENTS = {state: [spec for spec in SOURCES[state] if spec[0] in kinds]
               for state, kinds in EXTRA.items()}
for state, kinds in EXTRA.items():
    SOURCES[state] = [spec for spec in SOURCES[state] if spec[0] not in kinds]


def query(url, **params):
    with requests.Session() as session:
        session.mount("https://", HTTPAdapter(max_retries=Retry(
            total=4, backoff_factor=0.75, status_forcelist=[429, 500, 502, 503, 504]
        )))
        # POST keeps batch IDs out of URL-length limits.
        if url.startswith("https://maps.bannockcounty.us/") or (
                url == ITD + "/HPMS/MapServer/12" and params.get("returnIdsOnly")):
            response = session.get(f"{url}/query", params=params, timeout=(20,90))
        else:
            response = session.post(f"{url}/query", data=params, timeout=(20, 90))
        response.raise_for_status()
        result = response.json()
    if "error" in result:
        raise ValueError((url, result["error"]))
    return result


def write(path, value):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(value, separators=(",", ":")), encoding="utf-8")
    temp.replace(path)


def fetch_source(state, spec):
    kind, url, where, fields = spec
    folder = CACHE / state / kind
    folder.mkdir(parents=True, exist_ok=True)
    index = folder / "source.json"
    if not index.exists():
        # ITD already scopes the ownership service to Idaho. Its full extent
        # spatial query times out. Use the same statewide ID list as the audit.
        extent = {} if kind == "itd_hpms" else dict(
            geometry=BOUNDS[state], geometryType="esriGeometryEnvelope",
            inSR=4326, spatialRel="esriSpatialRelIntersects")
        result = query(url, where=where, **extent, returnIdsOnly="true", f="json")
        ids = sorted(result["objectIds"] or [])
        if len(ids) != len(set(ids)):
            raise ValueError((state, kind, "duplicate source IDs"))
        write(index, {"url": url, "oid": result["objectIdFieldName"], "ids": ids, "fields": fields})
    meta = json.loads(index.read_bytes())
    ids, oid = meta["ids"], meta["oid"]
    print(state, kind, len(ids), flush=True)
    size = 100 if kind == "bannock_private" else 300

    def fetch_batch(offset):
        path = folder / f"{offset:07}.json"
        if path.exists():
            return
        pending = set(ids[offset:offset + size])
        features = []
        for _ in range(4):
            result = query(url, objectIds=",".join(map(str, sorted(pending))), outFields="*" if fields == "*" else f"{oid},{fields}",
                           returnGeometry="true", outSR=4326, f="geojson")
            for feature in result["features"]:
                props = feature["properties"]
                record_id = props.pop(oid)
                pending.remove(record_id)
                if feature.get("geometry"):
                    props.update(kind=kind, source_id=str(record_id))
                    features.append(feature)
            if not pending:
                write(path, features)
                return
        raise ValueError((state, kind, offset, "missing source IDs", sorted(pending)))

    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(fetch_batch, range(0, len(ids), size)))
    (folder / "ready").write_text(str(len(ids)), encoding="utf-8")
    print(state, kind, "complete", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("state", choices=SOURCES)
    parser.add_argument("kinds", nargs="*")
    args = parser.parse_args()
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = [pool.submit(fetch_source, args.state, spec) for spec in COMMON + SOURCES[args.state] + SUPPLEMENTS.get(args.state, [])
                   if not args.kinds or spec[0] in args.kinds]
        for future in futures:
            future.result()
