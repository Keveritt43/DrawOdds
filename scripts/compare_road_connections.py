"""Compare two road snapshots and distinguish continuous evidence from changed ends."""
import csv
import gzip
import io
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path
from road_evidence import metric, sh, shape, ROOT


def pairs(contents):
    results={}
    for r in csv.DictReader(io.StringIO(contents)):
        if r['state'] not in ('ID','MT'):
            continue
        key=(r['state'],*sorted((r['lon'+i],r['lat'+i]) for i in '12'))
        assert key not in results
        results[key]=r
    return results


def new_sections(base,state):
    folder=ROOT/state.lower()
    names=subprocess.check_output(['git','diff','--name-only',base,'--',str(folder)]).decode().splitlines()
    added={}
    with subprocess.Popen(['git','cat-file','--batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE) as proc:
        for name in names:
            if not name.endswith('.json.gz'):
                continue
            proc.stdin.write((base+':'+name+'\n').encode())
            proc.stdin.flush()
            info=proc.stdout.readline().split()
            old={}
            if info[-1]!=b'missing':
                previous=json.loads(gzip.decompress(proc.stdout.read(int(info[-1]))))
                assert proc.stdout.read(1)==b'\n'
                for f in previous:
                    p=f['properties']
                    key=p['kind'],p['source_id']
                    old.setdefault(key,[]).append(f)
            for f in json.loads(gzip.decompress(Path(name).read_bytes())):
                p=f['properties']
                key=p['kind'],p['source_id']
                if key in old:
                    old[key].remove(f)
                else:
                    assert p['accessClass']==0 and key[0] in ('itd_extra','achd_pave','hpms_local')
                    assert added.setdefault(key,f)==f
            assert not any(old.values()),name
        proc.stdin.close()
    print(state,Counter(k[0] for k in added))
    return list(added),sh.STRtree(metric([shape(f['geometry']) for f in added.values()]))


def match(gap,tree,keys):
    ids=tree.query(gap,predicate='dwithin',distance=10)
    if not len(ids):
        return 'changed endpoints',''
    parts=sh.get_parts(tree.geometries[ids])
    lines=sh.get_parts(sh.line_merge(sh.multilinestrings(parts)))
    result='partial or crossing'
    for line in lines:
        if line.buffer(10).covers(gap):
            result='continuous within 10 m'
            break
    return result,'|'.join(sorted('/'.join(keys[j]) for j in ids))


def compare(base):
    path='docs/road-gap-review.csv'
    old=pairs(subprocess.check_output(['git','show',base+':'+path]).decode('utf8'))
    new=pairs(Path(path).read_text(encoding='utf8'))
    with open('docs/id-mt-gap-changes.csv','w',encoding='utf8',newline='') as out:
        w=csv.writer(out,lineterminator='\n')
        w.writerow('state county lon1 lat1 lon2 lat2 meters near_public change nearby_new_records'.split())
        for state in ('ID','MT'):
            keys,tree=new_sections(base,state)
            stats=Counter()
            for key in sorted(set(old)^set(new)):
                if key[0]!=state:
                    continue
                r=old.get(key) or new[key]
                coords=[float(x) for pair in key[1:] for x in pair]
                gap=metric([sh.LineString([coords[:2],coords[2:]])])[0]
                result,records=match(gap,tree,keys) if key in old else ('new review pair','')
                public=int(r['public_samples'])>0
                stats[result,public]+=1
                w.writerow([state,r['county'],*coords,r['gap_m'],int(public),result,records])
            print(state,stats,flush=True)


if __name__=='__main__':
    compare(sys.argv[1])
