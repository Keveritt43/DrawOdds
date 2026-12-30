import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import table from '../data/blm-road-rules.json';
import {blmRuleStatus,blmRuleNote,blmRuleColors,blmColors,blmRuleLink} from '../src/lib/blmRoadRules';
import {vehicleNote} from '../src/lib/roadAccessNotes';

function status(note:string,day:string){
 const i=table.findIndex(r=>r.note===note);
 assert.ok(i>=0,note);
 const result=blmRuleNote(i,day)!;
 assert.equal(blmRuleColors(day)[i],blmColors[result.status]);
 return result;
}

test('Custer vehicle windows include the endpoints and handle incomplete dates',()=>{
 const may='Open May 1 to December 15';
 for(const d of ['2026-05-01','2026-12-15'])assert.equal(status(may,d).status,'window');
 for(const d of ['2026-04-30','2026-12-16'])assert.equal(status(may,d).status,'restricted');
 for(const d of ['','2026-02-29','2026-13-04'])assert.equal(status(may,d).status,'check');
 assert.equal(status('Open January 1 to September 30','2026-10-01').status,'restricted');
 assert.equal(status('Open January 01 to September 30','2026-09-30').status,'window');
});

test('Owyhee and night restrictions never turn a daily time window into an all-day closure',()=>{
 const morning='Closed March 25 - May 15 5:00AM - 9:00AM';
 for(const day of ['03-25','04-30','05-15'])assert.equal(status(morning,'2027-'+day).status,'hours');
 assert.equal(status(morning,'2027-05-16').status,'check');
 assert.equal(status('Closed March 25 - May 31 5:00AM - 9:00AM','2027-05-16').status,'hours');
 for(const r of table.filter(r=>r.note.includes('9 p.m.')))assert.equal(blmRuleStatus(r,'2027-04-05').status,'hours');
 assert.equal(status('Closed January 15 - July 31','2027-04-25').status,'restricted');
});

test('Montana winter closures, exceptions and retrieval limits stay distinct',()=>{
 const winter='Closed 12/2 to 5/15';
 for(const day of ['2026-12-02','2027-01-01','2027-05-15','2028-02-29'])
  assert.equal(status(winter,day).status,'restricted');
 for(const day of ['2026-12-01','2027-05-16'])assert.equal(status(winter,day).status,'check');
 const snow=status(winter+'; Open to Snowmobile Travel','2027-03-04');
 assert.equal(snow.status,'restricted');
 assert.match(snow.lines.join(' '),/Snowmobile/);
 for(const d of ['2026-11-01','2027-03-04']){
  const retrieval=status('Game Retrieval Only- Open 10/15-12/1',d);
  assert.match(retrieval.title,/authorization required/);
  assert.equal(retrieval.status,'restricted');
 }
 assert.match(vehicleNote({kind:'blm_limited_road',PLAN_ACCESS_RSTRCT:'Authorized/Permitted User Only'}),/permit is required/);
 assert.match(vehicleNote({kind:'blm_public_road',PLAN_ACCESS_RSTRCT:'ADMIN ONLY'}),/administrative use/);
});

test('every rule has an agency reference and stays separate from public vehicle and road distance inputs',()=>{
 const seen=new Set<string>();
 for(const [state,total,dated] of [['id',2802,813],['mt',367,230]] as const){
  const data=JSON.parse(readFileSync('public/road-facilities/'+state+'-blm-rules.geojson','utf8'));
  assert.equal(data.features.length,total);
  let calendar=0;
  for(const f of data.features){
   assert.ok(['LineString','MultiLineString'].includes(f.geometry.type));
   const p=f.properties;
   assert.equal(p.accessClass,undefined);
   assert.ok(!seen.has(p.guid));
   seen.add(p.guid);
   const r=table[p.rule];
   assert.ok(r);
   const url=new URL(blmRuleLink(p.layer,p.guid)!);
   assert.equal(url.hostname,'gis.blm.gov');
   assert.equal(url.searchParams.get('where'),"GlobalID='"+p.guid+"'");
   if(r.dates)calendar++;
   if(r.action==='open'){
    assert.equal(r.mode,'ALL_MOTO_VEH');
    assert.equal(state,'id');
   }
   if(!r.dates)assert.notEqual(blmRuleStatus(r,'2027-05-16').status,'window');
  }
  assert.equal(calendar,dated);
 }
 assert.equal(blmRuleLink(1,"' OR 1=1"),undefined);
});

test('Teton sunrise exceptions distinguish no entry from over-snow vehicle limits',()=>{
 for(const [match,expected] of [['Teton River','restricted'],['East Side of Teton Basin','check']]){
  const rule=table.find(r=>r.note.includes(match))!;
  assert.equal(blmRuleStatus(rule,'2026-12-01').status,expected);
  assert.equal(blmRuleStatus(rule,'2027-04-30').status,expected);
  assert.match(blmRuleStatus(rule,'2027-05-01').title,/until local sunrise/);
  assert.equal(blmRuleStatus(rule,'2027-05-02').status,'check');
 }
});

test('Idaho OHV designations use the state record and the winter notice takes precedence',()=>{
 const rows=JSON.parse(readFileSync('public/road-facilities/id-blm-rules.geojson','utf8')).features;
 let state=0,winter=0;
 for(const f of rows){
  const p=f.properties;
  if(p.layer!=='id')continue;
  state++;
  const note=blmRuleNote(p.rule,'2026-12-14')!;
  assert.equal(note.status,'restricted');
  assert.match(note.title,/Off-highway/);
  assert.match(blmRuleLink(p.layer,p.guid)!,/BLM_ID_Ground/);
  if(note.notice){
   winter++;
   assert.match(blmRuleNote(p.rule,'2026-12-15')!.title,/no human entry/);
   assert.match(blmRuleNote(p.rule,'2027-04-30')!.title,/no human entry/);
   assert.match(blmRuleNote(p.rule,'2027-05-01')!.title,/reopening/);
   assert.doesNotMatch(blmRuleNote(p.rule,'2027-12-15')!.title,/no human entry/);
  }
 }
 assert.deepEqual([state,winter],[1308,39]);
});
