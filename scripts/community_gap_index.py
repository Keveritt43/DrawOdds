"""Build a standalone ODbL lookup for the previously published OSM sections."""
import gzip
import json
from build_community_roads import ROOT
from fetch_gap_context import gaps
from review_gap_access import line_match, metric, shape, sh


def build():
    index = {}
    for state in ('ID','MT'):
        folder = ROOT / state.lower()
        meta = json.loads((folder/'index.json').read_bytes())
        features = {}
        for tile in meta['tiles']:
            for f in json.loads(gzip.decompress((folder/(tile+'.json.gz')).read_bytes())):
                p = f['properties']
                if p['kind']=='osm_match':
                    features[p['source_id'],p.get('part',0)] = shape(f['geometry'])
        ids = list(features)
        tree = sh.STRtree(metric(list(features.values())))
        for key,row,line,_ in gaps():
            if row['state']!=state:
                continue
            matches = {ids[i][0] for i in tree.query(line.buffer(10)) if line_match(tree.geometries[i],line)}
            if matches:
                assert len(matches)==1
                index[key] = matches.pop()
    notices = {k:meta[k] for k in ('attribution','license','snapshot','sources')}
    (ROOT/'gap-index.json').write_text(json.dumps(dict(notices, ways=index),indent=2)+'\n',
                                       encoding='utf8',newline='\n')


if __name__=='__main__':
    build()
