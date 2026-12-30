"""Check the FRA grade-crossing inventory and retry unclassified lands against national SMA."""
import json
from pathlib import Path
from gap_land import CACHE, SERVICES, locations, fetch
from fetch_state_road_sources import query

FRA='https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/NTAD_Railroad_Grade_Crossings/FeatureServer/0'
if __name__=='__main__':
    for st in ('ID','MT'):
        ids=sorted(query(FRA,where=f"StateAbbreviation='{st}'",returnIdsOnly='true',f='json')['objectIds'])
        assert ids
        features=[]
        for i in range(0,len(ids),500):
            fields='OBJECTID,CrossingID,StateAbbreviation,COUNTYNAME,STREET,HighwayName,CrossingType,CrossingPosition,CrossingPurpose,ReasonCode'
            data=query(FRA,objectIds=','.join(map(str,ids[i:i+500])),outFields=fields,outSR=4326,f='geojson',returnGeometry='true')
            features.extend(data['features'])
        assert sorted(f['properties']['OBJECTID'] for f in features)==ids
        print(st,len(ids),features[0],flush=True)
        Path(f'out/gap-rail-{st}.json').write_text(json.dumps(features))
    SERVICES['ID']=SERVICES['MT']
    for key,r,line in locations():
        if r['state']=='ID' and not json.loads((CACHE/(key+'.json')).read_bytes()):
            fetch(('fallback-'+key,r,line))
