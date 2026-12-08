import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import coverage from '../data/road-terrain-coverage.json';

test('road proximity overlays cover the ten reviewed pilots alongside existing terrain', () => {
 assert.deepEqual(Object.keys(coverage.ID).sort(), ['36','48','49','50','54']);
 assert.deepEqual(Object.keys(coverage.WA).sort(), ['328','329','334','340']);
 assert.deepEqual(Object.keys(coverage.MT), ['A620']);
 for (const [state,units] of Object.entries(coverage)) {
  const folder = `public/road-terrain/${state.toLowerCase()}`;
  for (const [unit,row] of Object.entries(units)) {
   const file=readFileSync(`${folder}/${unit}.png`);
   assert.equal(createHash('sha256').update(file).digest('hex'),row.sha256,unit);
   assert.ok(row.nearRoadCells>0,unit);
   assert.ok(row.remoteAndNearRoadCells<=Math.min(row.remoteCells,row.nearRoadCells),unit);
  }
  assert.ok(readFileSync(`${folder}/state.png`).length>1000,state);
 }
 assert.ok(coverage.ID['49'].remoteAndNearRoadCells>0);
});
