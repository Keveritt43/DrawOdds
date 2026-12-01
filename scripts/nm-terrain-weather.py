"""Cache dated national drought and New Mexico SNOTEL inputs for review."""
import hashlib, json, pathlib, sys
sys.path.insert(0,'out/geodeps')
import requests
root=pathlib.Path('out/nm-terrain-weather');root.mkdir(parents=True,exist_ok=True)
base='https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/'
sources=[('drought.zip','https://droughtmonitor.unl.edu/Data/shapefiles_r/usdm_20261124.zip',None),
 ('stations.json',base+'stations',{'stationTriplets':'*:NM:SNTL','returnStationElements':'false','activeOnly':'true'}),
 ('snow.json',base+'data',{'stationTriplets':'*:NM:SNTL','elements':'WTEQ','duration':'DAILY','beginDate':'2026-11-23','endDate':'2026-11-30','centralTendencyType':'MEDIAN','returnFlags':'true','returnSuspectData':'false'})]
for name,url,params in sources:
 path=root/name
 if not path.exists():
  response=requests.get(url,params=params,timeout=180);response.raise_for_status();content=response.content
  if name.endswith('.zip') and content[:2]!=b'PK':raise ValueError('Invalid drought archive')
  if name.endswith('.json') and not isinstance(json.loads(content),list):raise ValueError((name,'unexpected JSON'))
  path.write_bytes(content)
 print(name,len(path.read_bytes()),hashlib.sha256(path.read_bytes()).hexdigest(),flush=True)
