import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bmaRoutes,bmaRoutePaint,roadWidth,verifiedOpacity} from '../src/lib/roadStyles';

test('road hierarchy stays visible from overview to close zoom',()=>{
 const stops=(a:number,b:number)=>['interpolate',['linear'],['zoom'],8,a,11,b];
 assert.deepEqual(roadWidth(0),stops(2.5,3.5));
 assert.equal(verifiedOpacity,0.85);
 assert.deepEqual(roadWidth(1),stops(1.25,1.75));
 assert.deepEqual(roadWidth(1,true),stops(1,1.5));
 for(const i of [2,3])assert.deepEqual(roadWidth(i),stops(1.9,2.6));
});

test('statewide and district 620 property roads use the same dashes and colors',()=>{
 const general=bmaRoutePaint()!;
 assert.equal(new Set(bmaRoutes.map(r=>r.color)).size,3);
 assert.deepEqual(general['line-color'],['match',['get','CLASS'],...bmaRoutes.flatMap(r=>[r.kind,r.color]),'#b7b7b7']);
 for(const r of bmaRoutes){
  assert.deepEqual(bmaRoutePaint(r.color),{...general,'line-color':r.color});
  assert.notEqual(r.color,'#00d1e9');
 }
 assert.deepEqual(general['line-dasharray'],[3,1.5]);
});
