"""Recheck Idaho HPMS exceptions against ITD's active ownership, functional class and facility records."""
import json
from pathlib import Path
from id_agency_links import load
from road_evidence import mapping

if __name__=='__main__':
    names={r['ROUTE_ID'] for r in json.loads(Path('out/north-missing-ID.json').read_bytes())}
    data=[]
    for layer in load(names):
        data.append({key:[(code,oid,mapping(g)) for code,oid,g in rows] for key,rows in layer.items()})
        print(len(layer),flush=True)
    Path('out/north-itd.json').write_text(json.dumps(data))
