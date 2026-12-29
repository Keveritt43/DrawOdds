"""Publish reproducible county and unit evidence totals. Never add overlapping areas."""
import csv
import json
from pathlib import Path
from census_road_class import STATES
from audit_road_miles import LABELS


def report(state):
    data=dict(state=state,county=[],unit=[])
    fields=['sampled_miles',*LABELS]
    with open(f'docs/roads-{state.lower()}.csv') as f:
        for row in csv.DictReader(f):
            assert row['state']==state
            values={key:float(row[key]) for key in fields}
            assert abs(sum(values[key] for key in LABELS)-values['sampled_miles'])<.05
            data[row['area']].append(dict(name=row['name'],**values))
    data['total']={k:round(sum(row[k] for row in data['county']),2) for k in fields}
    for group in ('county','unit'):
        assert len(data[group])==len({r['name'] for r in data[group]})>0
    return data


if __name__=='__main__':
    for state in sorted(STATES):
        data=report(state)
        print(state,len(data['county']),len(data['unit']),list(data['total'].values()))
        Path(f'public/road-facilities/{state.lower()}-coverage.json').write_text(
            json.dumps(data,separators=(',',':'))+'\n')
