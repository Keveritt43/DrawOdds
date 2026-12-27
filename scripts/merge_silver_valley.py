"""Manual import of the reviewed BLM Silver Valley 2026 Map 4. Requires PyMuPDF."""
import hashlib
import gzip
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import pymupdf
from pyproj import Transformer
from shapely.geometry import LineString, box

from merge_local_roads import keys
from reconcile_county_roads import read_tile, corridor
from road_evidence import ROOT, index_lines, shape, mapping, metric, sh, np

URL='https://www.blm.gov/sites/default/files/docs/2026-03/04%20Motorized%20Route%20Designation%20Silver%20Valley%20Map%202026%20Updated%20GEO12a_signed.pdf'
SHA='55c9efced93529b3734545101b69264d7ffdec21208456154ce37cf51c7c43bd'
KIND='id_silver_valley'


def paths(doc):
    page=doc[0]
    vp=doc.xref_get_key(page.xref,'VP')[1]
    def get(name):
        return np.fromstring(re.search('/'+name+r'\[([^\]]+)\]',vp).group(1),sep=' ')
    ll=get('GPTS').reshape(-1,2)
    x,y=Transformer.from_crs(4326,26911,always_xy=True).transform(ll[:,1],ll[:,0])
    a,b,c,d=get('BBox')
    xy=get('LPTS').reshape(-1,2)
    # PDF viewport uses bottom-left origin, drawing commands use top-left.
    matrix=np.c_[a+xy[:,0]*(c-a),page.rect.height-b-xy[:,1]*(d-b),np.ones(4)]
    coef=np.linalg.lstsq(matrix,np.c_[x,y],rcond=None)[0]
    error=abs(matrix@coef-np.c_[x,y]).max()
    if error>.3:
        raise ValueError('Map control points changed')
    lines=defaultdict(list)
    def add(points):
        if len(points)>1:
            lines[col].append(LineString(np.c_[points,np.ones(len(points))]@coef))
    for el in page.get_drawings():
        if el['layer']!='Travel Route Designation':
            continue
        col=round(el['color'][0],3)
        if col not in (.275,.989,.606):
            continue
        points=[]
        for op,start,end in el['items']:
            if op!='l':
                raise ValueError('Unexpected map path')
            if points and list(start)!=points[-1]:
                add(points)
                points=[]
            if not points:
                points.append(list(start))
            points.append(list(end))
        add(points)
    if {k:len(v) for k,v in lines.items()}!={.275:60,.989:80,.606:4}:
        raise ValueError('Unexpected route counts')
    return lines


def merge(pdf):
    if hashlib.sha256(pdf.read_bytes()).hexdigest()!=SHA:
        raise ValueError('Review new map legend and extent before use')
    with pymupdf.open(pdf) as doc:
        lines=paths(doc)
    convert=Transformer.from_crs(26911,4326,always_xy=True).transform
    roads=sh.transform(lines[.275],convert,interleaved=False)
    restricted=sh.transform(lines[.989]+lines[.606],convert,interleaved=False)
    folder=ROOT/'id'
    meta=json.loads((folder/'index.json').read_bytes())
    scale=meta['tileScale']
    region=set(keys(box(*sh.total_bounds(roads)).buffer(.005),scale))
    groups=defaultdict(dict)
    for key in sorted(region.intersection(meta['tiles'])):
        for row in read_tile(folder,key):
            p=row['properties']
            kind=p['kind']
            if kind==KIND:
                continue
            if p['accessClass']==2 or p.get('ownershipConflict') or kind=='blm_limited_road' or (kind=='blm_public_road' and p['accessClass']==-1) or p.get('ACCESSSTAT')=='Closed':
                group='blocked'
            elif p['accessClass']==0:
                group='verified'
            else:
                continue
            groups[group][kind,p['source_id']]=shape(row['geometry'])
    geom=metric(roads)
    length=sh.length(geom)
    blocked=corridor(geom,index_lines(metric([*restricted,*groups['blocked'].values()])))
    covered=corridor(geom,index_lines(metric(list(groups['verified'].values()))))
    added=defaultdict(list)
    count=0
    for i,g in enumerate(roads):
        if length[i]<25 or blocked[i]>0 or covered[i]>=.99*length[i]:
            continue
        props=dict(kind=KIND,source_id=f'SV4-{i+1}',accessClass=0,name='BLM Silver Valley · Map 4',
                   Designation='Designated route or easement for all motor vehicles year-round (2026). Check current signs and orders.')
        feature=dict(type='Feature',geometry=mapping(sh.set_precision(g,.000001)),properties=props)
        count+=1
        print(i+1,round(length[i]),round(covered[i]),round(blocked[i]))
        for key in keys(g,scale):
            added[key].append(feature)
    if not added or not added.keys()<=set(meta['tiles']):
        raise ValueError('Unexpected map extent')
    for key in sorted(region.intersection(meta['tiles'])):
        old=read_tile(folder,key)
        data=[r for r in old if r['properties']['kind']!=KIND]+added[key]
        if old!=data:
            payload=json.dumps(data,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
            (folder/(key+'.json.gz')).write_bytes(gzip.compress(payload,compresslevel=6,mtime=0))
    meta['sources'][KIND]=URL
    meta['counts'][KIND]=count
    (folder/'index.json').write_text(json.dumps(meta,separators=(',',':'))+'\n')
    print(count,'strokes added')


if __name__=='__main__':
    merge(Path(sys.argv[1]))
