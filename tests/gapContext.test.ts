import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {communityGapKeys,contextLinks} from '../src/lib/gapContext';
import {gapLinks,reviewNote} from '../src/lib/roadChecks';

type Row=Record<string,string>;
const load=(state:string):Row[]=>JSON.parse(readFileSync('public/road-facilities/'+state+'-gaps.geojson','utf8'))
 .features.map((f:{properties:Row})=>f.properties).filter((r:Row)=>r.roadReview);

test('the second review keeps community and agency evidence distinct',()=>{
 assert.equal(communityGapKeys.length,28);
 for(const [st,initial,matches,bends,partial,empty,privateSamples] of [
  ['id',120,6,17,41,56,76],['mt',39,4,1,21,13,23]
 ] as const){
  const rows=load(st).filter(p=>!communityGapKeys.includes(p.reviewKey));
  assert.equal(rows.length,initial);
  assert.deepEqual(['match','possible','partial','break'].map(key=>rows.filter(p=>p.roadReview===key).length),
    [matches,bends,partial,empty]);
  assert.equal(rows.filter(p=>p.allPrivateSamples).length,privateSamples);
 }
});

test('map notes never grant travel, every matched route and end pair has a source',()=>{
 const all=[...load('id'),...load('mt')];
 assert.equal(new Set(all.map(p=>p.reviewKey)).size,187);
 assert.equal(all.filter(p=>p.checkOwner).length,1);
 assert.equal(all.filter(p=>p.streamMissing).length,0);
 const prior=all.filter(p=>!communityGapKeys.includes(p.reviewKey));
 assert.equal(prior.filter(p=>p.checkCrossing).length,33);
 assert.equal(prior.filter(p=>p.endPair).length,100);
 for(const p of all){
  const note=reviewNote(p,'')!.lines.join(' ');
  const links=gapLinks(p);
  assert.match(note,/Land at ¼/);
  assert.match(note,/Confirm the route/);
  assert.equal(!!p.checkShape,p.roadReview==='match');
  assert.equal(p.accessClass,undefined);
  if(p.checkOwner){
   assert.equal(Number(p.checkPieces),7);
   assert.match(note,/15745AFD000/);
   assert.equal(links.filter(l=>l.title.startsWith('Idaho road ownership')).length,7);
  }
  if(p.roadReview==='possible')assert.match(note,/Possible bend/);
  if(p.endPair)assert.match(note,/Two separate road ends/);
  if(p.checkCaution)assert.ok(note.includes(p.checkCaution));
  if(p.checkCrossing)assert.ok(note.includes(p.checkCrossing));
  if(p.allPrivateSamples)assert.equal(p.landSamples,p.landSource==='MT'?'PVT|PVT|PVT':'PRIVATE|PRIVATE|PRIVATE');
  if(p.endPair||p.checkSource)assert.ok(p.checkRefs);
  if(p.checkRefs||p.crossingRefs)assert.ok(gapLinks({...p,landIds:'',roadSourceIds:''}).length);
  if(communityGapKeys.includes(p.reviewKey))assert.ok(links.some(l=>l.url.includes('openstreetmap.org/way/')));
 }
 assert.match(all.find(p=>p.checkSource?.includes('Clover Ridge'))!.checkCaution,/seasonal high-clearance/);
 assert.match(all.find(p=>p.county==='Lewis and Clark'&&p.roadReview==='match')!.checkCaution,/private jurisdiction/);
 assert.deepEqual(contextLinks({checkRefs:"edges/16x/1|local/2'|river/1=1"}).links,[]);
});
