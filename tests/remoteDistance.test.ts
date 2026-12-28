import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {bounds,includeSchedule,readRoadBlock,roadDistances,remoteBands,rowAcres} from '../src/lib/remoteDistance';
import {readExplorerView,writeExplorerView} from '../src/lib/idExplorerView';

test('weighted grid distance agrees with independent exhaustive distances',()=>{
 const w=19,h=23;
 for(const roads of [[3,13,120,224,311],[0],[436],[]]){
  const mask=new Uint8Array(w*h);
  for(const i of roads)mask[i]=1;
  const distances=roadDistances(mask,w,h,75,110);
  for(let i=0;i<mask.length;i++){
   const expected=Math.min(...roads.map(j=>((i%w-j%w)*75)**2+((Math.floor(i/w)-Math.floor(j/w))*110)**2));
   if(!roads.length)assert.ok(distances[i]>1e15);
   else assert.equal(distances[i],expected);
  }
 }
});

test('seasonal exclusion needs all full-size dates known and closed',()=>{
 const d='2026-10-10';
 assert.equal(includeSchedule(['11/01-09/30'],d),false);
 assert.equal(includeSchedule(['11/01-09/30','Unknown'],d),true);
 assert.equal(includeSchedule(['11/01-09/30','10/01-11/01'],d),true);
 assert.equal(includeSchedule(['11/01-09/30'],'2026-12-03'),true);
 assert.equal(includeSchedule(['11/01-09/30'],''),true);
 assert.equal(includeSchedule([],d),true);
});

test('custom road settings round trip without changing legacy presets',()=>{
 for(const miles of [.5,1,2,3]){
  const view=readExplorerView('explore=1&remote=1&roadMiles='+miles+'&seasonalRoads=1')!;
  assert.equal(view.terrain.roadMiles,miles);
  assert.equal(view.terrain.seasonalRoads,true);
  assert.deepEqual(readExplorerView(writeExplorerView(view)),view);
 }
 const legacy=readExplorerView('explore=1&remote=1')!;
 assert.deepEqual(readExplorerView('explore=1&remote=1&roadMiles=100&seasonalRoads=1'),legacy);
 assert.doesNotMatch(writeExplorerView(legacy),/roadMiles/);
});

test('mapped Idaho Unit 49 has nested buffers and conservatively retains unknown dates',()=>{
 const grid=JSON.parse(readFileSync('data/id-fire-grid.json','utf8'))['49'];
 const extent=bounds(grid);
 const load=(day:string)=>{
  const mask=new Uint8Array(extent.width*extent.height);
  for(const x of [-115,-114])for(const y of [43]){
   const bytes=gunzipSync(readFileSync('public/remote-roads/id/'+x+'_'+y+'.bin.gz'));
   readRoadBlock(bytes,x,y,day,extent,mask);
   assert.throws(()=>readRoadBlock(bytes.subarray(0,bytes.length-1),x,y,day,extent,mask));
  }
  return remoteBands(grid,mask);
 };
 const always=load(''),winter=load('2026-12-03');
 assert.deepEqual([...new Set(always)].sort(),[0,1,2,3,4]);
 assert.ok(winter.every((n,i)=>n>=always[i]));
 assert.ok(winter.some((n,i)=>n>always[i]));
 assert.ok(rowAcres(grid,0)>2&&rowAcres(grid,0)<3);
});
