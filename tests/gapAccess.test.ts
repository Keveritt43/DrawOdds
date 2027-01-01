import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {gapAccessLinks} from '../src/lib/gapAccess';
import {gapLinks,reviewNote} from '../src/lib/roadChecks';

function records(name:string):Record<string,string>[]{
 return JSON.parse(readFileSync('public/road-facilities/'+name+'.geojson','utf8')).features
  .map((f:{properties:Record<string,string>})=>f.properties);
}

test('Idaho private crossings flag unverified passage on both roads and trails',()=>{
 const layer=records('id-private-crossings');
 assert.equal(layer.length,763);
 assert.equal(new Set(layer.map(p=>p.guid)).size,layer.length);
 assert.equal(layer.filter(p=>p.category==='other road').length,719);
 for(const p of layer){
  assert.equal(p.accessClass,undefined);
  const url=new URL(gapAccessLinks('idpr/'+p.guid)[0].url);
  assert.equal(url.hostname,'services1.arcgis.com');
  assert.equal(url.searchParams.get('where'),"GlobalID='{"+p.guid+"}'");
 }
 assert.deepEqual(gapAccessLinks("constructor/2|idpr/x|fswalk/1'|fsright/3/4"),[]);
});

test('agency routes, trail notes and recorded areas remain separate evidence',()=>{
 const ids=new Set(records('id-private-crossings').map(p=>p.guid));
 for(const [state,remaining,added] of [['id',144,18],['mt',43,1]] as const){
  const near=records(state+'-gaps');
  assert.equal(near.filter(p=>!(p.bend||p.spanMatch||p.recStraight||p.recBend)).length,remaining);
  assert.equal(near.filter(p=>p.recStraight||p.recBend).length,added);
  const rows=near.concat(records(state+'-other-gaps'));
  assert.equal(rows.filter(p=>p.forestRight).length,16);
  assert.equal(rows.filter(p=>p.easementNote).length,9);
  assert.equal(rows.filter(p=>p.crossingCaution).length,state==='id'?2:0);
  for(const p of rows){
   if(!p.accessRefs)continue;
   const note=reviewNote(p,'')!.lines.join(' ');
   assert.equal(p.accessClass,undefined);
   if(p.forestRight||p.easementNote)assert.match(note,/Check the recorded terms/);
   if(p.recStraight||p.recBend)assert.ok(p.recNote&&!p.spanMatch&&!p.bend);
   if(p.recBend)assert.match(note,/A curved route/);
   if(p.trailNote)assert.match(note,/nonmotorized/);
   if(p.crossingCaution){
    assert.match(note,/Public access is unverified/);
    assert.ok(p.accessRefs.split('|').some(r=>r.startsWith('idpr/')&&ids.has(r.slice(5))));
   }
   const links=gapAccessLinks(p.accessRefs);
   assert.equal(links.length,p.accessRefs.split('|').length);
   for(const {url} of links)assert.ok(gapLinks(p).some(l=>l.url===url));
  }
 }
 const lemhi=records('id-gaps').find(p=>p.county==='Lemhi'&&p.meters==='129.8')!;
 assert.match(reviewNote(lemhi,'')!.lines.join(' '),/maps disagree/);
 const banner=records('mt-gaps').find(p=>p.recNote?.includes('BANNER CREEK'))!;
 assert.ok(banner.recBend&&!banner.roadOwner);
 assert.match(reviewNote(banner,'')!.lines.join(' '),/emergency response/);
});
