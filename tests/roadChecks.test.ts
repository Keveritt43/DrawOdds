import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {gateWindow,recordLinks,reviewNote} from '../src/lib/roadChecks';
import sources from '../data/road-review-sources.json';

test('gate schedules handle winter boundaries and never authorize travel',()=>{
 for(const day of ['2026-12-01','2027-01-01','2027-04-30'])
  assert.match(gateWindow('December 1 - April 30',day),/within/);
 assert.match(gateWindow('December 1 - April 30','2027-05-01'),/outside/);
 assert.match(gateWindow('October 1 - November 30','2027-01-01'),/outside/);
 assert.equal(gateWindow('August 16 - Easter weekend','2027-03-01'),'');
 assert.equal(gateWindow('Other','2027-01-01'),'');
 assert.equal(recordLinks('bad/1|fs_access/x|constructor/1').length,0);
});

test('gate and gap markers preserve source IDs and separate evidence from road access',()=>{
 let gates=0,gaps=0;
 for(const state of 'id mt wa az co nm or ut nv wy'.split(' ')){
  for(const kind of ['gates','gaps']){
   const data=JSON.parse(readFileSync('public/road-facilities/'+state+'-'+kind+'.geojson','utf8'));
   assert.ok(data.features.length);
   for(const f of data.features){
    assert.equal(f.geometry.type,'Point');
    const p=f.properties;
    assert.equal(p.accessClass,undefined);
    const note=reviewNote(p,'2026-12-28');
    assert.ok(note);
    if(kind==='gates'){
     gates++;
     assert.ok(new URL(note.url).protocol==='https:');
     assert.ok(!note.url.includes('outFields=*'));
    }else{
     gaps++;
     assert.ok(p.meters>=20&&p.meters<=300);
     if(p.agencyRecords)assert.equal(recordLinks(p.agencyRecords).length,p.agencyRecords.split('|').length);
     if(p.blmClosed)assert.match(note.lines.join(' '),/outside BLM or unknown/);
     if(p.forestAdmin)assert.match(note.lines.join(' '),/administrative use/);
     assert.equal(p.rights,!!p.records);
     if(p.rights)assert.equal(recordLinks(p.records).length,p.records.split('|').length);
    }
   }
  }
  const coverage=JSON.parse(readFileSync('public/road-facilities/'+state+'-coverage.json','utf8'));
  assert.equal(coverage.state,state.toUpperCase());
  assert.ok(coverage.unit.length>0);
  for(const key of ['sampled_miles','public_match','private_match','unknown','conflict']){
   const sum=coverage.county.reduce((total:number,r:Record<string,number>)=>total+r[key],0);
   assert.ok(Math.abs(sum-coverage.total[key])<.01);
  }
 }
 assert.equal(gates,1410);
 assert.equal(gaps,1827);
});

test('new county sources are private classifications only',()=>{
 let total=0;
 for(const [k,s] of Object.entries(sources)){
  if(s.point)continue;
  const manifest=JSON.parse(readFileSync('public/access-road-tiles/'+s.state.toLowerCase()+'/index.json','utf8'));
  assert.equal(manifest.sources[k],s.url);
  assert.ok(manifest.counts[k]>0);
  total+=manifest.counts[k];
 }
 assert.equal(total,9049);
});

test('nearby private mapping codes and named private roads get distinct warnings',()=>{
 const gap={kind:'gap',county:'Lake',meters:'85',private:'true',privateNames:'Lake Lane'};
 const lines=reviewNote(gap,'')?.lines.join(' ');
 assert.match(lines??'',/Confirm permission.*Lake Lane/);
 assert.match(reviewNote({...gap,censusOnly:'true'},'')?.lines.join(' ')??'',/Census private code/);
});

test('all Idaho and Montana gaps are review points with separate near-public and other layers',()=>{
 for(const [state,near,total] of [['id',329,870],['mt',144,234]] as const){
  const markers=(kind:string)=>JSON.parse(readFileSync('public/road-facilities/'+state+'-'+kind+'.geojson','utf8')).features;
  const priority=markers('gaps'),other=markers('other-gaps');
  assert.equal(priority.length,near);
  const partial=[...priority,...other].filter(f=>f.properties.partial);
  assert.equal(partial.length,state==='mt'?2:27);
  for(const f of partial)assert.match(reviewNote(f.properties,'')?.lines.join(' ')??'',/through route is unconfirmed/);
  assert.equal(priority.length+other.length,total);
  const keys=new Set(priority.map((f:{geometry:unknown})=>JSON.stringify(f.geometry)));
  for(const f of other){
   assert.ok(!keys.has(JSON.stringify(f.geometry)));
   assert.equal(f.properties.otherGap,true);
   assert.equal(f.properties.accessClass,undefined);
   assert.doesNotMatch(reviewNote(f.properties,'')?.lines.join(' ')??'',/near public land/);
  }
  if(state==='mt'){
   const conflict=priority.find((f:{properties:Record<string,string>})=>f.properties.travelConflict);
   assert.match(reviewNote(conflict.properties,'')?.lines.join(' ')??'',/motorized closure/);
  }
 }
});

test('Montana field reports have dates and source links and never grant travel',()=>{
 const data=JSON.parse(readFileSync('public/road-facilities/mt-observations.geojson','utf8'));
 assert.equal(data.features.length,6943);
 for(const f of data.features){
  const p=f.properties;
  assert.equal(p.accessClass,undefined);
  assert.equal(f.geometry.type,'Point');
  assert.ok(Number(p.year)>=2005 && Number(p.year)<=2025);
  const note=reviewNote(p,'2026-12-29');
  assert.ok(note?.title.includes(p.year));
  assert.match(note?.lines.join(' ')??'',/may have changed/);
  assert.equal(new URL(note?.url??'').searchParams.get('objectIds'),p.source_id);
 }
});
