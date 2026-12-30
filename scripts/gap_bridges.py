"""Fetch 2026 National Bridge Inventory points for Idaho and Montana."""
import json
from pathlib import Path
import requests

BASE='https://www.fhwa.dot.gov/bridge/nbi/2026/GeoJSON/'
if __name__=='__main__':
    for state,expected in [('ID',4645),('MT',5253)]:
        path=Path('out')/(state+'26.geojson')
        response=requests.get(BASE+path.name,timeout=120)
        response.raise_for_status()
        data=json.loads(response.content)
        print(state,len(data['features']),len(response.content),flush=True)
        assert len(data['features'])==expected
        path.write_bytes(response.content)
