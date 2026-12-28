"""Desktop review only. Match verified endpoints against road and easement records."""
import csv
import json
from collections import Counter
from pathlib import Path
from road_evidence import CACHE, sh, shape, metric


def screen(state):
    with open('out/connectivity-'+state+'.csv',encoding='utf8') as f:
        rows=list(csv.DictReader(f))
    lines=[sh.LineString([(float(r['lon'+i]),float(r['lat'+i])) for i in '12']) for r in rows]
    projected=metric(lines)
    tree=sh.STRtree(lines)
    hits=[[] for _ in rows]
    for kind in ('fs_access','fs_admin','fs_basic','fs_closed_check','fs_road','fs_trail','id_timber_road','id_timber_area','id_legacy','mt_trust','easement_line','easement_area'):
        folder=CACHE/state/kind
        if not folder.exists():
            continue
        assert (folder/'ready').exists()
        for path in sorted(folder.glob('[0-9]*.json')):
            for feature in json.loads(path.read_bytes()):
                g=shape(feature['geometry'])
                idx=tree.query(g,predicate='dwithin',distance=.00020)
                if not len(idx):
                    continue
                a=metric([g])[0]
                if not a.is_valid:
                    a=sh.make_valid(a)
                p=feature['properties']
                for i in idx:
                    if any(rows[i]['source'+n]==kind and rows[i]['id'+n]==str(p['source_id']) for n in '12'):
                        continue
                    line=projected[i]
                    if a.distance(line.centroid)>10:
                        continue
                    mode=kind
                    if kind in ('fs_road','fs_trail'):
                        vehicle=any(str(p.get(k)).lower()=='open' for k in ('passengervehicle','highclearancevehicle'))
                        mode='full_vehicle' if vehicle else 'other_vehicle_or_unknown'
                    if kind=='fs_basic':
                        mode='inventory_'+str(p.get('openforuseto',''))
                    hits[i].append((mode,str(p['source_id']),a.buffer(5).covers(line)))
    for r,group in zip(rows,hits):
        modes={m for m,_,_ in group}
        decision='hold - no matched midpoint'
        if modes.intersection({'fs_access','id_timber_area','id_legacy','mt_trust','easement_line','easement_area'}):
            decision='hold - check recorded rights and limits'
        elif group:
            decision='hold - inventory or partial coverage only'
        if 'id_timber_road' in modes:
            decision='check timber agreement route'
        if 'full_vehicle' in modes:
            decision='hold - incomplete vehicle coverage'
        if any(m=='full_vehicle' and whole for m,_,whole in group):
            decision='review full vehicle match'
        if modes.intersection({'fs_admin','fs_closed_check','inventory_ADMIN','inventory_CLOSED','other_vehicle_or_unknown'}):
            decision='hold - travel conflict or uncertain vehicle type'
        yield [state,r['source1'],r['id1'],r['source2'],r['id2'],r['gap_m'],
               '|'.join(sorted(m+' '+key+(' full' if whole else '') for m,key,whole in group)),decision]


if __name__=='__main__':
    with open('out/forest-link-review.csv','w',encoding='utf8',newline='') as f:
        w=csv.writer(f,lineterminator='\n')
        w.writerow('state source1 id1 source2 id2 gap_m midpoint_evidence decision'.split())
        for state in ['ID','MT','WA']:
            rows=list(screen(state))
            w.writerows(rows)
            f.flush()
            print(state,len(rows),Counter(r[-1] for r in rows),flush=True)
