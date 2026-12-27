"""Manual export of fixed King County private-road signs. Never infer route geometry."""
import json
from pathlib import Path
import requests

URL = 'https://gismaps.kingcounty.gov/arcgis/rest/services/Roads/KingCo_Roads/MapServer/2'
if __name__ == '__main__':
    response = requests.get(URL + '/query', params=dict(
        f='json', where="UPPER(Description) LIKE '%PRIVATE%' AND Mobile='No'",
        outFields='SignID,Description,RoadName,Mobile', outSR=4326, returnGeometry='true',
    ),timeout=45)
    response.raise_for_status()
    data = response.json()
    if data.get('exceededTransferLimit'):
        raise ValueError('Incomplete sign inventory')
    rows = []
    for feature in data['features']:
        p = feature['attributes']
        desc = p['Description'].strip()
        if desc not in ('PRIVATE ROAD', 'PRIVATE ROAD (PLACARD)', 'PRIVATE DRIVEWAY'):
            continue
        g = feature['geometry']
        assert p['Mobile'] == 'No' and -123 < g['x'] < -120 and 46 < g['y'] < 49
        rows.append(dict(id=p['SignID'], sign=desc, street=p['RoadName'] or '',
                         lng=round(g['x'],6), lat=round(g['y'],6)))
    assert rows and len({r['id'] for r in rows}) == len(rows)
    print(len(rows))
    Path('data/king-private-signs.json').write_text(json.dumps(sorted(rows,key=lambda r:r['id']),indent=2)+'\n')
