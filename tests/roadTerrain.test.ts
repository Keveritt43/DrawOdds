import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import coverage from '../data/road-terrain-coverage.json';
import coveredUnits from '../data/road-terrain-units.json';
import idGrids from '../data/id-fire-grid.json';
import mtGrids from '../data/mt-fire-grid.json';
import waGrids from '../data/wa-fire-grid.json';
import coGrids from '../data/co-fire-grid.json';
import wyGrids from '../data/wy-fire-grid.json';
import utGrids from '../data/ut-fire-grid.json';
import nmGrids from '../data/nm-fire-grid.json';
import orGrids from '../data/or-fire-grid.json';
import nvGrids from '../data/nv-fire-grid.json';
import azGrids from '../data/az-fire-grid.json';

test('verified-road remote overlays cover every terrain area in all ten states', () => {
 const grids = { ID: idGrids, MT: mtGrids, WA: waGrids, CO: coGrids, WY: wyGrids, UT: utGrids, NM: nmGrids, OR: orGrids, NV: nvGrids, AZ: azGrids };
 for (const state of ['ID','MT','WA','CO','WY','UT','NM','OR','NV','AZ'] as const) {
  assert.deepEqual(Object.keys(coverage[state]).sort(),Object.keys(grids[state]).sort(),state);
  assert.deepEqual([...coveredUnits[state]].sort(),Object.keys(grids[state]).sort(),state);
 }
 for (const [state,units] of Object.entries(coverage)) {
  const folder = `public/road-terrain/${state.toLowerCase()}`;
  for (const [unit,row] of Object.entries(units)) {
   const file=readFileSync(`${folder}/${unit}.png`);
   assert.equal(createHash('sha256').update(file).digest('hex'),row.sha256,unit);
   assert.ok(row.protectedRoadCells>=0,unit);
   assert.ok(row.additionalRemoteCells>=0,unit);
  }
  assert.ok(readFileSync(`${folder}/state.png`).length>1000,state);
 }
 for (const row of [coverage.ID['49'],coverage.MT.A620,coverage.WA['329']]) {
  assert.ok(row.additionalRemoteCells>0);
  assert.ok(row.protectedRoadCells>0);
 }
});
