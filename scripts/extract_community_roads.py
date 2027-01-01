"""Extract community road reports from Geofabrik state PBFs. Requires osmium 4.4."""
import json
from pathlib import Path

import osmium
from gap_land import locations, sh

CACHE = Path('out/osm33')
ROADS = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified',
         'residential', 'living_street', 'service', 'track', 'road',
         'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'}
BARRIERS = {'gate', 'lift_gate', 'swing_gate', 'chain', 'block', 'bollard', 'sally_port', 'yes'}
SKIP = {'driveway', 'parking_aisle', 'drive-through', 'alley', 'emergency_access'}
MODES = ('motorcar', 'motor_vehicle', 'vehicle', 'access')
LIMITS = {'private', 'no', 'permit', 'agricultural', 'forestry', 'destination', 'customers',
          'delivery', 'emergency', 'military', 'agricultural;forestry', 'forestry;agricultural'}


def restriction(tags):
    # More specific mode overrides general access. Keep conditional rules for manual review.
    for key in MODES:
        if tags.get(key + ':conditional'):
            return 'conditional'
        if key in tags:
            return tags[key] if tags[key] in LIMITS else None


def reports(tags):
    return {key: tags[key] for key in (*MODES, 'locked', 'seasonal', 'opening_hours',
            *(k + ':conditional' for k in (*MODES, 'locked'))) if key in tags}


class RoadReports(osmium.SimpleHandler):
    def __init__(self, state):
        super().__init__()
        self.nodes = {}
        self.used = set()
        self.ways = []
        self.nearby = []
        self.gaps = sh.STRtree([
            sh.LineString([(float(r['lon'+i]), float(r['lat'+i])) for i in '12']).buffer(.0005)
            for _, r, _ in locations() if r['state'] == state])

    def node(self, n):
        barrier = n.tags.get('barrier')
        if barrier in BARRIERS:
            self.nodes[n.id] = (n.lon, n.lat, dict(reports(n.tags), barrier=barrier))

    def way(self, w):
        if w.tags.get('highway') not in ROADS or w.tags.get('area') == 'yes' or len(w.nodes) < 2:
            return
        try:
            coords = [(n.lon, n.lat) for n in w.nodes]
        except osmium.InvalidLocationError:
            return
        if len(self.gaps.query(sh.LineString(coords))):
            self.nearby.append((w.id, coords, {k: w.tags[k] for k in ('highway', 'service') if k in w.tags}
                                | reports(w.tags)))
        if w.tags.get('service') in SKIP:
            return
        self.used.update(n.ref for n in w.nodes if n.ref in self.nodes)
        if restriction(w.tags):
            self.ways.append((w.id, coords, reports(w.tags)))


if __name__ == '__main__':
    for state, name in [('ID', 'idaho'), ('MT', 'montana')]:
        path = str(CACHE / (name + '.osm.pbf'))
        reader = osmium.io.Reader(path)
        date = reader.header().get('osmosis_replication_timestamp')
        reader.close()
        scan = RoadReports(state)
        scan.apply_file(path, locations=True, idx='flex_mem', filters=[osmium.filter.KeyFilter('barrier', 'highway')])
        print(state, date, len(scan.used), len(scan.ways), flush=True)
        (CACHE / (state + '.json')).write_text(json.dumps(dict(date=date, ways=scan.nearby)), encoding='utf8')
        data = dict(date=date, nodes={k: scan.nodes[k] for k in sorted(scan.used)}, ways=scan.ways)
        (CACHE / (state + '-limits.json')).write_text(json.dumps(data), encoding='utf8')
