"""Build separate BLM restriction linework and a compact schedule lookup. No inferred permissions."""
from collections import Counter
import csv
from datetime import date
import json
from pathlib import Path
import re
from audit_road_miles import boundaries
from blm_route_rules import select
from road_evidence import sh, shape, mapping, metric

# Only whole, unambiguous source phrases get calendar comparisons.
MONTHS='January February March April May June July August September October November December'.split()
SPECIAL={
    'Limited by the Teton River No Human Entry Closure from Dec 1st to Sunrise May 1st':('entry','12/01-05/01'),
    'East Side of Teton Basin - No over-snow motorized travel except on designated routes/Dec 1st to Sunrise May 1st':('snow','12/01-05/01'),
    'Closed March 25 - May 15 5:00AM - 9:00AM':('hours','03/25-05/15'),
    'Closed March 25 - May 31 5:00AM - 9:00AM':('hours','03/25-05/31'),
    'Route is closed to all use from March 15 to May 1 between 9 p.m. and 6 a.m.':('hours','03/15-05/01'),
    'Limited by route closure to all use from March 15 to May 1 between 9 p.m. and 6 a.m.':('hours','03/15-05/01'),
    'Route is closed to all use from December 1 to April 15 due to Idaho Fish & Game closures.':('closed','12/01-04/15'),
    'Route is closed to all motorized use from December 1 to April 15 due to Idaho Fish & Game closures.':('closed','12/01-04/15'),
    'No motorized/mechanized between 11/16-4/14':('closed','11/16-04/14'),
    'Closed 12/2 to 5/15; Open to Snowmobile Travel':('closed','12/02-05/15'),
    'Game Retrieval Only- Open 10/15-12/1':('retrieval','10/15-12/01'),
}


def window(text):
    if text in SPECIAL:
        return SPECIAL[text]
    cleaned=text.replace('Sept.','September')
    for month,name in enumerate(MONTHS,1):
        cleaned=cleaned.replace(name+' ',str(month)+'/')
    match=re.fullmatch(r'(Open|Closed) (\d{1,2})/(\d{1,2})(?: to | *- *)(\d{1,2})/(\d{1,2})',cleaned)
    if not match:
        return 'check',''
    a,b,c,d=map(int,match.groups()[1:])
    try:
        return match[1].lower(),date(2000,a,b).strftime('%m/%d')+'-'+date(2000,c,d).strftime('%m/%d')
    except ValueError:
        return 'check',''


def rule(p):
    text=(p['OHV_DSGNTN_LIM_EXPLAIN'] or '').strip()
    access=(p['PLAN_ACCESS_RSTRCT'] or '').upper()
    mode=p['PLAN_ALLOW_MODE_TRNSPRT']
    season=(p['PLAN_SEASON_RSTRCT_CODE'] or '').upper()=='YES'
    action,dates=window(text)
    if access=='ADMIN ONLY' or text=='Admin Use Only':
        action,dates='admin',''
    elif text.startswith('Game Retrieval Only') and access=='AUTHORIZED/PERMITTED USER ONLY':
        action='retrieval'
    elif access=='AUTHORIZED/PERMITTED USER ONLY' or text=='Limited to authorized/permitted user':
        action,dates='permit',''
    elif 'over-snow' in text:
        action,dates='snow',dates if action=='snow' else ''
    elif not season:
        action,dates='check',''
    if action=='open' and (mode!='ALL_MOTO_VEH' or access!='NONE' or
                           str(p['PLAN_ADD_MODE_TRNSPRT_RSTRT_CD']).upper()!='NO'):
        action,dates='check',''
    if text=='Limited seasonally by':
        text=''
    if not text and season:
        text='Seasonal restriction listed. Dates unavailable.'
    return dict(action=action,dates=dates,note=text,mode=mode or 'UNK',season=season)


def id_ohv(p):
    # A state GIS designation governs OHVs. Do not infer other uses, ownership or public access.
    return (str(p['PLAN_OHV_ROUTE_DSGNTN']).upper()=='CLOSED' and
            p['PLAN_ROUTE_DSGNTN_AUTH']=='BLM' and
            str(p['DSTRBTE_EXTRNL_CODE']).upper()=='YES' and
            (p['ADMIN_ST'] or '').strip() in ('','ID'))


def closed_rule(p):
    text=(p['OHV_DSGNTN_LIM_EXPLAIN'] or '').strip()
    access=str(p['PLAN_ACCESS_RSTRCT']).upper()
    mode=str(p['PLAN_ALLOW_MODE_TRNSPRT'] or 'UNK').upper()
    note='BLM lists this section as closed to off-highway vehicles.'
    if access=='AUTHORIZED/PERMITTED USER ONLY':
        note+=' Authorization or a permit is required. Check the permitted uses.'
    elif mode=='ALL_MOTO_VEH':
        note+=' The vehicle-type field conflicts with this closure. Confirm with BLM.'
    if 'Stinking Springs Human Entry Closure' in text:
        # The dated field office notice supersedes the older route description for this winter.
        text='Check the Stinking Springs winter closure notice. The older route note gives different dates.'
        action='stinking'
    else:
        action='ohv'
    if text:
        note+=' '+text
    return dict(action=action,dates='',note=note,mode=mode,season=str(p['PLAN_SEASON_RSTRCT_CODE']).upper()=='YES')


def build():
    rules=[]
    report=[]
    for state in ['ID','MT']:
        counties={n:sh.make_valid(g) for level,n,g in boundaries(state) if level=='county'}
        index=sh.STRtree(list(counties.values()))
        names=list(counties)
        items=[]
        counts=Counter()
        for layer in ((0,1,'id') if state=='ID' else (0,1)):
            raw=json.loads(Path('out/agency-closed.json' if layer=='id' else f'out/rules-{state}{layer}.json').read_bytes())
            for f in sorted(raw,key=lambda x:x['properties']['OBJECTID']):
                p=f['properties']
                if layer=='id':
                    if not id_ohv(p):
                        continue
                else:
                    assert select(p,state)
                g=shape(f['geometry'])
                near=sorted(names[i] for i in index.query(g,predicate='intersects'))
                if not near:
                    counts['outside']+=1
                    continue
                if metric([g])[0].length<1:
                    counts['short']+=1
                    continue
                entry=closed_rule(p) if layer=='id' else rule(p)
                if entry not in rules:
                    rules.append(entry)
                label=entry['action']
                counts[label]+=1
                counts['dated']+=bool(entry['dates'])
                oid=p['OBJECTID']
                guid=p['GlobalID']
                assert re.fullmatch(r'\{[0-9A-Fa-f-]{36}\}',guid)
                title=next((x.strip() for x in (p['ROUTE_PRMRY_NM'],p['ROUTE_PLAN_ID'])
                            if x and x.strip().lower() not in ('','unknown','unk','none','unnamed','n/a')),'')
                props=dict(layer=layer,guid=guid,record=oid,rule=rules.index(entry))
                if layer=='id':
                    props['asset']=p['PLAN_ASSET_CLASS']
                if title:
                    props['name']=title
                geom=sh.set_precision(g,.000001)
                assert not geom.is_empty and geom.geom_type in ('LineString','MultiLineString')
                items.append(dict(type='Feature',properties=props,geometry=mapping(geom)))
                report.append([state,'|'.join(near),layer,oid,guid,title,p['PLAN_OHV_ROUTE_DSGNTN'],
                               p['PLAN_ACCESS_RSTRCT'],entry['mode'],label,entry['dates'],(p['OHV_DSGNTN_LIM_EXPLAIN'] or '').strip()])
        assert len(items)==len({f['properties']['guid'] for f in items})
        print(state,len(items),counts)
        dest=Path(f'public/road-facilities/{state.lower()}-blm-rules.geojson')
        dest.write_text(json.dumps(dict(type='FeatureCollection',features=items),separators=(',',':'))+'\n',newline='\n')
    Path('data/blm-road-rules.json').write_text(json.dumps(rules,indent=2)+'\n',newline='\n')
    with open('docs/id-mt-blm-rules.csv','w',encoding='utf8',newline='') as out:
        w=csv.writer(out,lineterminator='\n')
        w.writerow('state counties layer objectid global_id route designation access mode rule dates agency_note'.split())
        w.writerows(report)


if __name__=='__main__':
    build()
