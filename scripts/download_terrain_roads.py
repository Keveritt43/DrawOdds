"""Download and extract official USGS National Transportation Dataset road geometry.

Usage: python scripts/download_terrain_roads.py New_Mexico Arizona ...
"""
import hashlib, pathlib, sys, zipfile
import requests
root=pathlib.Path('out/state-road-archives');root.mkdir(parents=True,exist_ok=True)
for state in sys.argv[1:]:
    if state not in {'New_Mexico','Arizona','Oregon','Utah','Washington','Nevada','Idaho','Montana'}:raise ValueError(('unsupported state',state))
    url=f'https://prd-tnm.s3.amazonaws.com/StagedProducts/Tran/Shape/TRAN_{state}_State_Shape.zip'
    path=pathlib.Path('out/nm-national-transport.zip') if state=='New_Mexico' else root/f'{state}.zip'
    destination=pathlib.Path('out/nm-transport') if state=='New_Mexico' else root/state
    if not path.exists():
        temp=path.with_suffix('.download')
        with requests.get(url,stream=True,timeout=180) as response:
            response.raise_for_status()
            with temp.open('wb') as target:
                for chunk in response.iter_content(1024*1024):target.write(chunk)
        temp.replace(path)
    with zipfile.ZipFile(path) as archive:
        names=[n for n in archive.namelist() if ('Trans_RoadSegment' in n or 'Trans_TrailSegment' in n) and n.endswith(('.shp','.shx','.prj'))]
        if not names:raise ValueError((state,'road segments missing'))
        for name in names:archive.extract(name,destination)
    print(state,path.stat().st_size,hashlib.sha256(path.read_bytes()).hexdigest(),flush=True)
