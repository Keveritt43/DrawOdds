"""Verify the reviewed NAIP exports and project road ends into each photo."""
import argparse
import csv
import hashlib
import json
import math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from pyproj import Transformer

CACHE = Path('public/road-photos')
SERVICES = {
    'ID': 'https://www.insideidaho.org/arcgis/rest/services/imagery/idaho_2023/ImageServer',
    'MT': 'https://gisservice.mt.gov/arcgis/rest/services/MSDI_Framework/msdi_naip2025_provisional_image_v1/ImageServer',
}
PROJECT = Transformer.from_crs(4326,3857,always_xy=True)


def outstanding():
    ways = json.loads(Path('public/community-roads/gap-index.json').read_bytes())['ways']
    with open('docs/id-mt-gap-context.csv',encoding='utf8') as src:
        for row in csv.DictReader(src):
            if row['roadReview']!='match' and row['reviewKey'] not in ways:
                yield row


def frame(row):
    pts = [PROJECT.transform(float(row['lon'+i]),float(row['lat'+i])) for i in '12']
    (x,y),(u,v) = pts
    cx,cy = (x+u)/2,(y+v)/2
    scale = 1/math.cos(math.radians(float(row['latitude'])))
    size = max(130*scale,max(abs(x-u),abs(y-v))*1.35+35*scale)
    box = [cx-size/2,cy-size/2,cx+size/2,cy+size/2]
    xy = [[round((a-box[0])/size*100,3),round((box[3]-b)/size*100,3)] for a,b in pts]
    return ','.join(f'{t:.3f}' for t in box),xy


def verify(item, fetch_missing):
    row, review = item
    key = row['reviewKey']
    year = int(review['year'])
    if year not in ({2021, 2023} if row['state'] == 'ID' else {2025}):
        raise ValueError(key)
    bbox, xy = frame(row)
    path = CACHE / (key + '.jpg')
    if fetch_missing and not path.exists():
        import requests
        service = SERVICES[row['state']].replace('2023', str(year))
        response = requests.get(service + '/exportImage', params=dict(
            bbox=bbox, bboxSR=3857, imageSR=3857, format='jpg', size='600,600',
            bandIds='0,1,2', compressionQuality=90 if year == 2021 else 89, f='image',
        ), timeout=(10, 35))
        response.raise_for_status()
        data = response.content
    else:
        data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != review['sha256']:
        raise ValueError(f'Changed photo at {key}. Review before replacing.')
    if not path.exists():
        path.write_bytes(data)
    return key, dict(kind=review['kind'], note=review['note'], year=year, xy=xy)


def build(fetch_missing):
    with open('docs/id-mt-gap-photos.csv', encoding='utf8') as src:
        records = list(csv.DictReader(src))
    by_key = {r['reviewKey']: r for r in records}
    rows = list(outstanding())
    if len(records) != len(by_key) or set(by_key) != {r['reviewKey'] for r in rows}:
        raise ValueError('Reconcile photo observations with the current unmatched road ends')
    items = [(row, by_key[row['reviewKey']]) for row in rows]
    for row, review in items:
        if any(row[k] != review[k] for k in ('state', 'county', 'latitude', 'longitude')):
            raise ValueError(row['reviewKey'])
    with ThreadPoolExecutor(3) as pool:
        index = dict(pool.map(lambda pair: verify(pair, fetch_missing), items))
    (CACHE / 'index.json').write_text(json.dumps(index, separators=(',', ':')) + '\n', encoding='utf8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fetch-missing', action='store_true', help='Recover missing images from state servers')
    build(parser.parse_args().fetch_missing)
