"""Manual final pass after road_evidence.py. Do not infer vehicle rights from ownership alone."""
import gzip
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path
from road_evidence import ROOT, CACHE, metric, index_lines, nearby, supported, sh, shape, mapping, np
from fetch_state_road_sources import ITD, fetch_source, query

SPECS = {
    "WA": ("kittitas_log","https://gis.co.kittitas.wa.us/kcgis/rest/services/OpenData/Transportation/FeatureServer/0",
           "1=1","FULLNAME,ROADNBR,CENTERLINEID,OWNEDBY,MAINTBY,ROADCLASS"),
    "ID": ("itd_hpms",ITD+"/HPMS/MapServer/12","ToDate IS NULL AND Ownership IN (1,2,3,4,26)",
           "RouteID,Ownership,RouteSystemCode,LocError"),
    "MT": ("mt_travel","https://gis.mtmdt.us/server/rest/services/MDTGIS/Fuel_Tax/MapServer/3",
           "ROUTE_CATG='Road'","ROUTE_ID,ROUTE_NAME,COUNTY,CITY,SURF_TYPE"),
}
SMALL = {"MTC_ATV_UTV_SHARED","MTC_ATV_SHARED","MTC_ONLY","MTC_SHARED","MTC_ATV_ONLY","MTC_ATV_UTV_ONLY"}


def read_tile(folder,key):
    return json.loads(gzip.decompress((folder/(key+".json.gz")).read_bytes()))


def corridor(lines, tree):
    """Fraction of line length supported by short sections, ignoring point crossings."""
    parts, parent = sh.get_parts(lines,return_index=True)
    valid = sh.length(parts)>0
    xy,part = sh.get_coordinates(sh.segmentize(parts[valid],25),return_index=True)
    use = part[1:]==part[:-1]
    ids = parent[valid][part[1:][use]]
    length = np.linalg.norm(np.diff(xy,axis=0)[use],axis=1)
    hit = nearby(tree,sh.points(xy),10)
    covered = np.bincount(ids,weights=length*(hit[1:]&hit[:-1])[use],minlength=len(lines))
    return covered


def batches(state):
    base = CACHE/state/SPECS[state][0]
    meta=json.loads((base/"source.json").read_bytes())
    assert (base/"ready").exists() and meta["url"]==SPECS[state][1]
    seen=set()
    for file in sorted(base.glob("[0-9]*.json")):
        batch=json.loads(file.read_bytes())
        for f in batch:
            key=int(f["properties"]["source_id"])
            assert key not in seen
            seen.add(key)
        if batch:
            yield batch
    missing = set(meta["ids"])-seen
    if missing:
        # The downloader omits null geometries. Verify each omitted ID at source.
        result = query(meta["url"], objectIds=",".join(map(str,sorted(missing))),
                       outFields=meta["oid"], returnGeometry="true", outSR=4326, f="geojson")
        empty = {f["properties"][meta["oid"]] for f in result["features"] if not f.get("geometry")}
        assert empty == missing, (state,len(seen),len(meta["ids"]))
        print(state,len(empty),"confirmed null geometries",flush=True)


def reconcile(state):
    folder=ROOT/state.lower()
    manifest=json.loads((folder/"index.json").read_bytes())
    kind,url,*_=SPECS[state]
    rows={}
    for key in manifest["tiles"]:
        for r in read_tile(folder,key):
            p=r["properties"]
            k=p["kind"]
            if k==kind or k in ("usgs_road","usgs_trail","usgs_county","usgs_highway"):
                continue
            ident=(k,p["source_id"])
            if ident in rows:
                continue
            if p["accessClass"] in (0,2) or p.get("ownershipConflict") or k in ("dnrc_closure","dnr_closure"):
                rows[ident]=(r["geometry"],p)
    changes={}
    pilot_flags={}
    blue, veto, candidates=[],[],[]
    for ident,(g,p) in rows.items():
        k=ident[0]
        if k=="blm_public_road" and p.get("PLAN_ALLOW_MODE_TRNSPRT") in SMALL:
            changes[ident]={"accessClass":-1}
        elif k=="usgs_private":
            candidates.append((ident,shape(g)))
        elif p["accessClass"]==0:
            blue.append(shape(g))
        else:
            veto.append(shape(g))
            if k=="county_private" and state=="WA":
                candidates.append((ident,shape(g)))
    county_names={key[1]:p.get("FULLNAME") for key,(_,p) in rows.items() if key[0]=="county_private"}
    del rows
    public=index_lines(metric(blue))
    restricted=index_lines(metric(veto))
    if state=="MT":
        from mt_local_match import ownership
        local,limited=ownership(index_lines)
    extra=defaultdict(list)
    stats=Counter()
    for batch in batches(state):
        lines=[shape(r["geometry"]) for r in batch]
        geom=metric(lines)
        size=sh.length(geom)
        overlap=corridor(geom,public)
        conflict=corridor(geom,restricted)>=np.minimum(30,size*.5)
        if state=="MT":
            local_ok=supported(geom,local) & (corridor(geom,limited)<np.minimum(30,size*.5))
        for i,(line,r) in enumerate(zip(lines,batch)):
            p=r["properties"]
            if size[i]<1:
                continue
            if state=="ID":
                if p["LocError"]!="NO ERROR":
                    continue
                if p["Ownership"]==26:
                    # A privately owned right of way in HPMS may still carry public traffic.
                    continue
                if p["Ownership"] not in (1,2,3,4) or conflict[i]:
                    continue
                if overlap[i] >= size[i]*.99:
                    continue
            elif state=="MT":
                # Valid mileage alone is insufficient. Require MSDI public ownership too.
                if not local_ok[i] or conflict[i] or overlap[i]>=size[i]*.99:
                    continue
            else:
                # County log plus an independently published public-road corridor.
                if p["OWNEDBY"] not in ("KITTITAS COUNTY","ELLENSBURG","CLE ELUM","ROSLYN","KITTITAS","S CLE ELUM"):
                    continue
                if p["OWNEDBY"]!=p["MAINTBY"] or size[i]<25 or overlap[i]<size[i]*.995 or conflict[i]:
                    continue
            raw=sh.set_precision(line.simplify(.000015),.000001)
            if raw.is_empty:
                continue
            p["accessClass"]=0
            blue.append(raw)
            stats[kind]+=1
            r["geometry"]=mapping(raw)
            a,b,c,d=[math.floor(x*manifest["tileScale"]) for x in raw.bounds]
            for x in range(a,c+1):
                for y in range(b,d+1):
                    extra[f"{x}_{y}"].append(r)
    del public, restricted
    public=index_lines(metric(blue))
    for start in range(0,len(candidates),1500):
        chunk=candidates[start:start+1500]
        lines=metric([g for ident,g in chunk])
        for (ident,g),length,covered in zip(chunk,sh.length(lines),corridor(lines,public)):
            # Keep the original source and geometry, but retire a contradictory private
            # label only when nearly the whole record follows public agency geometry.
            if length>=30 and covered>=length*.95:
                changes[ident]={"accessClass":1,"ownershipConflict":True}
                stats[ident[0]]+=1
                if state=="WA" and ident[0]=="county_private":
                    pilot_flags[ident[1]]=county_names[ident[1]]
    for key in sorted(set(manifest["tiles"])|extra.keys()):
        file=folder/(key+".json.gz")
        data=read_tile(folder,key) if file.exists() else []
        dirty=bool(extra[key])
        for r in data:
            p=r["properties"]
            update=changes.get((p["kind"],p["source_id"]))
            if update:
                p.update(update)
                dirty=True
            elif p.pop("ownershipConflict",False):
                p["accessClass"]=2
                dirty=True
            if p["kind"]==kind:
                dirty=True
        if dirty:
            data=[r for r in data if r["properties"]["kind"]!=kind]+extra[key]
            payload=json.dumps(data,separators=(",",":"),ensure_ascii=False,allow_nan=False).encode()
            file.write_bytes(gzip.compress(payload,compresslevel=6,mtime=0))
    manifest["tiles"]=sorted(set(manifest["tiles"])|extra.keys())
    manifest["sources"][kind]=url
    manifest["counts"][kind]=stats[kind]
    (folder/"index.json").write_text(json.dumps(manifest,separators=(",",":"))+"\n")
    if state=="WA":
        Path("data/wa-road-ownership-conflicts.json").write_text(json.dumps(pilot_flags,sort_keys=True,indent=2)+"\n")
    print(state,stats,len(changes),flush=True)


if __name__=="__main__":
    for code in sys.argv[1:]:
        fetch_source(code,SPECS[code])
        reconcile(code)
