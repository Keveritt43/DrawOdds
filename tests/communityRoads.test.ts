import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {communityNote} from '../src/lib/communityRoads';

test('community reports distinguish gate status, vehicle restrictions and unknowns',()=>{
 const gate={kind:'osm_barrier',source_id:'123',barrier:'gate'};
 assert.match(communityNote(gate)!.lines.join(' '),/status unknown/);
 assert.match(communityNote({...gate,locked:'yes'})!.lines.join(' '),/Reported locked/);
 assert.equal(communityNote({...gate,source_id:'123?x'}),undefined);
 assert.equal(communityNote({...gate,kind:'osm_limit'}),undefined);
 assert.match(communityNote({...gate,motor_vehicle:'no',limit:'no'})!.lines.join(' '),/Motor vehicles · Access reported prohibited/);
});

for(const [state,counts] of [['id',[52952,46470,4795,412,31]],['mt',[19364,17665,1977,322,6]]] as const){
 test(state+' has standalone, traceable community data without agency classifications',()=>{
  const root='public/community-roads/'+state+'/';
  const manifest=JSON.parse(readFileSync(root+'index.json','utf8'));
  assert.equal(manifest.snapshot,'2026-12-31T21:24:20Z');
  assert.match(manifest.attribution,/OpenStreetMap/);
  assert.match(manifest.license,/ODbL/);
  const seen=new Set<string>();
  const actual=[0,0,0,0,0];
  for(const tile of manifest.tiles){
   const features=JSON.parse(gunzipSync(readFileSync(root+tile+'.json.gz')).toString());
   for(const {properties:p,geometry:g} of features){
    const key=[p.kind,p.source_id,p.part??0].join(':');
    if(seen.has(key))continue;
    seen.add(key);
    assert.equal(p.accessClass,undefined);
    assert.equal(p.roadOwner,undefined);
    const note=communityNote(p);
    assert.ok(note);
    assert.match(note.lines.join(' '),/permission are unconfirmed/);
    if(p.kind==='osm_barrier'){
     assert.equal(g.type,'Point');
     assert.equal(note.url,'https://www.openstreetmap.org/node/'+p.source_id);
     actual[2]++;
     if(p.limit||p.locked==='yes')actual[3]++;
    }else{
     assert.match(g.type,/^(Multi)?LineString$/);
     assert.equal(note.url,'https://www.openstreetmap.org/way/'+p.source_id);
     if(p.kind==='osm_limit'){
      assert.ok(p.limit);
      actual[0]++;
      if(p.limit==='private')actual[1]++;
     }else{
      assert.match(p.match,/^(straight|bend)$/);
      actual[4]++;
     }
    }
   }
  }
  assert.deepEqual(actual,counts);
 });
}
