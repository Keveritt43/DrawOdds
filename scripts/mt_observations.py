"""Montana DOT historical field notes. Do not change a route's access class."""
from collections import Counter
import json
from pathlib import Path
from connection_sources import inventory, mapping


def reasons(p):
    aliases={'GATED':'GATE','NO TREPASSING':'NO TRESPASSING','NO TREPASSING SIGN':'NO TRESPASSING'}
    keep={'GATE','NO TRESPASSING','LOCKED GATE','ORANGE MARKINGS','POSTED',
          'NO ROAD','NOT 2WD','PRIMITIVE','SINGLE RESIDENCE','DRIVEWAY','FIELD ACCESS'}
    seen=[]
    for field in ('REJ_REASON','REJ_REASON_2'):
        key=str(p.get(field) or '').strip().upper()
        key=aliases.get(key,key)
        if key in keep and key not in seen:
            seen.append(key)
    return seen


def generate():
    for g,p in inventory('mt_observation'):
        year=str(p.get('REJ_YEAR') or '').strip()
        codes=reasons(p)
        if not codes or p['STATUS']!='Reject' or not year.isdigit() or not 2005<=int(year)<=2025:
            continue
        if g.geom_type!='Point' or not (-116.3<g.x<-103.8 and 44.2<g.y<49.2):
            continue
        yield dict(type='Feature',geometry=mapping(g),properties=dict(
            kind='mt_observation',source_id=p['source_id'],year=year,
            county=str(p['COUNTY'] or '').strip().title(),reason=' · '.join(codes)))


if __name__=='__main__':
    features=list(generate())
    print(len(features),Counter(f['properties']['reason'].split(' · ')[0] for f in features))
    assert len(features)==len({f['properties']['source_id'] for f in features})>0
    Path('public/road-facilities/mt-observations.geojson').write_text(
        json.dumps(dict(type='FeatureCollection',features=features),separators=(',',':'))+'\n')
