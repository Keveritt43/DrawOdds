"""Resolve FWP point and restriction sheets from exact statewide BMA identities."""
from collections import defaultdict,Counter
import gzip,json,sys
from pathlib import Path


def identity(p):
    return p.get('REGION'),p.get('BMANUM'),p.get('BMANAME'),p.get('PTYPE')


def sheets(properties):
    links=defaultdict(set)
    for p in properties:
        if p['kind']=='bma_area' and all(identity(p)):
            links[identity(p)].add(p.get('PDFMAP'))
    return {key:next(iter(values)) for key,values in links.items() if len(values)==1 and None not in values}


def attach(p,links):
    if p['kind'] not in ('bma_point','bma_restricted'):
        return
    url=links.get(identity(p))
    if url:
        p['PDFMAP']=url
    else:
        p.pop('PDFMAP',None)


def reconcile(write=False):
    folder=Path('public/access-road-tiles/mt')
    files=[folder/(key+'.json.gz') for key in json.loads((folder/'index.json').read_bytes())['tiles']]
    def rows(file):
        return json.loads(gzip.decompress(file.read_bytes()))
    links=sheets(row['properties'] for file in files for row in rows(file))
    changes={}
    for file in files:
        data=rows(file)
        dirty=False
        for row in data:
            p=row['properties']
            old=p.get('PDFMAP')
            attach(p,links)
            if old!=p.get('PDFMAP'):
                dirty=True
                changes[p['kind'],p['source_id']]=('corrected' if p.get('PDFMAP') else 'withheld',identity(p))
        if dirty and write:
            raw=json.dumps(data,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
            file.write_bytes(gzip.compress(raw,compresslevel=6,mtime=0))
    print(Counter((k[0],v[0]) for k,v in changes.items()))
    print(sorted({v[1] for v in changes.values()}))
    pilot=json.loads(Path('public/montana-access/a620.geojson').read_bytes())
    for row in pilot['features']:
        p=row['properties']
        old=p.copy()
        attach(p,links)
        if old!=p:
            print('Pilot review',identity(p))


if __name__=='__main__':
    reconcile(sys.argv[1:]==['--write'])
