"""Prepare Washington agency boundaries and BLM land for terrain processing."""
import json, pathlib, sys
sys.path.insert(0, 'out/geodeps')
sys.path.insert(0, 'scripts')
from shapely import union_all, make_valid
from shapely.geometry import shape, mapping
from or_build_land import esri_polys, geojson
from wa_build_msg_land import unit_key

root = pathlib.Path('out/wa-terrain-sources')
root.mkdir(parents=True, exist_ok=True)
expected = set(json.loads(pathlib.Path('data/wa/land.json').read_text())['units'])
source = json.loads(pathlib.Path('data/wa/source/gmu-areas-2026.json').read_text())['layers']
groups = {}
for layer, key in [('gmu_5070', 'GMU_Num'), ('deer_areas_5070', 'DA_Id'), ('elk_areas_5070', 'EA_ID')]:
    for f in source[layer]['features']:
        p = f['properties']
        if layer == 'gmu_5070':
            if p.get('LndH2O_Ind') != 1 or p[key] < 100: continue
            name = str(p[key])
        else: name = ('DA' if layer == 'deer_areas_5070' else 'EA') + str(p[key])
        if name in expected: groups.setdefault(name, []).append(make_valid(shape(f['geometry'])))
reg = json.loads(pathlib.Path('data/wa/source/msg-regulation-2017-2026.json').read_text())
by_id = {f['attributes']['UnitID']: f for f in reg['units5070']}
for row in reg['regulation']:
    if row['LicenseYear'] != 2026 or row['UnitType'] == 'GMU': continue
    name = unit_key(row['UnitType'], row['UnitNumberTypeText'] or '')
    if name in expected and name not in groups:
        groups[name] = [make_valid(shape(geojson(esri_polys(by_id[row['UnitID']]['geometry']['rings']))))]
assert set(groups) == expected, (sorted(expected-set(groups)), sorted(set(groups)-expected))
units = [{'type':'Feature','properties':{'WA_KEY':name},'geometry':mapping(union_all(parts))} for name,parts in groups.items()]
land_source = json.loads(pathlib.Path(r'C:\Users\keato\Downloads\huntapp\wa\wa-land-access-5070.json').read_text())
land = []
for f in land_source['sma']['features']:
    p = esri_polys(f['rings'])
    if p: land.append({'type':'Feature','properties':f['attributes'],'geometry':geojson(p)})
for name, features in [('units', units), ('land', land)]:
    (root / (name + '.json')).write_text(json.dumps({'type':'FeatureCollection','features':features}), encoding='utf8')
print('Prepared', len(units), 'Washington areas and', len(land), 'land features')
