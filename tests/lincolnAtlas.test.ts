import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lincolnSheets} from '../src/lib/lincolnAtlas';
import atlas from '../data/mt/lincoln-atlas.json';

test('Lincoln atlas includes overlapping township sheets and the four front pages',()=>{
 const hits=lincolnSheets(-114.96625672450106,48.88948653958387);
 assert.deepEqual(hits.map(s=>s.sheet).sort(),[35,37]);
 assert.match(hits.find(s=>s.sheet===35)!.url, /\.pdf#page=39$/);
 assert.deepEqual(lincolnSheets(-106.672308,48.350331),[]);
 assert.deepEqual(lincolnSheets(NaN,48),[]);
});

test('all Lincoln atlas frames contain their centers and sort detailed insets first',()=>{
 assert.equal(Object.keys(atlas).length,185);
 for(const [id,ring] of Object.entries(atlas)){
  const mean=(k:number)=>ring.reduce((sum,p)=>sum+p[k],0)/ring.length;
  const hits=lincolnSheets(mean(0),mean(1));
  assert.ok(hits.some(s=>String(s.sheet)===id));
  assert.ok(hits.every((s,i)=>i===0||hits[i-1].area<=s.area));
 }
});
