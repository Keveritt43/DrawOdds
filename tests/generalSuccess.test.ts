import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generalSuccessReference } from '../src/lib/generalSuccess';
import { scoreHunts } from '../src/lib/score';
const row = {id:'test',state:'ID',species:'ELK',type:'GENERAL',nrTag:true,weapon:'ANY',antlerClass:'EITHER',hunters5:1000,harvest5:300,huntersSqMi:.5,publicPct:80};
test('general references are state, species and legal class specific',()=>{
 const id = generalSuccessReference(row)!;
 const wa = generalSuccessReference({...row,state:'WA',nrTag:false,antlerClass:'ANTLERED'})!;
 assert.equal(id.count,43); assert.equal(wa.count,173); assert.ok(id.high>wa.high);
 assert.equal(generalSuccessReference({...row,type:'CONTROLLED',nrTag:false}),null);
 assert.equal(generalSuccessReference({...row,state:'WA',nrTag:false,antlerClass:'ANTLERLESS'}),null);
});
test('30% Idaho general elk is evaluated against Idaho general tags',()=>{
 const score=scoreHunts([row]).get(row.id)!;
 assert.ok(score.scoreSuccess! >= 90);
 const controlled=scoreHunts([{...row,type:'CONTROLLED',nrTag:false}]).get(row.id)!;
 assert.ok(controlled.scoreSuccess! < score.scoreSuccess!);
});

test('missing compatible general group remains unknown and controlled scores stay available',()=>{
 const r={...row,state:'WA',nrTag:false,antlerClass:'ANTLERLESS'};
 const s=scoreHunts([r]).get(r.id)!;
 assert.equal(s.scoreSuccess,null); assert.equal(s.scoreQuality,null);
 assert.notEqual(scoreHunts([{...r,type:'CONTROLLED'}]).get(r.id)!.scoreSuccess,null);
});
test('Washington general elk rewards success relative to the matching legal-animal cohort',()=>{
 const r={...row,state:'WA',nrTag:false,antlerClass:'ANTLERED',harvest5:100};
 assert.ok(scoreHunts([r]).get(r.id)!.scoreSuccess! >= 75);
 const either=scoreHunts([{...r,antlerClass:'EITHER'}]).get(r.id)!;
 assert.ok(either.scoreSuccess! < scoreHunts([r]).get(r.id)!.scoreSuccess!);
});
