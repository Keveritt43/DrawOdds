"""Manual final pass. Area records never establish a motor vehicle corridor."""
import csv
import gzip
import json
import sys
from collections import Counter, defaultdict
from trust_sources import SOURCES
from merge_forest_roads import extract
from merge_local_roads import keys
from reconcile_county_roads import corridor,read_tile
from road_evidence import ROOT,metric,index_lines,sh,shape,mapping,np,supported


def merge(state):
    folder=ROOT/state.lower()
    manifest=json.loads((folder/'index.json').read_bytes())
    sources={k:url for k,url,*_ in SOURCES[state] if k!='bonner_maint'}
    added=defaultdict(list)
    stats=Counter()
    def add(g,p,cls):
        g=sh.set_precision(g.simplify(.000004),.000001)
        if g.is_empty:
            return
        p['accessClass']=cls
        stats[p['kind'],cls]+=1
        f=dict(type='Feature',geometry=mapping(g),properties=p)
        for key in keys(g,manifest['tileScale']):
            added[key].append(f)
    for k in sources:
        if k in ('bonner','lincoln_old','id_timber_area','id_timber_road'):
            continue
        for g,p in extract(state,k):
            if k=='fs_access':
                p['name']=p.pop('feature_name')
                p['RECORDING_NUMBER']=p.pop('recording_number')
                p.pop('restrictions')
            elif k=='mt_trust':
                assert p['Verified']=='YES' and p['Access_Type']=='Public Access - Eased Road'
                p['name']='Trust tract '+str(p['TractID'])
                p['RECORDING_NUMBER']=p.pop('DocNo')
            else:
                assert p['Status']=='Acquired'
                p['name']=p.pop('Project')
            g=sh.make_valid(g)
            if g.geom_type=='GeometryCollection':
                g=sh.union_all([part for part in sh.get_parts(g) if part.geom_type in ('Polygon','MultiPolygon')])
            assert g.geom_type in ('Polygon','MultiPolygon') and not g.is_empty
            add(g,p,-1)
    if state=='ID':
        for g,p in extract(state,'id_timber_area'):
            p['name']=p.pop('AgreementWith')
            add(sh.make_valid(g),p,-1)
        for g,p in extract(state,'id_timber_road'):
            p['name']=p.pop('Name')
            # IDFG designates public travel on these private roads by agreement.
            status=p['ACCESSSTAT']
            if status in ('Open','ATV Only','Closed'):
                add(g,p,0 if status=='Open' else -1)
    if state=='MT':
        refs=[g for g,p in extract(state,'lincoln') if p['Ownership']=='County' and not p['Access']]
        rows=[]
        for g,p in extract(state,'lincoln_old'):
            if (p['Ownership'] or '').strip().upper()!='COUNTY' or p['STATUS']!='OPEN':
                continue
            citation=(p['Rd_Petitio'] or '').strip()
            if not citation or citation.upper() in ('NONE','YES','NO') or not any(c.isdigit() for c in citation):
                continue
            p['name']=p.pop('STREET')
            rows.append((g,p))
    else:
        refs=[g for g,p in extract(state,'bonner_maint') if p['maint_by']=='Bonner County']
        rows=[]
        for g,p in extract(state,'bonner'):
            if p['owned_by'] in ('Bonner County','Private'):
                p['name']=p.pop('st_name_full')
                rows.append((g,p))
    roads=metric([g for g,p in rows])
    matched=supported(roads,index_lines(metric(refs)))
    groups=[[],[]]
    tiles={k for g,p in rows for k in keys(g,manifest['tileScale'])}
    seen=set()
    for key in tiles.intersection(manifest['tiles']):
        for f in read_tile(folder,key):
            p=f['properties']
            ident=p['kind'],p['source_id']
            if ident in seen or ident[0] in sources:
                continue
            seen.add(ident)
            if p['accessClass']==0:
                groups[0].append(shape(f['geometry']))
            elif p['accessClass']==2 or p.get('ownershipConflict') or ident[0] in ('dnrc_closure','fs_road','fs_trail'):
                groups[1].append(shape(f['geometry']))
    groups[1].extend(g for g,p in rows if p.get('owned_by')=='Private')
    threshold=np.minimum(25,sh.length(roads)*.5)
    public,veto=[corridor(roads,index_lines(metric(group)))>=threshold for group in groups]
    if state=='MT':
        from mt_local_match import ownership
        _,limited=ownership(index_lines)
        veto |= corridor(roads,limited)>=threshold
    for i,(g,p) in enumerate(rows):
        if p.get('owned_by')=='Private':
            if not public[i] and not matched[i]:
                add(g,p,2)
        elif matched[i] and not veto[i]:
            add(g,p,0)
    if state=='MT':
        with open('docs/lincoln-petitions.csv','w',encoding='utf8',newline='') as out:
            writer=csv.writer(out,lineterminator='\n')
            writer.writerow(['road','historical_record','petition_reference','date_or_note','recorded_width','screening_result'])
            for i,(g,p) in enumerate(rows):
                result='Restricted or disputed overlap' if veto[i] else ('County inventory match' if matched[i] else 'No full county inventory match')
                writer.writerow([p['name'],p['source_id'],p['Rd_Petitio'],p['Rd_Petit_1'],p['R_W_Width'],result])
    for key in sorted(set(manifest['tiles'])|added.keys()):
        file=folder/(key+'.json.gz')
        old=read_tile(folder,key) if file.exists() else []
        new=[r for r in old if r['properties']['kind'] not in sources]+added[key]
        if new!=old:
            payload=json.dumps(new,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
            file.write_bytes(gzip.compress(payload,compresslevel=6,mtime=0))
    manifest['tiles']=sorted(set(manifest['tiles'])|added.keys())
    manifest['sources'].update(sources)
    for k in sources:
        manifest['counts'][k]=sum(stats[k,i] for i in (-1,0,2))
    (folder/'index.json').write_text(json.dumps(manifest,separators=(',',':'))+'\n')
    print(state,'done',stats,flush=True)


if __name__=='__main__':
    for state in sys.argv[1:]:
        merge(state)
