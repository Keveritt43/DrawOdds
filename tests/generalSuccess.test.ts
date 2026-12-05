import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generalSuccessReference } from '../src/lib/generalSuccess';
import { successVerdict } from '../src/lib/format';
import { scoreHunts } from '../src/lib/score';
const row = {id:'test',state:'ID',species:'ELK',type:'GENERAL',nrTag:true,weapon:'ANY',antlerClass:'EITHER',hunters5:1000,harvest5:300,huntersSqMi:.5,publicPct:80};
test('general references are state, species and legal class specific',()=>{
 const id=generalSuccessReference(row)!;
 const wa=generalSuccessReference({...row,state:'WA',nrTag:false,antlerClass:'ANTLERED'})!;
 assert.equal(id.count,43); assert.equal(wa.count,173); assert.ok(id.high>wa.high);
 assert.equal(generalSuccessReference({...row,type:'CONTROLLED',nrTag:false}),null);
 assert.equal(generalSuccessReference({...row,state:'WA',nrTag:false,antlerClass:'ANTLERLESS'}),null);
});
test('general success verdict compares matching state peers and does not change score',()=>{
 const before=scoreHunts([row]).get(row.id)!;
 const label=successVerdict(.30,'ELK','ANY','GENERAL',{state:'ID',nrTag:true,antlerClass:'EITHER'});
 assert.equal(label.text,'Good for similar general hunts');
 assert.deepEqual(scoreHunts([row]).get(row.id),before);
 assert.equal(before.scoreQuality,83); assert.equal(before.scoreSuccess,83); assert.equal(before.scoreOppRes,83);
});
test('missing comparison stays unknown without changing the score',()=>{
 const ctx={state:'WA',nrTag:false,antlerClass:'ANTLERLESS'};
 assert.equal(successVerdict(.1,'ELK','ANY','GENERAL',ctx).text,'No peer comparison');
 assert.notEqual(successVerdict(.1,'ELK','ANY','CONTROLLED',ctx).text,'No peer comparison');
});
test('Washington general elk comparisons account for legal-animal class',()=>{
 const bull=successVerdict(.08,'ELK','ANY','GENERAL',{state:'WA',antlerClass:'ANTLERED'});
 const either=successVerdict(.08,'ELK','ANY','GENERAL',{state:'WA',antlerClass:'EITHER'});
 assert.equal(bull.text,'Good for similar general hunts'); assert.equal(either.text,'Typical for similar general hunts');
});

test('general tags without an established in-state reference do not borrow another state scale',()=>{
 assert.equal(successVerdict(.2,'DEER','ANY','GENERAL',{state:'MT',antlerClass:'EITHER'}).text,'No peer comparison');
 assert.equal(generalSuccessReference({...row,state:'UT',species:'DEER',nrTag:false,antlerClass:'ANTLERED'})?.count,85);
});

test('30% Idaho general deer success is good against its tag peers',()=>{
 assert.equal(successVerdict(.30,'DEER','ANY','GENERAL',{state:'ID',nrTag:true,antlerClass:'EITHER'}).text,'Good for similar general hunts');
});
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { GeneralSuccessNote } from '../src/components/GeneralSuccessNote';
test('hunt detail explains comparison while explicitly preserving Quality and Opportunity',()=>{
 const html=renderToStaticMarkup(createElement(GeneralSuccessNote,{r:{...row,success5:.30,smallSample:false} as never}));
 assert.match(html,/Good for similar general hunts/); assert.match(html,/does not change Quality or Opportunity/);
 assert.match(html,/Idaho general tags/);
});
