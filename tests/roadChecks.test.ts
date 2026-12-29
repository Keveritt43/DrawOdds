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
