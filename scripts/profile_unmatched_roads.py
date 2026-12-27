"""Manual diagnostic sample of unmatched national roads. Never used for access decisions."""
import sys
from collections import Counter
from audit_road_miles import records, metric, index_lines, nearby, sh, np, shape, MILE


def profile(state):
    rng = np.random.default_rng(340)
    agency, roads = [], []
    for geo,p in records(state):
        if p['kind'].startswith('usgs_'):
            if p['kind']=='usgs_road' and rng.integers(40)==0:
                roads.append(shape(geo))
        elif p['accessClass'] in (0,2):
            agency.append(shape(geo))
    index = index_lines(metric(agency))
    totals = Counter()
    for start in range(0,len(roads),1000):
        lines = sh.segmentize(metric(roads[start:start+1000]),60)
        xy, ids = sh.get_coordinates(lines,return_index=True)
        use = ids[:-1] == ids[1:]
        a,b = xy[:-1][use],xy[1:][use]
        length = np.linalg.norm(a-b,axis=1)/MILE
        points = [sh.points(t*a+(1-t)*b) for t in (.1,.5,.9)]
        remaining = np.ones(len(length),dtype=bool)
        for radius in (10,30,100):
            hit = np.logical_and.reduce([nearby(index,point,radius) for point in points])
            totals[radius] += length[hit & remaining].sum()
            remaining &= ~hit
        totals['beyond'] += length[remaining].sum()
    print(state,len(roads),{k:round(float(v),2) for k,v in totals.items()},flush=True)


if __name__=='__main__':
    for state in sys.argv[1:]:
        profile(state)
